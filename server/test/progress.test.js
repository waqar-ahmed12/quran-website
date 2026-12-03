// Phase E, the server's half: progress events in, totals out (docs/architecture/06-sync.md, ADR-0006).

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { project } from '../modules/progress/project.js';
import { sendJson, signIn, startTest } from './helpers.js';

let next = 0;
const ev = (kind, fields = {}) => ({ id: `evt_${String(next += 1).padStart(8, '0')}`, lesson: 4, kind, at: 1_000_000 + next, ...fields });
const answer = (item, correct, at) => ev('answer', { item, correct, ...(at ? { at } : {}) });
// What the server keeps: the same event as a row.
const row = (e) => ({ id: e.id, kind: e.kind, item: e.item ?? null, correct: e.kind === 'answer' ? Number(e.correct) : null,
  data: e.data ? JSON.stringify(e.data) : null, occurred_at: e.at });

// A seeded shuffle, so a failure can be repeated.
function shuffled(list, seed) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    const j = seed % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

describe('the totals (project.js)', () => {
  test('two devices offline: right 3, wrong 1, and a run of 1, whichever arrives first', () => {
    const phone = [answer('تَ', true, 10_00), answer('تَ', true, 10_01)].map(row);
    const laptop = [answer('تَ', false, 10_05), answer('تَ', true, 10_06)].map(row);
    for (const events of [[...phone, ...laptop], [...laptop, ...phone]]) {
      const t = project(events).items.get('تَ');
      assert.deepEqual([t.right, t.wrong, t.streak], [3, 1, 1]);
    }
  });

  test('any order of arrival gives the same totals', () => {
    const events = [answer('بَ', true), answer('بَ', false), answer('تَ', true), ev('seen', { item: 'ثَ' }), answer('بَ', true),
      answer('بَ', true), ev('done'), answer('تَ', false), ev('undone'), ev('done')].map(row);
    const expected = JSON.stringify([...project(events).items]);
    for (let seed = 1; seed <= 50; seed += 1) assert.equal(JSON.stringify([...project(shuffled(events, seed)).items]), expected);
    assert.equal(project(shuffled(events, 7)).done, true, 'the latest of done and undone, by time');
  });

  test('a reset wins over everything before it', () => {
    const t = project([answer('بَ', true), answer('بَ', true), ev('done'), ev('reset'), answer('بَ', false)].map(row));
    assert.deepEqual([t.items.get('بَ').right, t.items.get('بَ').wrong, t.done], [0, 1, null]);
  });

  test('a baseline is where an item starts; two baselines take the larger of each number', () => {
    const one = ev('baseline', { item: 'بَ', data: { right: 12, wrong: 3, streak: 2 } });
    const two = ev('baseline', { item: 'بَ', data: { right: 5, wrong: 7, streak: 4 } });
    const t = project([one, two, answer('بَ', true)].map(row)).items.get('بَ');
    assert.deepEqual([t.seen, t.right, t.wrong, t.streak], [true, 13, 7, 5]);
  });

  test('counts stop at 9999, as on the device', () => {
    const base = ev('baseline', { item: 'بَ', data: { right: 9999, wrong: 0, streak: 9999 } });
    const t = project([base, answer('بَ', true)].map(row)).items.get('بَ');
    assert.deepEqual([t.right, t.streak], [9999, 9999]);
  });
});

