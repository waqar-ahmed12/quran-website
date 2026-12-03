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
//   TEACHER_EMAIL  gets an alert for each enquiry                     dev: teacher@alif-to-ayah.example
//   MAIL_PROVIDER  how mail goes out. Only 'console' is built: it prints the mail on this PC, so it is allowed with
//                  --dev only (an email address must never reach a host's log). The real provider comes in phase G,
//                  with MAIL_FROM and MAIL_API_KEY.                   dev: console

import { fileURLToPath } from 'node:url';

const LEVELS = ['debug', 'info', 'error', 'silent'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function loadConfig(env = process.env, { dev = false } = {}) {
  const port = env.PORT ?? (dev ? '8780' : undefined);
  const config = {
    port: Number(port),
    host: env.HOST ?? (dev ? '127.0.0.1' : '0.0.0.0'),
    databasePath: env.DATABASE_PATH ?? (dev ? fileURLToPath(new URL('./data/dev.db', import.meta.url)) : undefined),
    publicOrigin: env.PUBLIC_ORIGIN ?? (dev ? `http://localhost:${port}` : undefined),
    logLevel: env.LOG_LEVEL ?? (dev ? 'debug' : 'info'),
    teacherEmail: env.TEACHER_EMAIL ?? (dev ? 'teacher@alif-to-ayah.example' : undefined),
    mail: { provider: env.MAIL_PROVIDER ?? (dev ? 'console' : undefined) },
    dev,
    rateLimit: {
      perMinute: 300, enquiriesPerHour: 5, linksPerHourPerAddress: 5, linksPerHourPerEmail: 3, eventBatchesPerMinute: 120,
    },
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
  if (!config.teacherEmail) wrong.push('TEACHER_EMAIL is not set');
  else if (!EMAIL.test(config.teacherEmail)) wrong.push('TEACHER_EMAIL must be an email address');
  const { provider } = config.mail;
  if (!provider) wrong.push('MAIL_PROVIDER is not set');
  else if (provider !== 'console') wrong.push(`MAIL_PROVIDER "${provider}" isn't built yet: only "console" is, until phase G`);
  else if (!dev) wrong.push('MAIL_PROVIDER "console" prints mail to the log, so it is for --dev only (phase G adds a real one)');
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
