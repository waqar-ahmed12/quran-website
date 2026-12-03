// /learners: an account's learner profiles (05-api.md). Signed in only; someone else's learner is 404.

import { Problem } from '../../http/problem.js';
import { validate } from '../../http/validate.js';
import { addLearner, changeLearner, listLearners, removeLearner } from './service.js';

// The same limits as the learner table's CHECKs (04-data-model.md).
const FIELDS = {
  displayName: { max: 40, line: true },
  script: { max: 10, oneOf: ['madani', 'indopak'] },
  names: { max: 10, oneOf: ['fatha', 'zabar'] },
};
const notFound = () => new Problem(404, 'not-found', 'Nothing is here');

export const learnerRoutes = () => [
  {
    method: 'GET',
    path: '/api/v1/learners',
    auth: true,
    handler: ({ db, account }) => ({ body: { learners: listLearners(db, account.id) } }),
  },
  {
    method: 'POST',
    path: '/api/v1/learners',
    auth: true,
    handler: ({ db, account, body }) => {
      const fields = validate(body, { ...FIELDS, displayName: { ...FIELDS.displayName, required: true } });
      return { status: 201, body: { learner: addLearner(db, account.id, fields) } };
    },
  },
  {
    method: 'PATCH',
    path: '/api/v1/learners/:id',
    auth: true,
    handler: ({ db, account, body, params }) => {
      const fields = validate(body, FIELDS);
      if (!Object.keys(fields).length) {
        throw new Problem(422, 'validation', 'Nothing to change', { fields: { errors: [] } });
      }
      const learner = changeLearner(db, account.id, params.id, fields);
      if (!learner) throw notFound();
      return { body: { learner } };
    },
  },
  {
    method: 'DELETE',
    path: '/api/v1/learners/:id',
    auth: true,
    handler: ({ db, account, params }) => {
      if (!removeLearner(db, account.id, params.id)) throw notFound();
      return { status: 204 };
    },
  },
];
