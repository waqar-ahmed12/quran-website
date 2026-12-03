// The API server (docs/architecture/03-backend.md).
//
//   node server/main.js --dev   the API and the pages together at http://localhost:8780/ , with a database in
//                               server/data/ (npm run dev does the same)
//   node server/main.js         online: every setting from the environment (config.js lists them)
//
// It checks the settings, opens the database, applies any new migrations (a failed one stops the start), then listens.
// On SIGTERM, which the host sends before a deploy, or Ctrl+C, it stops taking requests, lets the ones in flight finish
// (up to 10 s) and closes the database, so a deploy never cuts a write in half.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { openDatabase } from './db/database.js';
import { migrate } from './db/migrate.js';
import { createPipeline } from './http/pipeline.js';
import { createRouter } from './http/router.js';
import { startJobs } from './jobs.js';
import { createMailer } from './mail/mailer.js';
import { authenticate, authRoutes } from './modules/auth/routes.js';
import { enquiryRoutes } from './modules/enquiries/routes.js';
import { learnerRoutes } from './modules/learners/routes.js';
import { privacyRoutes } from './modules/privacy/routes.js';
import { progressRoutes } from './modules/progress/routes.js';

const { version } = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Every route, by module. Each module adds its own as it is built (phase F: teach).
const routesFor = (config) => [
  { method: 'GET', path: '/api/v1/health', handler: health },
  ...enquiryRoutes(config),
  ...authRoutes(config),
  ...learnerRoutes(),
  ...progressRoutes(config),
  ...privacyRoutes(),
];

// Is the server up, and can it read its database? The uptime monitor asks this every minute (phase G).
function health({ db }) {
  try {
    db.prepare('SELECT 1').get();
    return { body: { status: 'ok', db: 'ok', version } };
  } catch {
    return { status: 503, body: { status: 'down', db: 'down', version } };
  }
}

// One JSON line per event. Never a request body, an email address, a cookie or an IP address (07-security-and-privacy).
const LEVELS = { debug: 10, info: 20, error: 30, silent: 99 };
export function createLog(level) {
  const line = (at, stream) => (fields) => {
    if (LEVELS[at] >= LEVELS[level]) stream.write(`${JSON.stringify({ at: new Date().toISOString(), level: at, ...fields })}\n`);
  };
  return { debug: line('debug', process.stdout), info: line('info', process.stdout), error: line('error', process.stderr) };
}

export async function start(config, { extraRoutes = [] } = {}) {
  if (config.databasePath !== ':memory:') fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });
  const db = openDatabase(config.databasePath);
  let migrations;
  try {
    migrations = migrate(db);
  } catch (err) {
    db.close();
    throw err;
  }

  const log = createLog(config.logLevel);
  const mailer = createMailer(config.mail, { quiet: config.logLevel === 'silent' });
  const router = createRouter([...routesFor(config), ...extraRoutes]);
  const context = { db, config, log, mailer };
  const api = createPipeline({ router, config, log, context, authenticate: authenticate(context) });
  const stopJobs = startJobs(db, log);
  const server = http.createServer(config.dev ? (await import('./dev-site.js')).devHandler(api) : api);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, resolve);
  });
  const { port } = server.address();
  const url = `http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${port}`;
  log.info({ event: 'started', url: config.dev ? `${config.publicOrigin}/` : url, version, migrations });

  let closing;
  const close = () => (closing ??= new Promise((resolve) => {
    // A connection kept alive after its reply would hold the close open until the browser lets it go: drop each one as
    // soon as it goes quiet.
    const sweep = setInterval(() => server.closeIdleConnections(), 50);
    stopJobs();
    server.close(() => {
      clearInterval(sweep);
      try {
        db.close();
      } catch {
        // already closed
      }
      log.info({ event: 'stopped' });
      resolve();
    });
    setTimeout(() => server.closeAllConnections(), 10_000).unref();
  }));
  return { server, db, mailer, url, close };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const app = await start(loadConfig(process.env, { dev: process.argv.includes('--dev') }));
    for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => app.close());
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
