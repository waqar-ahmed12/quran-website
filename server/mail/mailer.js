// send({ to, replyTo, subject, text }) (docs/architecture/03-backend.md). The 'console' sender prints each mail on this
// PC's terminal and keeps the last few for the tests to read. An email provider over HTTPS comes in phase G, with the
// domain; config.js allows 'console' only with --dev, so an email address never lands in a host's log.

export function createMailer({ provider }, { quiet = false } = {}) {
  if (provider !== 'console') throw new Error(`There is no mail sender called "${provider}" yet (phase G adds one).`);
  const sent = [];
  return {
    sent,
    async send(mail) {
      sent.push(mail);
      if (sent.length > 20) sent.shift();
      if (quiet) return;
      process.stdout.write(`\n--- mail, printed here and not sent (MAIL_PROVIDER=console) ---\nTo: ${mail.to}\n`
        + `${mail.replyTo ? `Reply-To: ${mail.replyTo}\n` : ''}Subject: ${mail.subject}\n\n${mail.text}\n--- end of mail ---\n\n`);
    },
  };
}
