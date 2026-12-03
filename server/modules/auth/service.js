// Signing in by emailed link (ADR-0007): only adults sign in (ADR-0008), and there is no password anywhere.
// A link is 32 random bytes, works once, for 15 minutes. A session lasts 30 days and is renewed, at most once a day,
// while it is used. The first account to sign in with TEACHER_EMAIL becomes the teacher.

import { createHash, randomBytes } from 'node:crypto';
import { transaction } from '../../db/database.js';
import * as repo from './repo.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const LINK_MINUTES = 15;
export const SESSION_DAYS = 30;

const hash = (token) => createHash('sha256').update(token).digest();
const newToken = () => randomBytes(32).toString('base64url'); // 43 characters
export const newId = (prefix) => `${prefix}_${randomBytes(9).toString('base64url')}`;
export const isToken = (value) => typeof value === 'string' && /^[\w-]{43}$/.test(value);
export const toAccount = (row) => ({ id: row.id, email: row.email, role: row.role, createdAt: row.created_at });

// The token rides in the link's #fragment, which a browser never sends to any server, so it is in no one's log. The
// page then POSTs it (/auth/verify), so a mail scanner that opens links can neither spend it nor sign in with it.
export async function sendLink({ db, config, mailer }, email) {
  const token = newToken();
  repo.insertLoginToken(db, hash(token), email, Date.now() + LINK_MINUTES * MINUTE);
  await mailer.send({
    to: email,
    subject: 'Your sign-in link',
    text: [
      'Here is your link to sign in:',
      '',
      `${config.publicOrigin}/account/#token=${token}`,
      '',
      `It works once, for the next ${LINK_MINUTES} minutes. If you didn't ask for it, you can ignore this email:`,
      'nobody can sign in without the link.',
    ].join('\n'),
  });
}

// Spends a link. Returns the account (made on a first sign-in) and a new session's token, or null.
export function signIn({ db, config }, token) {
  const now = Date.now();
  return transaction(db, () => {
    const spent = repo.spendLoginToken(db, hash(token), now);
    if (!spent) return null;
    let row = repo.findAccountByEmail(db, spent.email);
    if (!row) {
      const teacher = spent.email === config.teacherEmail.toLowerCase() && !repo.hasTeacher(db);
      row = { id: newId('acc'), email: spent.email, role: teacher ? 'teacher' : 'member', created_at: now };
      repo.insertAccount(db, row);
    }
    const sessionToken = newToken();
    repo.insertSession(db, hash(sessionToken), row.id, now, now + SESSION_DAYS * DAY);
    return { account: toAccount(row), sessionToken };
  });
}

// The account behind a session token, and whether the session was just renewed (so the cookie is sent again).
export function findSignedIn(db, token) {
  const now = Date.now();
  const row = repo.findSession(db, hash(token), now);
  if (!row) return null;
  const renewed = row.expires_at - now < (SESSION_DAYS - 1) * DAY;
  if (renewed) repo.extendSession(db, hash(token), row.id, now, now + SESSION_DAYS * DAY);
  return { account: toAccount(row), renewed };
}

export const signOut = (db, token) => repo.deleteSession(db, hash(token));

// Every learner, session and progress row goes with it, by cascade (04-data-model.md).
export const deleteAccount = (db, accountId) => repo.deleteAccount(db, accountId);
