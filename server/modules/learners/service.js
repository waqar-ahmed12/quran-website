// Learner profiles under an account (ADR-0008): a display name (a nickname is fine) and the two choices the Qaida asks
// for. No age, birthday, photo or school, ever. A family may have up to 20.

import { transaction } from '../../db/database.js';
import { Problem } from '../../http/problem.js';
import { newId } from '../auth/service.js';
import * as repo from './repo.js';

export const MAX_LEARNERS = 20;

const toLearner = (row) => ({
  id: row.id,
  displayName: row.display_name,
  script: row.script,
  names: row.names,
  createdAt: row.created_at,
});

export const listLearners = (db, accountId) => repo.list(db, accountId).map(toLearner);

// The learner, if it is this account's; null otherwise (the caller answers 404).
export function findLearner(db, accountId, id) {
  const row = repo.get(db, accountId, id);
  return row ? toLearner(row) : null;
}

export function addLearner(db, accountId, fields) {
  return transaction(db, () => {
    if (repo.count(db, accountId) >= MAX_LEARNERS) {
      throw new Problem(409, 'too-many-learners', `An account holds at most ${MAX_LEARNERS} learners`);
    }
    const row = {
      id: newId('lrn'),
      account_id: accountId,
      display_name: fields.displayName,
      script: fields.script ?? 'madani',
      names: fields.names ?? 'fatha',
      created_at: Date.now(),
    };
    repo.insert(db, row);
    return toLearner(row);
  });
}

// null when the learner is not this account's: the route answers 404, never 403, so ids can't be probed.
export function changeLearner(db, accountId, id, fields) {
  if (!repo.update(db, accountId, id, fields)) return null;
  return toLearner(repo.get(db, accountId, id));
}

export const removeLearner = (db, accountId, id) => repo.remove(db, accountId, id) > 0;
