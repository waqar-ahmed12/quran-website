// The HTTP side of phase B: health, the pipeline every route goes through, shutting down, and --dev serving the pages.

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { ORIGIN, raw, startTest } from './helpers.js';

const sendJson = { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN } };

describe('the pipeline', () => {
  let app;
  before(async () => {
    app = await startTest({
      extraRoutes: [
        { method: 'POST', path: '/api/v1/echo', handler: ({ body }) => ({ body: { got: body } }) },
        { method: 'GET', path: '/api/v1/things/:id', handler: ({ params }) => ({ body: params }) },
        { method: 'GET', path: '/api/v1/boom', handler: () => { throw new Error('secret detail'); } },
      ],
    });
  });
  after(() => app.close());

  test('health says the server and the database are up', async () => {
    const res = await app.call('/api/v1/health');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.db, 'ok');
    assert.match(body.version, /^\d+\.\d+\.\d+$/);
  });

  test('every reply carries a request id and the security headers', async () => {
    const res = await app.call('/api/v1/health');
    assert.match(res.headers.get('x-request-id'), /^[0-9a-f]{8}$/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'");
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
  });

  test('a path nobody serves is 404 problem+json, with the same request id as the header', async () => {
    const res = await app.call('/api/v1/nothing-here');
    assert.equal(res.status, 404);
    assert.equal(res.headers.get('content-type'), 'application/problem+json');
    const body = await res.json();
    assert.equal(body.type, `${ORIGIN}/problems/not-found`);
    assert.equal(body.status, 404);
    assert.equal(body.requestId, res.headers.get('x-request-id'));
  });

  test('a path served under another method is 405, naming the methods it takes', async () => {
    const res = await app.call('/api/v1/health', { method: 'DELETE', headers: { Origin: ORIGIN } });
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'GET');
  });

  test(':params reach the handler decoded; a broken escape is 404', async () => {
    assert.deepEqual(await (await app.call('/api/v1/things/l%C3%A9')).json(), { id: 'lé' });
    assert.equal((await app.call('/api/v1/things/%E0%A4%A')).status, 404);
  });

  test('a changing request from another site, or with no Origin, is 403', async () => {
    const other = await app.call('/api/v1/echo', { ...sendJson, headers: { ...sendJson.headers, Origin: 'https://evil.test' } });
    assert.equal(other.status, 403);
    const none = await raw(app.url, { method: 'POST', path: '/api/v1/echo', headers: { 'Content-Type': 'application/json' }, chunks: ['{}'] });
    assert.equal(none.status, 403);
  });

  test('a body that is not JSON is 415, even one with no Content-Type', async () => {
    const form = await app.call('/api/v1/echo', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'text/plain' }, body: '{}' });
    assert.equal(form.status, 415);
    const untyped = await raw(app.url, { method: 'POST', path: '/api/v1/echo', headers: { Origin: ORIGIN }, chunks: ['{}'] });
    assert.equal(untyped.status, 415);
  });

  test('JSON that cannot be read is 400', async () => {
    const res = await app.call('/api/v1/echo', { ...sendJson, body: '{"name": ' });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).type, `${ORIGIN}/problems/bad-json`);
  });

  test('a body over 64 KB is 413, whether it says its length or not', async () => {
    const big = JSON.stringify({ text: 'x'.repeat(70 * 1024) });
    assert.equal((await app.call('/api/v1/echo', { ...sendJson, body: big })).status, 413);
    const chunked = await raw(app.url, {
      method: 'POST',
      path: '/api/v1/echo',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' },
      chunks: Array.from({ length: 10 }, () => 'x'.repeat(8 * 1024)),
    });
    assert.equal(chunked.status, 413);
  });

  test('a good JSON body reaches the handler', async () => {
    const res = await app.call('/api/v1/echo', { ...sendJson, body: JSON.stringify({ name: 'Amina' }) });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { got: { name: 'Amina' } });
  });

  test('an unexpected error is a plain 500 that tells the browser nothing', async () => {
    const res = await app.call('/api/v1/boom');
    assert.equal(res.status, 500);
    const text = await res.text();
    assert.doesNotMatch(text, /secret detail|at .*\.js/);
    assert.equal(JSON.parse(text).type, `${ORIGIN}/problems/server-error`);
  });
});

test('too many requests is 429, with Retry-After', async () => {
  const app = await startTest({ config: { rateLimit: { perMinute: 2 } } });
  try {
    assert.equal((await app.call('/api/v1/health')).status, 200);
    assert.equal((await app.call('/api/v1/health')).status, 200);
    const third = await app.call('/api/v1/health');
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers.get('retry-after')) > 0);
  } finally {
    await app.close();
  }
});

test('health is 503 when the database cannot be read', async () => {
  const app = await startTest();
  try {
    app.db.close();
    const res = await app.call('/api/v1/health');
    assert.equal(res.status, 503);
    assert.equal((await res.json()).db, 'down');
  } finally {
    await app.close();
  }
});

test('closing lets a request in flight finish, then takes no more', async () => {
  const slow = { method: 'GET', path: '/api/v1/slow', handler: async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { body: { finished: true } };
  } };
  const app = await startTest({ extraRoutes: [slow] });
  const inFlight = app.call('/api/v1/slow');
  await new Promise((resolve) => setTimeout(resolve, 50));
  const started = Date.now();
  const closed = app.close();
  assert.deepEqual(await (await inFlight).json(), { finished: true });
  await closed;
  assert.ok(Date.now() - started < 1000, 'it did not wait for the browser to let go of its connection');
  await assert.rejects(app.call('/api/v1/health'));
});

describe('--dev serves the pages beside the API, with the site\'s own headers', () => {
  let app;
  before(async () => {
    app = await startTest({ config: { dev: true } });
  });
  after(() => app.close());

  test('a page comes with site/_headers, the API with its own', async () => {
    const page = await app.call('/qaida/');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /^text\/html/);
    assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
    const api = await app.call('/api/v1/health');
    assert.equal(api.status, 200);
    assert.equal(api.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'");
  });

  test('a folder without its slash is sent to it; a missing file is 404', async () => {
    const folder = await raw(app.url, { path: '/qaida' });
    assert.equal(folder.status, 301);
    assert.equal(folder.headers.location, '/qaida/');
    assert.equal((await app.call('/no-such-page.html')).status, 404);
  });

  test('nothing outside site/ is served, and only requests addressed to this PC are answered', async () => {
    assert.equal((await raw(app.url, { path: '/%2E%2E%2Fpackage.json' })).status, 403);
    assert.equal((await raw(app.url, { path: '/qaida/', headers: { Host: 'evil.test' } })).status, 403);
  });
});
