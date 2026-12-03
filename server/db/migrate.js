// Applies db/migrations/NNNN_name.sql in order, each in its own transaction, and keeps the number of the last one in
// PRAGMA user_version, so there is no migrations table to look after (docs/architecture/04-data-model.md, "Changing the
// schema"). An applied migration is never edited: a fix is a new file. Any failure stops the server's start.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transaction } from './database.js';

const MIGRATIONS = fileURLToPath(new URL('./migrations/', import.meta.url));

export function migrate(db, dir = MIGRATIONS) {
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  files.forEach((file, i) => {
    if (Number(file.slice(0, 4)) !== i + 1) {
      throw new Error(`Migration ${file} is out of sequence: the next one should be number ${i + 1}.`);
    }
  });
  const from = db.prepare('PRAGMA user_version').get().user_version;
  if (from > files.length) {
    throw new Error(`The database is at migration ${from}, but this code knows only ${files.length}: the code is older.`);
  }
  for (const file of files.slice(from)) {
    transaction(db, () => {
      db.exec(fs.readFileSync(path.join(dir, file), 'utf8'));
      db.exec(`PRAGMA user_version = ${Number(file.slice(0, 4))}`); // a pragma takes no ? placeholder
    });
  }
  return { from, to: files.length };
}
