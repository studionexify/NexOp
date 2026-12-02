// Minimal static server for dist/ (localhost counts as a secure context, so the service worker runs).
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { join, extname, resolve, dirname } from 'node:path'; import { fileURLToPath } from 'node:url';
const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
export function serve(port = 0, root = dist) {
  const s = createServer(async (q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    try { const b = await readFile(join(root, p)); r.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream', 'cache-control': p === '/sw.js' ? 'no-cache' : 'no-cache' }); r.end(b); }
    catch { r.writeHead(404); r.end('not found'); }
  });
  return new Promise((ok) => s.listen(port, () => ok(s)));
}
if (process.argv[1].endsWith('serve.mjs')) { const s = await serve(+process.env.PORT || 4173); console.log('http://localhost:' + s.address().port); }
