// An enquiry is saved first, then the teacher is told by email. If the email fails (the provider down, say), the
// enquiry is not lost: it waits in the database for the teacher's inbox (phase F), and the failure is logged.

import { randomBytes } from 'node:crypto';
import { insertEnquiry } from './repo.js';

const FOR = { me: 'themselves', 'my-child': 'their child', 'someone-else': 'someone else' };

export async function receive({ db, config, mailer, log }, enquiry) {
  const id = `enq_${randomBytes(9).toString('base64url')}`;
  insertEnquiry(db, { id, ...enquiry, createdAt: Date.now() });
  try {
    await mailer.send(alert(config.teacherEmail, enquiry));
  } catch (err) {
    log.error({ event: 'enquiry alert not sent', enquiryId: id, error: err.message });
  }
  return id;
}

function alert(teacherEmail, e) {
  return {
    to: teacherEmail,
    replyTo: e.email,
    subject: `Enquiry from ${e.name}`,
    text: [
      `${e.name} wrote through the contact page.`,
      '',
      `Lessons for: ${FOR[e.forWhom] ?? 'not said'}`,
      `Starting from: ${e.level ?? 'not said'}`,
      `Time zone: ${e.timezone ?? 'not said'}`,
      '',
      e.message,
      '',
      `Reply to this email to answer ${e.name} (${e.email}).`,
    ].join('\n'),
  };
}
