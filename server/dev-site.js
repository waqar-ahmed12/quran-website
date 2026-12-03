// With --dev the server also serves site/ at /, the way Netlify publishes it, with site/_headers applied (serve.js's
// own reading of that file), so the pages and /api/v1 share one origin on this PC exactly as they will online.
// Loaded only with --dev: the server online never needs serve.js or site/.

import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { siteHeaders, types } = createRequire(import.meta.url)('../serve.js');
const site = fileURLToPath(new URL('../site/', import.meta.url));
// Only requests addressed to this PC: see serve.js on "DNS rebinding".
const HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function devHandler(api) {
  return (req, res) => {
    if (!HOSTS.has((req.headers.host || '').replace(/:\d+$/, ''))) return plain(res, 403, 'Forbidden');
    if (req.url.startsWith('/api/')) return api(req, res);

    let pathname;
    let urlPath;
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
      urlPath = decodeURIComponent(pathname);
    } catch {
      return plain(res, 400, 'Bad request');
    }
    let file = path.join(site, urlPath);
    if (!file.startsWith(site)) return plain(res, 403, 'Forbidden');
    if (urlPath.endsWith('/')) file = path.join(file, 'index.html');

    fs.readFile(file, (err, data) => {
      if (err?.code === 'EISDIR') {
        res.writeHead(301, { Location: `${pathname}/` });
        return res.end();
      }
      if (err) return plain(res, 404, 'Not found');
      res.writeHead(200, {
        ...siteHeaders(urlPath),
        'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(data);
    });
  };
}

function plain(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}