describe('POST /learners/{id}/events and GET /learners/{id}/progress', () => {
  let app;
  let family;
  let learnerId;
  before(async () => {
    app = await startTest();
    family = await signIn(app, 'family@example.com');
    learnerId = (await (await sendJson(app, '/api/v1/learners', { displayName: 'Yusuf' }, { cookie: family.cookie })).json()).learner.id;
  });
  after(() => app.close());
  const send = (events, cookie = family.cookie, id = learnerId) =>
    sendJson(app, `/api/v1/learners/${id}/events`, { events }, { cookie });
  const now = () => Date.now();

  test('events are kept once, and the totals come back', async () => {
    const batch = [answer('بَ', true, now()), answer('بَ', false, now()), ev('seen', { item: 'ا', at: now() }), ev('done', { at: now() })];
    const res = await send(batch);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.accepted, batch.map((e) => e.id));
    assert.deepEqual(body.duplicates, []);
    assert.deepEqual(body.progress.lessons, { 4: { done: true } });
    assert.deepEqual(body.progress.items['4']['بَ'], { seen: false, right: 1, wrong: 1, streak: 0 });
    assert.equal(body.progress.items['4']['ا'].seen, true);

    const again = await (await send(batch)).json();
    assert.deepEqual([again.accepted, again.duplicates], [[], batch.map((e) => e.id)]);
    assert.deepEqual(again.progress, body.progress, 'sending the same batch twice changes nothing');
    const read = await app.call(`/api/v1/learners/${learnerId}/progress`, { headers: { Cookie: family.cookie } });
    assert.deepEqual(await read.json(), body.progress);
  });

  test('a device clock in the future, or before the account, is kept in bounds', async () => {
    const future = ev('seen', { item: 'ب', at: Date.UTC(2031, 0, 1) });
    const past = ev('seen', { item: 'ت', at: 0 });
    assert.equal((await send([future, past])).status, 200);
    const times = app.db.prepare('SELECT id, occurred_at FROM progress_event WHERE id IN (?, ?)').all(future.id, past.id);
    const at = Object.fromEntries(times.map((t) => [t.id, t.occurred_at]));
    assert.ok(at[future.id] <= Date.now() + 5 * 60_000);
    assert.equal(at[past.id], family.account.createdAt);
  });

  test('a bad event is named by its place, and nothing of the batch is kept', async () => {
    const good = answer('بَ', true, now());
    const res = await send([good, { ...answer('بَ', true), lesson: 30 }, { ...ev('seen'), item: undefined }, ev('answer', { item: 'b' })]);
    assert.equal(res.status, 422);
    assert.deepEqual((await res.json()).errors, [
      { field: 'events[1].lesson', problem: 'invalid' },
      { field: 'events[2].item', problem: 'invalid' },
      { field: 'events[3].correct', problem: 'invalid' },
    ]);
    assert.equal(app.db.prepare('SELECT count(*) AS n FROM progress_event WHERE id = ?').get(good.id).n, 0);
    assert.equal((await sendJson(app, `/api/v1/learners/${learnerId}/events`, {}, { cookie: family.cookie })).status, 422);
  });

  test('more than 200 events in one batch is 413', async () => {
    const many = Array.from({ length: 201 }, () => ev('seen', { item: 'ا' }));
    assert.equal((await send(many)).status, 413);
  });

  test('another family\'s learner is 404 both ways; signed out is 401', async () => {
    const other = await signIn(app, 'other@example.com');
    assert.equal((await send([answer('بَ', true)], other.cookie)).status, 404);
    assert.equal((await app.call(`/api/v1/learners/${learnerId}/progress`, { headers: { Cookie: other.cookie } })).status, 404);
    assert.equal((await send([answer('بَ', true)], '')).status, 401, 'no cookie at all');
  });

  test('deleting the learner deletes its events and totals', async () => {
    const { learner } = await (await sendJson(app, '/api/v1/learners', { displayName: 'Brief' }, { cookie: family.cookie })).json();
    await send([answer('بَ', true, now())], family.cookie, learner.id);
    await sendJson(app, `/api/v1/learners/${learner.id}`, undefined, { method: 'DELETE', cookie: family.cookie });
    const left = (sql) => app.db.prepare(sql).get(learner.id).n;
    assert.equal(left('SELECT count(*) AS n FROM progress_event WHERE learner_id = ?'), 0);
    assert.equal(left('SELECT count(*) AS n FROM item_progress WHERE learner_id = ?'), 0);
  });
});

test('event batches are limited per account (120 a minute)', async () => {
  const app = await startTest({ config: { rateLimit: { eventBatchesPerMinute: 2 } } });
  try {
    const { cookie } = await signIn(app, 'busy@example.com');
    const { learner } = await (await sendJson(app, '/api/v1/learners', { displayName: 'A' }, { cookie })).json();
    const post = () => sendJson(app, `/api/v1/learners/${learner.id}/events`, { events: [] }, { cookie });
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 429);
  } finally {
    await app.close();
  }
});
