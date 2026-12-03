// The session cookie (ADR-0007, 05-api.md "Conventions"). The __Host- prefix means Secure, Path=/ and no Domain, so no
// other site or subdomain can set or read it; HttpOnly keeps it from scripts; SameSite=Lax keeps it off other sites'
// requests. Browsers treat http://localhost as secure, so the same cookie works with --dev.

export const SESSION = '__Host-session';

export function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

export const sessionCookie = (token, maxAgeSeconds) =>
  `${SESSION}=${token}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;

export const clearedCookie = sessionCookie('', 0);
