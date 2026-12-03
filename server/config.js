// Every setting the server reads, checked once at start (docs/architecture/03-backend.md, "Configuration"). A missing
// or bad one stops the server with a message that names it. With --dev, local defaults fill in whatever isn't set.
//
//   PORT           where to listen                                    dev: 8780
//   HOST           which address to listen on                         dev: 127.0.0.1 (this PC only), else 0.0.0.0
//   DATABASE_PATH  the SQLite file, on the persistent volume online   dev: server/data/dev.db (git-ignored)
//   PUBLIC_ORIGIN  the site's own origin: the only one allowed to send changing requests, and the base of links
//                  dev: http://localhost:8780. The site's name isn't chosen yet, so the notes use the placeholder
//                  https://alif-to-ayah.example; the real name is this one setting.
//   LOG_LEVEL      debug, info, error or silent                       dev: debug, else info
//
// Phase C adds TEACHER_EMAIL and the MAIL_ settings, with the first email.

import { fileURLToPath } from 'node:url';

const LEVELS = ['debug', 'info', 'error', 'silent'];

export function loadConfig(env = process.env, { dev = false } = {}) {
  const port = env.PORT ?? (dev ? '8780' : undefined);
  const config = {
    port: Number(port),
    host: env.HOST ?? (dev ? '127.0.0.1' : '0.0.0.0'),
    databasePath: env.DATABASE_PATH ?? (dev ? fileURLToPath(new URL('./data/dev.db', import.meta.url)) : undefined),
    publicOrigin: env.PUBLIC_ORIGIN ?? (dev ? `http://localhost:${port}` : undefined),
    logLevel: env.LOG_LEVEL ?? (dev ? 'debug' : 'info'),
    dev,
    rateLimit: { perMinute: 300 },
  };

  const wrong = [];
  if (port === undefined) wrong.push('PORT is not set');
  else if (!/^\d+$/.test(port) || config.port > 65535) wrong.push(`PORT must be a port number, not "${port}"`);
  if (!config.databasePath) wrong.push('DATABASE_PATH is not set');
  if (config.publicOrigin === undefined) wrong.push('PUBLIC_ORIGIN is not set');
  else if (!isOrigin(config.publicOrigin)) {
    wrong.push(`PUBLIC_ORIGIN must be an origin such as https://alif-to-ayah.example (no path, no slash at the end)`);
  }
  if (!LEVELS.includes(config.logLevel)) wrong.push(`LOG_LEVEL must be one of ${LEVELS.join(', ')}`);
  if (wrong.length) throw new Error(`Cannot start: ${wrong.join('; ')}.`);
  return config;
}

function isOrigin(value) {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}
