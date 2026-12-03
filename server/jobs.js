// The clean-ups (docs/architecture/03-backend.md, "Background jobs") on an in-process timer: one process, so no queue.
// ponytail: all of them every hour, the daily ones too; each is one indexed DELETE, so running them more often costs
// nothing worth splitting the timer for.

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const YEAR = 365 * DAY;

export function cleanUp(db, now = Date.now()) {
  // Sign-in links used, or expired, more than a day ago; sessions past their end.
  db.prepare('DELETE FROM login_token WHERE coalesce(used_at, expires_at) < ?').run(now - DAY);
  db.prepare('DELETE FROM session WHERE expires_at < ?').run(now);
  // Enquiries closed, and audit lines written, more than 12 months ago (04-data-model.md, "How long data is kept").
  db.prepare("DELETE FROM enquiry WHERE status = 'closed' AND closed_at < ?").run(now - YEAR);
  db.prepare('DELETE FROM audit_event WHERE at < ?').run(now - YEAR);
}

export function startJobs(db, log) {
  const timer = setInterval(() => {
    try {
      cleanUp(db);
      db.exec('PRAGMA optimize');
    } catch (err) {
      log.error({ event: 'clean-up failed', error: err.message });
    }
  }, HOUR);
  timer.unref();
  return () => clearInterval(timer);
}
