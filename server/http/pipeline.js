// Every API request takes the same path, in this order (docs/architecture/03-backend.md): a request id, the security
// headers, the rate limit, the route; for a changing request, the Origin check and a JSON body of at most 64 KB; for a
// route marked `auth`, the session cookie to an account (or 401); then the route's handler, and one log line.

import { randomBytes } from 'node:crypto';
import { Problem, problemBody } from './problem.js';

const BODY_LIMIT = 64 * 1024;
const CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
// The API's replies are data, never pages: nothing in them may load, run or be framed (07-security-and-privacy.md).
const HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};

export function createPipeline({ router, config, log, context, authenticate = () => null }) {
  const overLimit = rateLimiter(config.rateLimit.perMinute);
  return async (req, res) => {
    const started = performance.now();
    const requestId = randomBytes(4).toString('hex');
    let route = '-';
    res.setHeader('X-Request-Id', requestId);
    for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
    try {
      // ponytail: the socket's address. Behind Fly's proxy that is the proxy's, so every visitor would share one
      // allowance: phase G takes the client's address from the header the proxy sets instead.
      const wait = overLimit(req.socket.remoteAddress);
      if (wait) throw new Problem(429, 'rate-limited', 'Too many requests', { headers: { 'Retry-After': String(wait) } });

      const url = new URL(req.url, config.publicOrigin);
      const found = router(req.method, url.pathname);
      if (found.status === 404) throw new Problem(404, 'not-found', 'Nothing is here');
      if (found.status === 405) {
        throw new Problem(405, 'method-not-allowed', `This path takes ${found.allow}`, { headers: { Allow: found.allow } });
      }
      route = `${req.method} ${found.route.path}`;

      let body;
      if (CHANGING.has(req.method)) {
        // With SameSite cookies and JSON-only bodies, this is the guard against another site acting for a visitor.
        if (req.headers.origin !== config.publicOrigin) {
          throw new Problem(403, 'wrong-origin', 'A changing request must come from the site itself');
        }
        body = await readJson(req);
      }
      let account = null;
      if (found.route.auth) {
        account = authenticate(req, res);
        if (!account) throw new Problem(401, 'signed-out', 'Sign in first');
      }
      const reply = await found.route.handler({
        ...context, req, params: found.params, query: url.searchParams, body, account, requestId,
      });
      send(res, reply.status ?? 200, reply.body, reply.headers);
    } catch (err) {
      let problem = err;
      if (!(err instanceof Problem)) {
        log.error({ requestId, route, error: err.stack }); // the stack goes to the log, never to the browser
        problem = new Problem(500, 'server-error', 'Something went wrong on the server');
      }
      send(res, problem.status, problemBody(problem, config.publicOrigin, requestId), {
        'Content-Type': 'application/problem+json',
        ...problem.headers,
      });
    }
    log.info({ requestId, route, status: res.statusCode, ms: Math.round(performance.now() - started) });
  };
}

function send(res, status, body, headers = {}) {
  if (body === undefined) {
    res.writeHead(status, headers);
    return res.end();
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
}

// A changing request's body: JSON only, which a plain HTML form on another site can't send, and at most 64 KB.
function readJson(req) {
  const type = req.headers['content-type'];
  const tooLarge = () => new Problem(413, 'too-large', 'The body is over 64 KB');
  if (type && !/^application\/json\s*(;|$)/i.test(type)) {
    return Promise.reject(new Problem(415, 'not-json', 'Send the body as application/json'));
  }
  if (Number(req.headers['content-length']) > BODY_LIMIT) return Promise.reject(tooLarge());
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= BODY_LIMIT) return chunks.push(chunk);
      req.removeAllListeners('data');
      req.resume(); // let the rest arrive and drop it, so the reply can still be sent
      reject(tooLarge());
    });
    req.on('end', () => {
      if (size === 0) return resolve(undefined);
      if (!type) return reject(new Problem(415, 'not-json', 'Send the body as application/json'));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Problem(400, 'bad-json', 'The JSON could not be read'));
      }
    });
    req.on('error', reject);
  });
}

// At most `max` per key (an address) in each window, kept in memory (05-api.md, "Rate limits"): one process, so no
// shared store is needed. Each call counts one and returns 0, or the seconds to wait.
export function rateLimiter(max, windowMs = 60_000) {
  const windows = new Map();
  return (key) => {
    const now = Date.now();
    let window = windows.get(key);
    if (!window || window.resetAt <= now) {
      if (windows.size > 10_000) for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
      window = { count: 0, resetAt: now + windowMs };
      windows.set(key, window);
    }
    window.count += 1;
    return window.count > max ? Math.ceil((window.resetAt - now) / 1000) : 0;
  };
}
