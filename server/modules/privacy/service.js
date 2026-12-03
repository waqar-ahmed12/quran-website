// "Download my data" and "Delete my account" (07-security-and-privacy.md), and the audit trail: who exported, deleted
// or shared what, with ids and actions only, never a name or a message. Kept 12 months (jobs.js).

import { transaction } from '../../db/database.js';
import { deleteAccount } from '../auth/service.js';
import * as repo from './repo.js';

export const audit = (db, accountId, action, subjectId = null) =>
  repo.insertAudit(db, accountId, action, subjectId, Date.now());

export function exportAccount(db, accountId) {
  audit(db, accountId, 'exported');
  return { exportedAt: new Date().toISOString(), ...repo.rowsAbout(db, accountId) };
}

// At once, every table, by cascade. The audit line that says so keeps only the account's id.
export function eraseAccount(db, accountId) {
  transaction(db, () => {
    deleteAccount(db, accountId);
    audit(db, accountId, 'account-deleted');
  });
}
