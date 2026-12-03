// Starts the real server on a free port with a new in-memory database (docs/architecture/09-testing.md: a real
// server, a real SQLite, no mocking library). Not a test file itself: the runner picks up *.test.js only.

import assert from 'node:assert/strict';
import http from 'node:http';
import { start } from '../main.js';

export const ORIGIN = 'http://site.test';

export async function startTest({ config = {}, extraRoutes = [] } = {}) {
  const app = await start({
    port: 0,
    host: '127.0.0.1',
    databasePath: ':memory:',
    publicOrigin: ORIGIN,
    logLevel: 'silent',
    teacherEmail: 'teacher@site.test',
    mail: { provider: 'console' },
    dev: false,
    ...config,
    rateLimit: {
      perMinute: 1000, enquiriesPerHour: 1000, linksPerHourPerAddress: 1000, linksPerHourPerEmail: 1000,
      eventBatchesPerMinute: 1000, ...config.rateLimit,
    },
  }, { extraRoutes });
  return { ...app, call: (path, init) => fetch(app.url + path, init) };
}

// A changing request, as the site's own pages send it.
export const sendJson = (app, path, body, { method = 'POST', cookie } = {}) => app.call(path, {
  method,
  headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

// Signs in the whole way, as a person would: asks for a link, takes it from the printed mail, spends it. Returns the
// cookie to send back ("__Host-session=…") and the account.
export async function signIn(app, email) {
  assert.equal((await sendJson(app, '/api/v1/auth/link', { email })).status, 202);
  const token = app.mailer.sent.at(-1).text.match(/#token=([\w-]+)/)[1];
  const res = await sendJson(app, '/api/v1/auth/verify', { token });
  assert.equal(res.status, 200);
  return { cookie: res.headers.get('set-cookie').split(';')[0], account: (await res.json()).account, token };
}

// A request exactly as written, for what fetch would tidy up first: the Host header, %-escapes, a chunked body.
export function raw(url, { method = 'GET', path = '/', headers = {}, chunks = [] } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(url), { method, path, headers }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (part) => { text += part; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on('error', reject);
    for (const chunk of chunks) req.write(chunk);
    req.end();
  });
}
