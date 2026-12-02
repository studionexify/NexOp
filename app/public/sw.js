/* NexOp service worker (version and file list are stamped at build time).
 * - shell files are precached on install; a new worker waits until the page asks it to take over (update prompt)
 * - app modules are cached by the page into their own caches (app-<id>-<version>); this worker only serves them
 * - an app's newest cache wins; older versions stay as fallback for tabs that are still running them
 * - app-manifest.json is network-first so updates are noticed, everything else is cache-first */
const SHELL = 'nexop-shell-' + /*VER*/'dev'/*END*/;
const FILES = /*FILES*/[]/*END*/; // stamped by scripts/nexop-build.mjs after `vite build`
const clean = (res) => (res.redirected ? new Response(res.body, { status: 200, statusText: 'OK', headers: res.headers }) : res);
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    // Cloudflare answers /x.html with a redirect to /x. A redirected response cannot be served to a page navigation
    // (Chrome shows "web page might be temporarily down"), so store a clean copy of every file instead.
    const c = await caches.open(SHELL);
    await Promise.all(FILES.map(async (f) => {
      const res = await fetch(f, { cache: 'reload' });
      if (!res.ok) throw new Error(f + ' ' + res.status);
      await c.put(f, clean(res));
    }));
    // upgrading from the old Emerald-only worker: take over at once (it also skipped waiting), later updates wait for the user or an idle moment
    if (await caches.has('emerald-v3')) self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => (k.startsWith('nexop-shell-') && k !== SHELL) || k.startsWith('emerald-v')).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname === '/nexder-dl') return; // file downloads stream straight from the Worker, never from a cache
  if (r.headers.get('x-nexop-install')) return; // module download: straight to the network
  if (u.pathname.endsWith('/app-manifest.json') || u.pathname.endsWith('/online.config.json')) {
    e.respondWith(fetch(r).catch(() => caches.match(r, { ignoreSearch: true }).then((h) => h || new Response('', { status: 404 }))));
    return;
  }
  e.respondWith((async () => {
    // an app's files come from its newest complete cache first, then from older ones (an open tab may still need its old chunks)
    const app = u.pathname.match(/\/apps\/([^/]+)\//);
    if (app) {
      const meta = await (await caches.open('nexop-meta')).match(new URL('__meta/current/' + app[1], self.registration.scope));
      if (meta) { const hit = await (await caches.open('app-' + app[1] + '-' + (await meta.text()))).match(r, { ignoreSearch: true }); if (hit) return hit; }
    }
    const hit = await caches.match(r, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(r); }
    catch (err) { if (r.mode === 'navigate' && !u.pathname.includes('/apps/')) return (await caches.match('index.html')) || Response.error(); throw err; }
  })());
});
