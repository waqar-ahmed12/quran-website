// Progress in, totals out (06-sync.md). A batch of events is kept in one transaction with the totals it changes, so a
// reader never sees one without the other. Device clocks can be wrong: a time is kept between the account's creation
// and five minutes from now, so a clock set to 2031 can't put an answer in the future.

import { transaction } from '../../db/database.js';
import { project } from './project.js';
import * as repo from './repo.js';

const AHEAD = 5 * 60_000;

export function record(db, account, learnerId, events) {
  const now = Date.now();
  return transaction(db, () => {
    const accepted = [];
    const duplicates = [];
    const touched = new Set();
    for (const e of events) {
      const kept = repo.insertEvent(db, {
        id: e.id,
        learnerId,
        lesson: e.lesson,
        kind: e.kind,
        item: e.item ?? null,
        correct: e.kind === 'answer' ? Number(e.correct) : null,
        data: e.kind === 'baseline' ? JSON.stringify(e.data) : null,
        occurredAt: Math.min(Math.max(e.at, account.createdAt), now + AHEAD),
        receivedAt: now,
      });
      (kept ? accepted : duplicates).push(e.id);
      if (kept) touched.add(e.lesson);
    }
    for (const lesson of touched) repo.replaceTotals(db, learnerId, lesson, project(repo.lessonEvents(db, learnerId, lesson)));
    return { accepted, duplicates, progress: progressOf(db, learnerId) };
  });
}

// The shape the device merges (05-api.md, "Examples"): { lessons: { 4: { done } }, items: { 4: { بَ: { … } } } }.
export function progressOf(db, learnerId) {
  const lessons = {};
  const items = {};
  for (const row of repo.lessonTotals(db, learnerId)) lessons[row.lesson] = { done: row.done === 1 };
  for (const row of repo.itemTotals(db, learnerId)) {
    items[row.lesson] ??= {};
    items[row.lesson][row.item] = { seen: row.seen === 1, right: row.right_count, wrong: row.wrong_count, streak: row.streak };
  }
  return { lessons, items };
}
