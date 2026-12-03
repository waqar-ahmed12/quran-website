// The only file that imports node:sqlite (docs/architecture/03-backend.md): Node marks it as still in development, so
// moving to another SQLite driver touches this file and nothing else.

import { DatabaseSync } from 'node:sqlite';

export function openDatabase(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON'); // off by default in SQLite, and every ON DELETE CASCADE depends on it
  db.exec('PRAGMA busy_timeout = 5000');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL'); // readers never wait for the writer
  return db;
}

// fn runs inside one transaction: all of it is saved, or none of it.
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
