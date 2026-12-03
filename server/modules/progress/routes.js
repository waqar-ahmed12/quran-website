// POST /learners/{id}/events and GET /learners/{id}/progress (05-api.md, 06-sync.md). Signed in, own learners only
// (404 otherwise). A batch is at most 200 events (413), every one is checked, and a bad one is named by its place in
// the batch, so the device can drop just that one and send the rest. 120 batches a minute per account.

import { rateLimiter } from '../../http/pipeline.js';
import { Problem } from '../../http/problem.js';
import { findLearner } from '../learners/service.js';
import { progressOf, record } from './service.js';

const MAX_EVENTS = 200;
const KINDS = new Set(['answer', 'seen', 'done', 'undone', 'reset', 'baseline']);
const WITH_ITEM = new Set(['answer', 'seen', 'baseline']);
const isCount = (n) => Number.isInteger(n) && n >= 0 && n <= 9999;

// What is wrong with one event, or null. The limits are the progress_event table's CHECKs (04-data-model.md).
function wrongWith(e) {
  if (e === null || typeof e !== 'object' || Array.isArray(e)) return 'event';
  if (typeof e.id !== 'string' || !/^[\w-]{8,64}$/.test(e.id)) return 'id';
  if (!Number.isInteger(e.lesson) || e.lesson < 1 || e.lesson > 29) return 'lesson';
  if (!KINDS.has(e.kind)) return 'kind';
  if (!Number.isInteger(e.at) || e.at < 0) return 'at';
  const item = typeof e.item === 'string' && e.item.length >= 1 && e.item.length <= 24;
  if (WITH_ITEM.has(e.kind) ? !item : e.item != null) return 'item';
  if ((e.kind === 'answer') !== (typeof e.correct === 'boolean')) return 'correct';
  const base = e.data && isCount(e.data.right) && isCount(e.data.wrong) && isCount(e.data.streak);
  if (e.kind === 'baseline' ? !base : e.data != null) return 'data';
  return null;
}

const notFound = () => new Problem(404, 'not-found', 'Nothing is here');

export function progressRoutes(config) {
  const perAccount = rateLimiter(config.rateLimit.eventBatchesPerMinute, 60_000);
  return [
    {
      method: 'POST',
      path: '/api/v1/learners/:id/events',
      auth: true,
      handler: ({ db, account, params, body }) => {
        const wait = perAccount(account.id);
        if (wait) throw new Problem(429, 'rate-limited', 'Too many batches', { headers: { 'Retry-After': String(wait) } });
        if (!findLearner(db, account.id, params.id)) throw notFound();
        const events = body?.events;
        if (!Array.isArray(events)) {
          throw new Problem(422, 'validation', 'Send { events: [...] }', { fields: { errors: [{ field: 'events', problem: 'missing' }] } });
        }
        if (events.length > MAX_EVENTS) throw new Problem(413, 'too-many-events', `At most ${MAX_EVENTS} events in one batch`);
        const errors = events.flatMap((e, i) => {
          const what = wrongWith(e);
          return what ? [{ field: `events[${i}].${what}`, problem: 'invalid' }] : [];
        });
        if (errors.length) {
          throw new Problem(422, 'validation', 'Some events need another look', {
            fields: { detail: `${errors.length} event(s) are not valid; nothing was kept.`, errors },
          });
        }
        return { body: record(db, account, params.id, events) };
      },
    },
    {
      method: 'GET',
      path: '/api/v1/learners/:id/progress',
      auth: true,
      handler: ({ db, account, params }) => {
        if (!findLearner(db, account.id, params.id)) throw notFound();
        return { body: progressOf(db, params.id) };
      },
    },
  ];
}
