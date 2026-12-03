// POST /api/v1/enquiries, from the contact page (docs/architecture/05-api.md, ADR-0010). Open to anyone, so two guards
// against bots: `website` is a field people never see and bots fill in (they get the same 202, and nothing is kept),
// and a tighter limit than the rest of the API, counted on enquiries that pass their checks, so fixing a typo costs
// nothing.

import { rateLimiter } from '../../http/pipeline.js';
import { Problem } from '../../http/problem.js';
import { validate } from '../../http/validate.js';
import { receive } from './service.js';

// The same limits as the enquiry table's CHECKs (04-data-model.md) and the contact page's maxlength.
const FIELDS = {
  name: { required: true, max: 80, line: true },
  email: { required: true, max: 254, email: true },
  forWhom: { max: 20, oneOf: ['me', 'my-child', 'someone-else'] },
  level: { max: 80, line: true },
  timezone: { max: 64, line: true },
  message: { required: true, max: 4000 },
};

export function enquiryRoutes(config) {
  const overLimit = rateLimiter(config.rateLimit.enquiriesPerHour, 60 * 60_000);
  return [{
    method: 'POST',
    path: '/api/v1/enquiries',
    handler: async (context) => {
      const { body, req, log, requestId } = context;
      if (body?.website) {
        log.debug({ requestId, event: 'honeypot filled' });
        return { status: 202 };
      }
      const enquiry = validate(body, FIELDS);
      const wait = overLimit(req.socket.remoteAddress);
      if (wait) {
        throw new Problem(429, 'rate-limited', 'Too many enquiries from here', { headers: { 'Retry-After': String(wait) } });
      }
      await receive(context, enquiry);
      return { status: 202 };
    },
  }];
}
