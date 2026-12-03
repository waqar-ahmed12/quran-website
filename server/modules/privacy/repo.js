// The audit table's SQL, and the one read that crosses every module's tables: "Download my data" must miss nothing
// (07-security-and-privacy.md), so this reads each table about an account, read-only. Token and session hashes and
// invite codes are left out: they are keys, not data about anyone.

export const insertAudit = (db, accountId, action, subjectId, at) =>
  db.prepare('INSERT INTO audit_event (account_id, action, subject_id, at) VALUES (?, ?, ?, ?)')
    .run(accountId, action, subjectId, at);

export function rowsAbout(db, accountId) {
  const all = (sql) => db.prepare(sql).all(accountId);
  return {
    account: db.prepare('SELECT id, email, role, created_at, last_seen_at FROM account WHERE id = ?').get(accountId),
    learners: all('SELECT id, display_name, script, names, created_at FROM learner WHERE account_id = ?'),
    progressEvents: all(`SELECT e.* FROM progress_event e JOIN learner l ON l.id = e.learner_id
                         WHERE l.account_id = ? ORDER BY e.occurred_at`),
    itemProgress: all('SELECT p.* FROM item_progress p JOIN learner l ON l.id = p.learner_id WHERE l.account_id = ?'),
    lessonProgress: all('SELECT p.* FROM lesson_progress p JOIN learner l ON l.id = p.learner_id WHERE l.account_id = ?'),
    sharedWithTeachers: all(`SELECT n.learner_id, n.teacher_id, n.started_at, n.ended_at FROM enrolment n
                             JOIN learner l ON l.id = n.learner_id WHERE l.account_id = ?`),
    teaching: all('SELECT learner_id, started_at, ended_at FROM enrolment WHERE teacher_id = ?'),
    invites: all('SELECT note, expires_at, used_at FROM invite WHERE teacher_id = ?'),
    sessions: all('SELECT created_at, expires_at FROM session WHERE account_id = ?'),
    auditEvents: all('SELECT action, subject_id, at FROM audit_event WHERE account_id = ? ORDER BY at'),
  };
}
