// The SQL for progress: the events (never updated) and the totals worked out from them (04-data-model.md).

// ON CONFLICT (id) DO NOTHING skips only a true repeat; INSERT OR IGNORE would also drop a row that breaks a CHECK,
// in silence (03-backend.md, "Gotchas").
export const insertEvent = (db, e) =>
  db.prepare(`INSERT INTO progress_event (id, learner_id, lesson, kind, item, correct, data, occurred_at, received_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`)
    .run(e.id, e.learnerId, e.lesson, e.kind, e.item, e.correct, e.data, e.occurredAt, e.receivedAt).changes;

export const lessonEvents = (db, learnerId, lesson) =>
  db.prepare(`SELECT id, kind, item, correct, data, occurred_at FROM progress_event
              WHERE learner_id = ? AND lesson = ?`).all(learnerId, lesson);

export function replaceTotals(db, learnerId, lesson, { items, done, updatedAt }) {
  db.prepare('DELETE FROM item_progress WHERE learner_id = ? AND lesson = ?').run(learnerId, lesson);
  db.prepare('DELETE FROM lesson_progress WHERE learner_id = ? AND lesson = ?').run(learnerId, lesson);
  const insert = db.prepare(`INSERT INTO item_progress (learner_id, lesson, item, seen, right_count, wrong_count, streak, last_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const [item, t] of items) insert.run(learnerId, lesson, item, t.seen ? 1 : 0, t.right, t.wrong, t.streak, t.lastAt);
  if (done !== null) {
    db.prepare('INSERT INTO lesson_progress (learner_id, lesson, done, updated_at) VALUES (?, ?, ?, ?)')
      .run(learnerId, lesson, done ? 1 : 0, updatedAt);
  }
}

export const itemTotals = (db, learnerId) =>
  db.prepare(`SELECT lesson, item, seen, right_count, wrong_count, streak FROM item_progress
              WHERE learner_id = ? ORDER BY lesson, item`).all(learnerId);

export const lessonTotals = (db, learnerId) =>
  db.prepare('SELECT lesson, done FROM lesson_progress WHERE learner_id = ? ORDER BY lesson').all(learnerId);
