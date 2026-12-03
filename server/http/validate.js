// Small schema checks for a request body (docs/architecture/03-backend.md): text only, trimmed, with lengths, allowed
// values, one-line fields and the shape of an email address. Every bad field is listed with a short code (missing,
// invalid, too-long, not-allowed), and the page shows its own words for each, so the server's wording never reaches
// a person (05-api.md, "Errors"). An optional field left empty is simply absent.

import { Problem } from './problem.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validate(body, schema) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new Problem(422, 'validation', 'Send a JSON object', { fields: { errors: [] } });
  }
  const value = {};
  const errors = [];
  const wrong = (field, problem) => errors.push({ field, problem });
  for (const [field, rule] of Object.entries(schema)) {
    const given = body[field] ?? '';
    if (typeof given !== 'string') {
      wrong(field, 'invalid');
      continue;
    }
    const text = given.trim();
    if (!text) {
      if (rule.required) wrong(field, 'missing');
      continue;
    }
    // JavaScript counts an emoji as two, SQLite as one, so a length that passes here always fits the table's CHECK.
    if (text.length > rule.max) wrong(field, 'too-long');
    else if (rule.oneOf && !rule.oneOf.includes(text)) wrong(field, 'not-allowed');
    else if ((rule.email || rule.line) && /[\r\n]/.test(text)) wrong(field, 'invalid');
    else if (rule.email && !EMAIL.test(text)) wrong(field, 'invalid');
    else value[field] = text;
  }
  if (errors.length) {
    throw new Problem(422, 'validation', 'Some fields need another look', {
      fields: { detail: `${errors.length} field(s) are not valid.`, errors },
    });
  }
  return value;
}
