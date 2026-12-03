// Every error the API sends is application/problem+json (RFC 9457) and carries the request's id, so "it said error
// 7f3a…" can be found in the log (docs/architecture/05-api.md, "Errors"). The titles are for developers: the words a
// person reads come from the page, so each can still get its text field in the options panel.

export class Problem extends Error {
  constructor(status, slug, title, { fields = {}, headers = {} } = {}) {
    super(title);
    Object.assign(this, { status, slug, title, fields, headers });
  }
}

export const problemBody = (problem, origin, requestId) => ({
  type: `${origin}/problems/${problem.slug}`,
  title: problem.title,
  status: problem.status,
  ...problem.fields,
  requestId,
});
