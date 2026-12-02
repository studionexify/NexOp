/* NexOp service worker (version and file list are stamped at build time).
 * - shell files are precached on install; a new worker waits until the page asks it to take over (update prompt)
 * - app modules are cached by the page into their own caches (app-<id>-<version>); this worker only serves them
 * - app-manifest.json is network-first so updates are noticed, everything else is cache-first */
const SHELL = 'nexop-shell-__SHELL_VERSION__';
const FILES = __SHELL_FILES__;
self.addEventListener('install', (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('nexop-shell-') && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.endsWith('/app-manifest.json') || u.pathname.endsWith('/online.config.json')) {
    e.respondWith(fetch(r).catch(() => caches.match(r, { ignoreSearch: true }).then((h) => h || new Response('', { status: 504 }))));
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(r, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(r); }
    catch (err) { if (r.mode === 'navigate' && !u.pathname.includes('/apps/')) return (await caches.match('index.html')) || Response.error(); throw err; }
  })());
});
