// Sign-in, sign-out and /me (05-api.md). POST /auth/link answers 202 whether or not the address has an account, so
// nobody can find out who uses the site; it is limited to 5 an hour per address and 3 an hour per email.

import { clearedCookie, readCookie, SESSION, sessionCookie } from '../../http/cookies.js';
import { rateLimiter } from '../../http/pipeline.js';
import { Problem } from '../../http/problem.js';
import { validate } from '../../http/validate.js';
import { listLearners } from '../learners/service.js';
import { audit } from '../privacy/service.js';
import { findSignedIn, isToken, sendLink, SESSION_DAYS, signIn, signOut } from './service.js';

const HOUR = 60 * 60_000;
const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

export function authRoutes(config) {
  const perAddress = rateLimiter(config.rateLimit.linksPerHourPerAddress, HOUR);
  const perEmail = rateLimiter(config.rateLimit.linksPerHourPerEmail, HOUR);
  return [
    {
      method: 'POST',
      path: '/api/v1/auth/link',
      handler: async (context) => {
        const email = validate(context.body, { email: { required: true, max: 254, email: true } }).email.toLowerCase();
        const wait = perAddress(context.req.socket.remoteAddress) || perEmail(email);
        if (wait) throw new Problem(429, 'rate-limited', 'Too many sign-in links', { headers: { 'Retry-After': String(wait) } });
        await sendLink(context, email);
        return { status: 202 };
      },
    },
    {
      method: 'POST',
      path: '/api/v1/auth/verify',
      handler: (context) => {
        const token = context.body?.token;
        const signedIn = isToken(token) ? signIn(context, token) : null;
        if (!signedIn) throw new Problem(400, 'bad-link', 'This sign-in link is used, expired or unknown');
        audit(context.db, signedIn.account.id, 'signed-in');
        return {
          body: { account: signedIn.account },
          headers: { 'Set-Cookie': sessionCookie(signedIn.sessionToken, SESSION_SECONDS) },
        };
      },
    },
    {
      method: 'POST',
      path: '/api/v1/auth/logout',
      auth: true,
      handler: ({ db, req }) => {
        signOut(db, readCookie(req, SESSION));
        return { status: 204, headers: { 'Set-Cookie': clearedCookie } };
      },
    },
    {
      method: 'GET',
      path: '/api/v1/me',
      auth: true,
      handler: ({ db, account }) => ({ body: { account, learners: listLearners(db, account.id) } }),
    },
  ];
}

// For the pipeline: the account a request is signed in as, or null. A renewed session gets its cookie again.
export function authenticate({ db }) {
  return (req, res) => {
    const token = readCookie(req, SESSION);
    const found = isToken(token) ? findSignedIn(db, token) : null;
    if (found?.renewed) res.setHeader('Set-Cookie', sessionCookie(token, SESSION_SECONDS));
    return found?.account ?? null;
  };
}
