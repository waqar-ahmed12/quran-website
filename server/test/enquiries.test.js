// Phase C: POST /api/v1/enquiries saves the contact page's message and tells the teacher (ADR-0010).

import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { ORIGIN, startTest } from './helpers.js';

const good = {
  name: 'Amina',
  email: 'amina@example.com',
  forWhom: 'my-child',
  level: 'Knows a few letters',
  timezone: 'Europe/London',
  message: 'Could my daughter start in January?',
  website: '',
};

describe('enquiries', () => {
  let app;
  const send = (body) => app.call('/api/v1/enquiries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify(body),
  });
  const rows = () => app.db.prepare('SELECT * FROM enquiry ORDER BY created_at').all();

  before(async () => {
    app = await startTest();
  });
  beforeEach(() => {
    app.db.exec('DELETE FROM enquiry');
    app.mailer.sent.length = 0;
  });
  after(() => app.close());

  test('a good enquiry is saved, and the teacher gets an alert they can reply to', async () => {
    const res = await send(good);
    assert.equal(res.status, 202);
    const [row] = rows();
    assert.match(row.id, /^enq_[\w-]{12}$/);
    assert.deepEqual(
      [row.name, row.email, row.for_whom, row.level, row.timezone, row.message, row.status],
      ['Amina', 'amina@example.com', 'my-child', 'Knows a few letters', 'Europe/London', good.message, 'new'],
    );
    const [mail] = app.mailer.sent;
    assert.equal(mail.to, 'teacher@site.test');
    assert.equal(mail.replyTo, 'amina@example.com');
    assert.equal(mail.subject, 'Enquiry from Amina');
    assert.match(mail.text, /Lessons for: their child/);
    assert.match(mail.text, /Could my daughter start in January\?/);
  });

  test('name, email and message are enough; the rest is kept as not said', async () => {
    assert.equal((await send({ name: ' Bilal ', email: 'b@example.org', message: 'Hello' })).status, 202);
    const [row] = rows();
    assert.deepEqual([row.name, row.for_whom, row.level, row.timezone], ['Bilal', null, null, null]);
    assert.match(app.mailer.sent[0].text, /Starting from: not said/);
  });

  test('each field that is wrong is named, and nothing is kept or sent', async () => {
    const res = await send({ name: '', email: 'amina@', forWhom: 'my-cat', level: 'x'.repeat(81), message: '   ' });
    assert.equal(res.status, 422);
    assert.equal(res.headers.get('content-type'), 'application/problem+json');
    assert.deepEqual((await res.json()).errors, [
      { field: 'name', problem: 'missing' },
      { field: 'email', problem: 'invalid' },
      { field: 'forWhom', problem: 'not-allowed' },
      { field: 'level', problem: 'too-long' },
      { field: 'message', problem: 'missing' },
    ]);
    assert.deepEqual([rows().length, app.mailer.sent.length], [0, 0]);
  });

  test('a name on two lines, a field that is not text, or a body that is not an object, is refused', async () => {
    const twoLines = await send({ ...good, name: 'Amina\r\nBcc: everyone@example.com' });
    assert.deepEqual((await twoLines.json()).errors, [{ field: 'name', problem: 'invalid' }]);
    const notText = await send({ ...good, message: { text: 'hi' } });
    assert.deepEqual((await notText.json()).errors, [{ field: 'message', problem: 'invalid' }]);
    assert.equal((await send([good])).status, 422);
    assert.equal(rows().length, 0);
  });

  test('a bot that fills the hidden field gets the same 202, and nothing is kept or sent', async () => {
    const res = await send({ ...good, website: 'https://spam.example' });
    assert.equal(res.status, 202);
    assert.deepEqual([rows().length, app.mailer.sent.length], [0, 0]);
  });

  test('if the alert cannot be sent, the enquiry is still kept', async () => {
    const working = app.mailer.send;
    app.mailer.send = async () => { throw new Error('provider down'); };
    try {
      assert.equal((await send(good)).status, 202);
      assert.equal(rows().length, 1);
    } finally {
      app.mailer.send = working;
    }
  });
});

test('after the hour\'s allowance, enquiries are 429 with Retry-After; refused ones never count', async () => {
  const app = await startTest({ config: { rateLimit: { enquiriesPerHour: 2 } } });
  const send = (body) => app.call('/api/v1/enquiries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify(body),
  });
  try {
    assert.equal((await send({ ...good, email: 'typo@' })).status, 422);
    assert.equal((await send(good)).status, 202);
    assert.equal((await send(good)).status, 202);
    const third = await send(good);
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers.get('retry-after')) > 3000, 'about an hour');
    assert.equal(app.db.prepare('SELECT count(*) AS n FROM enquiry').get().n, 2);
  } finally {
    await app.close();
  }
});
