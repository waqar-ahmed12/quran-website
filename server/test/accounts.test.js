// Phase D: signing in by emailed link (ADR-0007), learners (ADR-0008), and the right to see and delete everything
// (07-security-and-privacy.md). Every signed-in route is also called as the wrong person (09-testing.md).

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { cleanUp } from '../jobs.js';
import { ORIGIN, sendJson, signIn, startTest } from './helpers.js';

const DAY = 86_400_000;
const sha = (token) => createHash('sha256').update(token).digest();

describe('signing in', () => {
  let app;
  before(async () => {
    app = await startTest();
  });
  after(() => app.close());

  test('a link is emailed to any address, and only its hash is kept', async () => {
    const res = await sendJson(app, '/api/v1/auth/link', { email: ' Amina@Example.com ' });
    assert.equal(res.status, 202);
    const mail = app.mailer.sent.at(-1);
    assert.equal(mail.to, 'amina@example.com');
    const token = mail.text.match(new RegExp(`${ORIGIN}/account/#token=([\\w-]{43})\\n`))[1];
    const row = app.db.prepare('SELECT * FROM login_token WHERE email = ?').get('amina@example.com');
    assert.deepEqual(Buffer.from(row.token_hash), sha(token));
    assert.ok(row.expires_at - Date.now() <= 15 * 60_000);
    assert.equal(JSON.stringify(row).includes(token), false);
  });

  test('a bad email is 422; nothing is sent', async () => {
    const before = app.mailer.sent.length;
    assert.equal((await sendJson(app, '/api/v1/auth/link', { email: 'amina' })).status, 422);
    assert.equal(app.mailer.sent.length, before);
  });

  test('spending the link makes the account and sets the session cookie, as the rules say', async () => {
    const { cookie, account } = await signIn(app, 'bilal@example.com');
    assert.match(account.id, /^acc_/);
    assert.deepEqual([account.email, account.role], ['bilal@example.com', 'member']);
    assert.match(cookie, /^__Host-session=[\w-]{43}$/);
    await sendJson(app, '/api/v1/auth/link', { email: 'bilal@example.com' });
    const token = app.mailer.sent.at(-1).text.match(/#token=([\w-]+)/)[1];
    const res = await sendJson(app, '/api/v1/auth/verify', { token });
    const header = res.headers.get('set-cookie');
    for (const part of ['Path=/', 'Max-Age=2592000', 'HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(header.includes(part), part);
    assert.equal((await res.json()).account.id, account.id, 'the same email is the same account');
  });

  test('a link works once, for 15 minutes; anything else is 400', async () => {
    const { token } = await signIn(app, 'once@example.com');
    assert.equal((await sendJson(app, '/api/v1/auth/verify', { token })).status, 400, 'spent');
    await sendJson(app, '/api/v1/auth/link', { email: 'late@example.com' });
    const late = app.mailer.sent.at(-1).text.match(/#token=([\w-]+)/)[1];
    app.db.prepare('UPDATE login_token SET expires_at = ? WHERE token_hash = ?').run(Date.now() - 1, sha(late));
    assert.equal((await sendJson(app, '/api/v1/auth/verify', { token: late })).status, 400, 'expired');
    assert.equal((await sendJson(app, '/api/v1/auth/verify', { token: 'x'.repeat(43) })).status, 400, 'unknown');
    assert.equal((await sendJson(app, '/api/v1/auth/verify', { token: 42 })).status, 400, 'not a token');
  });

  test('the first account with TEACHER_EMAIL becomes the teacher', async () => {
    const { account } = await signIn(app, 'Teacher@Site.test');
    assert.equal(account.role, 'teacher');
  });

  test('/me says who is signed in; without a cookie, or with a stranger\'s, it is 401', async () => {
    const { cookie, account } = await signIn(app, 'me@example.com');
    const me = await app.call('/api/v1/me', { headers: { Cookie: cookie } });
    assert.deepEqual(await me.json(), { account, learners: [] });
    assert.equal((await app.call('/api/v1/me')).status, 401);
    assert.equal((await app.call('/api/v1/me', { headers: { Cookie: `__Host-session=${'y'.repeat(43)}` } })).status, 401);
  });

  test('a session in use is renewed (and its cookie sent again); one past its end is signed out', async () => {
    const { cookie } = await signIn(app, 'renew@example.com');
    const hash = sha(cookie.split('=')[1]);
    const fresh = await app.call('/api/v1/me', { headers: { Cookie: cookie } });
    assert.equal(fresh.headers.get('set-cookie'), null, 'not renewed on every request');
    app.db.prepare('UPDATE session SET expires_at = ? WHERE token_hash = ?').run(Date.now() + 10 * DAY, hash);
    const renewed = await app.call('/api/v1/me', { headers: { Cookie: cookie } });
    assert.match(renewed.headers.get('set-cookie'), /Max-Age=2592000/);
    const { expires_at: until } = app.db.prepare('SELECT expires_at FROM session WHERE token_hash = ?').get(hash);
    assert.ok(until > Date.now() + 29 * DAY);
    app.db.prepare('UPDATE session SET expires_at = ? WHERE token_hash = ?').run(Date.now() - 1, hash);
    assert.equal((await app.call('/api/v1/me', { headers: { Cookie: cookie } })).status, 401);
  });

  test('signing out ends that session and clears the cookie', async () => {
    const { cookie } = await signIn(app, 'out@example.com');
    const res = await sendJson(app, '/api/v1/auth/logout', undefined, { cookie });
    assert.equal(res.status, 204);
    assert.match(res.headers.get('set-cookie'), /^__Host-session=; .*Max-Age=0/);
    assert.equal((await app.call('/api/v1/me', { headers: { Cookie: cookie } })).status, 401);
  });
});

test('sign-in links are limited per email (3 an hour) and per address (5 an hour)', async () => {
  const app = await startTest({ config: { rateLimit: { linksPerHourPerEmail: 3, linksPerHourPerAddress: 5 } } });
  try {
    for (let i = 0; i < 3; i += 1) assert.equal((await sendJson(app, '/api/v1/auth/link', { email: 'a@example.com' })).status, 202);
    const fourth = await sendJson(app, '/api/v1/auth/link', { email: 'A@example.com' });
    assert.equal(fourth.status, 429);
    assert.ok(Number(fourth.headers.get('retry-after')) > 0);
    assert.equal((await sendJson(app, '/api/v1/auth/link', { email: 'b@example.com' })).status, 202, 'the fifth from here');
    assert.equal((await sendJson(app, '/api/v1/auth/link', { email: 'c@example.com' })).status, 429, 'the sixth from here');
  } finally {
    await app.close();
  }
});

describe('learners', () => {
  let app;
  let amina;
  let bilal;
  before(async () => {
    app = await startTest();
    amina = await signIn(app, 'amina@example.com');
    bilal = await signIn(app, 'bilal@example.com');
  });
  after(() => app.close());

  test('add, list, change and remove a learner', async () => {
    const added = await sendJson(app, '/api/v1/learners', { displayName: ' Yusuf ' }, { cookie: amina.cookie });
    assert.equal(added.status, 201);
    const { learner } = await added.json();
    assert.match(learner.id, /^lrn_/);
    assert.deepEqual([learner.displayName, learner.script, learner.names], ['Yusuf', 'madani', 'fatha']);

    const changed = await sendJson(app, `/api/v1/learners/${learner.id}`, { script: 'indopak', names: 'zabar' },
      { method: 'PATCH', cookie: amina.cookie });
    assert.deepEqual((await changed.json()).learner, { ...learner, script: 'indopak', names: 'zabar' });

    const listed = await app.call('/api/v1/learners', { headers: { Cookie: amina.cookie } });
    assert.deepEqual((await listed.json()).learners.map((l) => l.displayName), ['Yusuf']);

    const removed = await sendJson(app, `/api/v1/learners/${learner.id}`, undefined, { method: 'DELETE', cookie: amina.cookie });
    assert.equal(removed.status, 204);
    assert.deepEqual((await (await app.call('/api/v1/me', { headers: { Cookie: amina.cookie } })).json()).learners, []);
  });

  test('bad fields are 422, field by field; an empty change is 422 too', async () => {
    const res = await sendJson(app, '/api/v1/learners', { displayName: '', script: 'naskh' }, { cookie: amina.cookie });
    assert.deepEqual((await res.json()).errors, [{ field: 'displayName', problem: 'missing' }, { field: 'script', problem: 'not-allowed' }]);
    const { learner } = await (await sendJson(app, '/api/v1/learners', { displayName: 'Maryam' }, { cookie: amina.cookie })).json();
    const empty = await sendJson(app, `/api/v1/learners/${learner.id}`, {}, { method: 'PATCH', cookie: amina.cookie });
    assert.equal(empty.status, 422);
  });

  test('another family\'s learner is 404, never 403, and is left untouched', async () => {
    const { learner } = await (await sendJson(app, '/api/v1/learners', { displayName: 'Hana' }, { cookie: amina.cookie })).json();
    const rename = await sendJson(app, `/api/v1/learners/${learner.id}`, { displayName: 'Taken' }, { method: 'PATCH', cookie: bilal.cookie });
    assert.equal(rename.status, 404);
    const remove = await sendJson(app, `/api/v1/learners/${learner.id}`, undefined, { method: 'DELETE', cookie: bilal.cookie });
    assert.equal(remove.status, 404);
    assert.equal(app.db.prepare('SELECT display_name FROM learner WHERE id = ?').get(learner.id).display_name, 'Hana');
    assert.deepEqual((await (await app.call('/api/v1/learners', { headers: { Cookie: bilal.cookie } })).json()).learners, []);
  });

  test('an account holds at most 20 learners', async () => {
    const family = await signIn(app, 'big@example.com');
    for (let i = 0; i < 20; i += 1) {
      assert.equal((await sendJson(app, '/api/v1/learners', { displayName: `Child ${i}` }, { cookie: family.cookie })).status, 201);
    }
    assert.equal((await sendJson(app, '/api/v1/learners', { displayName: 'One more' }, { cookie: family.cookie })).status, 409);
  });
});

describe('your data', () => {
  let app;
  before(async () => {
    app = await startTest();
  });
  after(() => app.close());

  test('"Download my data" is one JSON file of every row about the account', async () => {
    const { cookie, account } = await signIn(app, 'export@example.com');
    const { learner } = await (await sendJson(app, '/api/v1/learners', { displayName: 'Yusuf' }, { cookie })).json();
    app.db.prepare(`INSERT INTO progress_event (id, learner_id, lesson, kind, item, correct, occurred_at, received_at)
                    VALUES ('evt_00000001', ?, 4, 'answer', 'b', 1, 1, 1)`).run(learner.id);
    const res = await app.call('/api/v1/me/export', { headers: { Cookie: cookie } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-disposition'), /^attachment; filename="my-data\.json"$/);
    const data = await res.json();
    assert.equal(data.account.email, 'export@example.com');
    assert.deepEqual(data.learners.map((l) => l.display_name), ['Yusuf']);
    assert.deepEqual(data.progressEvents.map((e) => e.id), ['evt_00000001']);
    assert.ok(data.auditEvents.some((e) => e.action === 'signed-in'));
    assert.doesNotMatch(JSON.stringify(data), /token_hash|code_hash/);
    assert.ok(app.db.prepare("SELECT 1 FROM audit_event WHERE account_id = ? AND action = 'exported'").get(account.id));
  });

  test('"Delete my account" removes every row about it at once, and signs out', async () => {
    const { cookie, account } = await signIn(app, 'leaving@example.com');
    const { learner } = await (await sendJson(app, '/api/v1/learners', { displayName: 'Maryam' }, { cookie })).json();
    app.db.prepare(`INSERT INTO progress_event (id, learner_id, lesson, kind, item, correct, occurred_at, received_at)
                    VALUES ('evt_00000002', ?, 4, 'answer', 'b', 0, 1, 1)`).run(learner.id);
    app.db.prepare('INSERT INTO lesson_progress (learner_id, lesson, done, updated_at) VALUES (?, 4, 1, 1)').run(learner.id);
    const res = await sendJson(app, '/api/v1/me', undefined, { method: 'DELETE', cookie });
    assert.equal(res.status, 204);
    assert.match(res.headers.get('set-cookie'), /Max-Age=0/);
    const left = (sql, id) => app.db.prepare(sql).get(id).n;
    assert.deepEqual([
      left('SELECT count(*) AS n FROM account WHERE id = ?', account.id),
      left('SELECT count(*) AS n FROM session WHERE account_id = ?', account.id),
      left('SELECT count(*) AS n FROM learner WHERE id = ?', learner.id),
      left('SELECT count(*) AS n FROM progress_event WHERE learner_id = ?', learner.id),
      left('SELECT count(*) AS n FROM lesson_progress WHERE learner_id = ?', learner.id),
    ], [0, 0, 0, 0, 0]);
    const trail = app.db.prepare('SELECT action FROM audit_event WHERE account_id = ? ORDER BY id').all(account.id);
    assert.equal(trail.at(-1).action, 'account-deleted');
    assert.equal((await app.call('/api/v1/me', { headers: { Cookie: cookie } })).status, 401);
  });
});

test('every signed-in route, called signed out, is 401', async () => {
  const app = await startTest();
  try {
    const routes = [['GET', '/api/v1/me'], ['DELETE', '/api/v1/me'], ['GET', '/api/v1/me/export'], ['POST', '/api/v1/auth/logout'],
      ['GET', '/api/v1/learners'], ['POST', '/api/v1/learners'], ['PATCH', '/api/v1/learners/lrn_x'], ['DELETE', '/api/v1/learners/lrn_x']];
    for (const [method, path] of routes) {
      const res = await app.call(path, { method, headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: method === 'GET' ? undefined : '{}' });
      assert.equal(res.status, 401, `${method} ${path}`);
    }
  } finally {
    await app.close();
  }
});

test('the clean-up removes old links, ended sessions, and enquiries and audit lines past 12 months', async () => {
  const app = await startTest();
  try {
    const { account } = await signIn(app, 'tidy@example.com');
    const now = Date.now();
    const { db } = app;
    db.prepare('INSERT INTO login_token (token_hash, email, expires_at) VALUES (?, ?, ?)').run(sha('old'), 'x@example.com', now - 2 * DAY);
    db.prepare('INSERT INTO login_token (token_hash, email, expires_at) VALUES (?, ?, ?)').run(sha('new'), 'x@example.com', now + 60_000);
    db.prepare('INSERT INTO session (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sha('gone'), account.id, 0, now - 1);
    db.prepare(`INSERT INTO enquiry (id, name, email, message, status, created_at, closed_at)
                VALUES ('enq_old', 'A', 'a@example.com', 'Hi', 'closed', 0, ?)`).run(now - 400 * DAY);
    db.prepare(`INSERT INTO enquiry (id, name, email, message, status, created_at, closed_at)
                VALUES ('enq_recent', 'B', 'b@example.com', 'Hi', 'closed', 0, ?)`).run(now - 10 * DAY);
    db.prepare("INSERT INTO audit_event (account_id, action, at) VALUES ('acc_x', 'exported', ?)").run(now - 400 * DAY);
    cleanUp(db, now);
    const has = (sql, ...args) => Boolean(db.prepare(sql).get(...args));
    assert.equal(has('SELECT 1 FROM login_token WHERE token_hash = ?', sha('old')), false);
    assert.equal(has('SELECT 1 FROM login_token WHERE token_hash = ?', sha('new')), true);
    assert.equal(has('SELECT 1 FROM session WHERE token_hash = ?', sha('gone')), false);
    assert.equal(has("SELECT 1 FROM enquiry WHERE id = 'enq_old'"), false);
    assert.equal(has("SELECT 1 FROM enquiry WHERE id = 'enq_recent'"), true);
    assert.equal(has("SELECT 1 FROM audit_event WHERE account_id = 'acc_x'"), false);
    assert.equal(has('SELECT 1 FROM session WHERE account_id = ?', account.id), true, 'a live session stays');
  } finally {
    await app.close();
  }
});
