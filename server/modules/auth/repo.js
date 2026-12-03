// The SQL for accounts, sessions and sign-in links, the only place it is written. Tokens are stored as their SHA-256
// only (04-data-model.md): a copy of this database signs nobody in.

export const insertLoginToken = (db, hash, email, expiresAt) =>
  db.prepare('INSERT INTO login_token (token_hash, email, expires_at) VALUES (?, ?, ?)').run(hash, email, expiresAt);

// Spends a link in one statement, so two clicks at the same moment can't both sign in.
export const spendLoginToken = (db, hash, now) =>
  db.prepare(`UPDATE login_token SET used_at = ?
              WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email`).get(now, hash, now);

export const findAccountByEmail = (db, email) =>
  db.prepare('SELECT id, email, role, created_at FROM account WHERE email = ?').get(email);

export const hasTeacher = (db) => Boolean(db.prepare("SELECT 1 FROM account WHERE role = 'teacher'").get());

export const insertAccount = (db, a) =>
  db.prepare('INSERT INTO account (id, email, role, created_at) VALUES (?, ?, ?, ?)').run(a.id, a.email, a.role, a.created_at);

export const deleteAccount = (db, id) => db.prepare('DELETE FROM account WHERE id = ?').run(id);

export const insertSession = (db, hash, accountId, now, expiresAt) =>
  db.prepare('INSERT INTO session (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(hash, accountId, now, expiresAt);

export const findSession = (db, hash, now) =>
  db.prepare(`SELECT s.expires_at, a.id, a.email, a.role, a.created_at
              FROM session s JOIN account a ON a.id = s.account_id
              WHERE s.token_hash = ? AND s.expires_at > ?`).get(hash, now);

export function extendSession(db, hash, accountId, now, expiresAt) {
  db.prepare('UPDATE session SET expires_at = ? WHERE token_hash = ?').run(expiresAt, hash);
  db.prepare('UPDATE account SET last_seen_at = ? WHERE id = ?').run(now, accountId);
}

export const deleteSession = (db, hash) => db.prepare('DELETE FROM session WHERE token_hash = ?').run(hash);
