// The learner table's SQL, the only place it is written. Every statement names the account too, so one family can
// never read or change another's learner, whatever id it sends.

export const list = (db, accountId) =>
  db.prepare(`SELECT id, display_name, script, names, created_at FROM learner WHERE account_id = ?
              ORDER BY created_at, id`).all(accountId);

export const get = (db, accountId, id) =>
  db.prepare('SELECT id, display_name, script, names, created_at FROM learner WHERE account_id = ? AND id = ?')
    .get(accountId, id);

export const count = (db, accountId) => db.prepare('SELECT count(*) AS n FROM learner WHERE account_id = ?').get(accountId).n;

export const insert = (db, l) =>
  db.prepare('INSERT INTO learner (id, account_id, display_name, script, names, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(l.id, l.account_id, l.display_name, l.script, l.names, l.created_at);

// A field left out (null) keeps its value.
export const update = (db, accountId, id, f) =>
  db.prepare(`UPDATE learner SET display_name = coalesce(?, display_name), script = coalesce(?, script),
              names = coalesce(?, names) WHERE account_id = ? AND id = ?`)
    .run(f.displayName ?? null, f.script ?? null, f.names ?? null, accountId, id).changes;

export const remove = (db, accountId, id) =>
  db.prepare('DELETE FROM learner WHERE account_id = ? AND id = ?').run(accountId, id).changes;
