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
  assert.throws(() => loadConfig({}), (err) => ['PORT', 'DATABASE_PATH', 'PUBLIC_ORIGIN']
    .every((name) => err.message.includes(`${name} is not set`)));
  const base = { PORT: '8080', DATABASE_PATH: '/data/app.db' };
  assert.throws(() => loadConfig({ ...base, PUBLIC_ORIGIN: 'https://alif-to-ayah.example/' }), /PUBLIC_ORIGIN must be an origin/);
  assert.throws(() => loadConfig({ ...base, PORT: 'eighty', PUBLIC_ORIGIN: 'https://alif-to-ayah.example' }), /PORT must be/);
  assert.throws(() => loadConfig({ ...base, PUBLIC_ORIGIN: 'https://alif-to-ayah.example', LOG_LEVEL: 'loud' }), /LOG_LEVEL/);
});

test('a full set of settings is taken as given; --dev fills in the local ones', () => {
  const online = loadConfig({ PORT: '8080', DATABASE_PATH: '/data/app.db', PUBLIC_ORIGIN: 'https://alif-to-ayah.example' });
  assert.deepEqual([online.port, online.host, online.logLevel, online.dev], [8080, '0.0.0.0', 'info', false]);
  const dev = loadConfig({}, { dev: true });
  assert.deepEqual([dev.port, dev.host, dev.publicOrigin, dev.logLevel], [8780, '127.0.0.1', 'http://localhost:8780', 'debug']);
  assert.match(dev.databasePath, /server[\\/]data[\\/]dev\.db$/);
});
