// The database side of phase B: the migrations, and the promises the first schema makes
// (docs/architecture/04-data-model.md).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../db/database.js';
import { migrate } from '../db/migrate.js';

const FIRST = fileURLToPath(new URL('../db/migrations/0001_init.sql', import.meta.url));
const now = Date.now();
const userVersion = (db) => db.prepare('PRAGMA user_version').get().user_version;

function fresh() {
  const db = openDatabase(':memory:');
  migrate(db);
  db.prepare('INSERT INTO account (id, email, created_at) VALUES (?, ?, ?)').run('acc_1', 'amina@example.com', now);
  db.prepare('INSERT INTO learner (id, account_id, display_name, created_at) VALUES (?, ?, ?, ?)').run('lrn_1', 'acc_1', 'Amina', now);
  return db;
}

const addEvent = (db, id, lesson = 4) => db.prepare(`INSERT INTO progress_event
  (id, learner_id, lesson, kind, item, correct, occurred_at, received_at) VALUES (?, 'lrn_1', ?, 'answer', 'b', 1, ?, ?)
  ON CONFLICT (id) DO NOTHING`).run(id, lesson, now, now);

// A scratch folder of migrations: the real first one, then whatever the test needs.
function migrationsWith(extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
  fs.copyFileSync(FIRST, path.join(dir, '0001_init.sql'));
  for (const [name, sql] of Object.entries(extra)) fs.writeFileSync(path.join(dir, name), sql);
  return dir;
}

test('the first migration builds every table and records its number', () => {
  const db = openDatabase(':memory:');
  assert.deepEqual(migrate(db), { from: 0, to: 1 });
  assert.equal(userVersion(db), 1);
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").all().map((row) => row.name);
  assert.deepEqual(tables, ['account', 'audit_event', 'enquiry', 'enrolment', 'invite', 'item_progress', 'learner',
    'lesson_progress', 'login_token', 'progress_event', 'session']);
});

test('running the migrations again changes nothing', () => {
  const db = fresh();
  assert.deepEqual(migrate(db), { from: 1, to: 1 });
  assert.equal(db.prepare('SELECT count(*) AS n FROM learner').get().n, 1);
});

test('a migration that fails leaves the database as it was', () => {
  const db = openDatabase(':memory:');
  const dir = migrationsWith({ '0002_broken.sql': 'CREATE TABLE half (x INTEGER) STRICT;\nINSERT INTO missing VALUES (1);' });
  assert.throws(() => migrate(db, dir), /no such table: missing/);
  assert.equal(userVersion(db), 1, 'the first one stands');
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name = 'half'").get().n, 0, 'nothing of the second');
});

test('a gap in the numbers, or a database newer than the code, stops the start', () => {
  assert.throws(() => migrate(openDatabase(':memory:'), migrationsWith({ '0003_skipped.sql': 'SELECT 1;' })), /out of sequence/);
  const newer = openDatabase(':memory:');
  newer.exec('PRAGMA user_version = 2');
  assert.throws(() => migrate(newer), /code is older/);
});

test('deleting an account deletes its learners and their progress (foreign keys are on)', () => {
  const db = fresh();
  addEvent(db, 'evt_00000001');
  db.prepare('DELETE FROM account WHERE id = ?').run('acc_1');
  assert.equal(db.prepare('SELECT count(*) AS n FROM learner').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM progress_event').get().n, 0);
});

test('an email address is one account, in any case', () => {
  const db = fresh();
  assert.throws(() => db.prepare('INSERT INTO account (id, email, created_at) VALUES (?, ?, ?)').run('acc_2', 'AMINA@Example.com', now),
    /UNIQUE constraint failed/);
});

test('a repeated event is skipped, but a bad one is never dropped in silence', () => {
  const db = fresh();
  assert.equal(addEvent(db, 'evt_00000001').changes, 1);
  assert.equal(addEvent(db, 'evt_00000001').changes, 0);
  assert.throws(() => addEvent(db, 'evt_00000002', 30), /CHECK constraint failed/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM progress_event').get().n, 1);
});

test('a wrong type is an error, not a surprise (STRICT tables)', () => {
  const db = fresh();
  assert.throws(() => addEvent(db, 'evt_00000003', 'four'), /cannot store TEXT value in INTEGER column/);
});
