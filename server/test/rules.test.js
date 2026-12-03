// The server's standing rules (docs/architecture/03-backend.md, ADR-0004), checked on every run: no dependencies, ever;
// only Node's own modules; node:sqlite in one file; SQL never built from a template string. And the settings check.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';

const server = fileURLToPath(new URL('../', import.meta.url));
const code = fs.readdirSync(server, { recursive: true })
  .filter((file) => file.endsWith('.js') && !file.startsWith('data'))
  .map((file) => [file.split(path.sep).join('/'), fs.readFileSync(path.join(server, file), 'utf8')]);

test('no package.json lists a dependency', () => {
  for (const file of ['package.json', '../package.json']) {
    const pkg = JSON.parse(fs.readFileSync(path.join(server, file), 'utf8'));
    for (const key of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies']) {
      assert.equal(pkg[key], undefined, `server/${file} has ${key}`);
    }
  }
});

test('the server imports only Node\'s own modules and its own files', () => {
  for (const [file, text] of code) {
    for (const [, name] of text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      assert.ok(name.startsWith('node:') || name.startsWith('.'), `${file} imports "${name}"`);
    }
  }
});

test('only db/database.js opens node:sqlite', () => {
  const users = code.filter(([, text]) => /['"]node:sqlite['"]/.test(text)).map(([file]) => file);
  assert.deepEqual(users, ['db/database.js']);
});

test('SQL is never built from a template string', () => {
  for (const [file, text] of code) assert.doesNotMatch(text, /prepare\(\s*`[^`]*\$\{/, `${file} builds SQL from a template`);
});

test('online, a missing setting stops the start and says which', () => {
  assert.throws(() => loadConfig({}), (err) => ['PORT', 'DATABASE_PATH', 'PUBLIC_ORIGIN', 'TEACHER_EMAIL', 'MAIL_PROVIDER']
    .every((name) => err.message.includes(`${name} is not set`)));
  const full = {
    PORT: '8080', DATABASE_PATH: '/data/app.db', PUBLIC_ORIGIN: 'https://alif-to-ayah.example',
    TEACHER_EMAIL: 'teacher@alif-to-ayah.example', MAIL_PROVIDER: 'console',
  };
  const only = (env, pattern) => assert.throws(() => loadConfig(env), (err) => pattern.test(err.message)
    && !/is not set/.test(err.message));
  only({ ...full, PUBLIC_ORIGIN: 'https://alif-to-ayah.example/' }, /PUBLIC_ORIGIN must be an origin/);
  only({ ...full, PORT: 'eighty' }, /PORT must be/);
  only({ ...full, LOG_LEVEL: 'loud' }, /LOG_LEVEL/);
  only({ ...full, TEACHER_EMAIL: 'teacher' }, /TEACHER_EMAIL must be an email address/);
  only({ ...full, MAIL_PROVIDER: 'carrier-pigeon' }, /isn't built yet/);
  // Until phase G builds a real sender, a full online set stops on this alone: 'console' would put addresses in the log.
  assert.throws(() => loadConfig(full),
    (err) => err.message.startsWith('Cannot start: MAIL_PROVIDER "console" prints mail to the log, so it is for --dev only'));
});

test('--dev fills in the local settings', () => {
  const dev = loadConfig({}, { dev: true });
  assert.deepEqual([dev.port, dev.host, dev.publicOrigin, dev.logLevel, dev.mail.provider],
    [8780, '127.0.0.1', 'http://localhost:8780', 'debug', 'console']);
  assert.match(dev.databasePath, /server[\\/]data[\\/]dev\.db$/);
  assert.equal(loadConfig({ PORT: '9000' }, { dev: true }).publicOrigin, 'http://localhost:9000');
});
