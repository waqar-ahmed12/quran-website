// GET /me/export and DELETE /me (05-api.md): the account page's "Download my data" and "Delete my account".

import { clearedCookie } from '../../http/cookies.js';
import { eraseAccount, exportAccount } from './service.js';

export const privacyRoutes = () => [
  {
    method: 'GET',
    path: '/api/v1/me/export',
    auth: true,
    handler: ({ db, account }) => ({
      body: exportAccount(db, account.id),
      headers: { 'Content-Disposition': 'attachment; filename="my-data.json"' },
    }),
  },
  {
    method: 'DELETE',
    path: '/api/v1/me',
    auth: true,
    handler: ({ db, account }) => {
      eraseAccount(db, account.id);
      return { status: 204, headers: { 'Set-Cookie': clearedCookie } };
    },
  },
];
