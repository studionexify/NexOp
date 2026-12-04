import './shell.css';
import { library, backup, requestPersistence, usage } from './storage.js';
import { initOnline, verifyLicence } from './online.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LIBRARY = { id: 'library', name: 'Library & backup', desc: 'Your saved work, storage and backups.', status: 'live', heavy: false, builtin: true };

// API for apps (same-origin iframes call parent.NexOp)
const NexOp = (window.NexOp = { library, backup, verifyLicence, online: { enabled: false }, version: 1 });

/* Phone = Emerald alone, full screen, no tab bar (as when it was its own app). Tablets and computers keep the browser-style shell. */
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
// A phone opens Emerald as the page itself, not in a frame: a frame gets no safe-area insets or home-screen height (status-bar overlap, dead band, page scroll).
if (PHONE) location.replace('emerald.html' + location.hash);
if (PHONE) {
  document.documentElement.classList.add('phone');
  document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
}

let MODULES = [], byId = {}, prefixes = [];
const KEY = 'nexop.tabs.v1';
let state = { tabs: [], active: 0, seq: 0 };

/* ---------------- per-app module caches (each app has its own cache, updated independently) ---------------- */
const appCache = {}; // id -> 'none' | 'loading' | 'ready'
async function installedVersion(id) {
  const k = (await caches.keys()).filter((n) => n.startsWith('app-' + id + '-'));
  for (const n of k) if (await (await caches.open(n)).match('__complete')) return n.slice(('app-' + id + '-').length);
  return null;
}
const pendingReload = new Set(); // apps whose newer version is cached but whose open tab still runs the old one
const META = 'nexop-meta', metaUrl = (k) => new URL('__meta/' + k, location.href).href;
async function setMeta(k, v) { await (await caches.open(META)).put(metaUrl(k), new Response(v)); }
async function getMeta(k) { const r = await (await caches.open(META)).match(metaUrl(k)); return r ? r.text() : null; }
export async function ensureApp(id) {
  const m = byId[id]; if (!m || m.status !== 'live' || m.core || !('caches' in window)) return;
  try {
    const r = await fetch(`apps/${id}/app-manifest.json`, { cache: 'no-store' });
    if (!r.ok) throw 0;
    const man = await r.json(), have = await installedVersion(id);
    if (have === man.version) { await setMeta('current/' + id, man.version); appCache[id] = 'ready'; return paintChip(); }
    appCache[id] = 'loading'; paintChip();
    const name = `app-${id}-${man.version}`, c = await caches.open(name);
    // the header tells the service worker to go to the network, not to serve the version being replaced
    const urls = man.files.map((f) => `apps/${id}/${f}`);
    for (let i = 0; i < urls.length; i += 8) await Promise.all(urls.slice(i, i + 8).map(async (u) => {
      const res = await fetch(u, { headers: { 'x-nexop-install': '1' }, cache: 'reload' });
      // the host answers a missing file with the shell page (SPA fallback): never cache that as an app file
      if (!res.ok || (!/\.html?$/.test(u) && (res.headers.get('content-type') || '').includes('text/html'))) throw new Error(u + ' ' + res.status);
      // a redirected response (Cloudflare turns /x.html into /x) cannot be served to a page navigation: store a clean copy
      await c.put(u, res.redirected ? new Response(res.body, { status: 200, headers: res.headers }) : res);
    }));
    await c.put(new URL(`apps/${id}/app-manifest.json`, location.href).href, new Response(JSON.stringify(man))); // offline fallback for the version check
    await c.put('__complete', new Response('ok'));
    const old = await getMeta('current/' + id);
    await setMeta('current/' + id, man.version);
    if (old) await setMeta('prev/' + id, old);
    // keep the new and the previous version (an open tab may still load its old chunks); drop anything older
    const keep = new Set([name, old && `app-${id}-${old}`]);
    for (const n of await caches.keys()) if (n.startsWith('app-' + id + '-') && !keep.has(n)) await caches.delete(n);
    if (old) pendingReload.add(id);
    appCache[id] = 'ready';
  } catch {
    appCache[id] = (await installedVersion(id)) ? 'ready' : 'none'; // offline: keep what we have
  }
  paintChip(); if (current()?.mod === 'library') render(true);
}
async function checkAll() { await Promise.all(MODULES.filter((m) => m.status === 'live').map((m) => ensureApp(m.id))); }

/* ---------------- offline indicator ---------------- */
let swReady = false;
function paintChip() {
  const live = MODULES.filter((m) => m.status === 'live' && !m.builtin && !m.core);
  const ready = live.filter((m) => appCache[m.id] === 'ready').length;
  const busy = live.some((m) => appCache[m.id] === 'loading');
  const chip = $('chip'), t = $('chipText');
  const ok = swReady && ready === live.length;
  chip.className = 'chip ' + (ok ? 'ok' : 'off');
  t.textContent = ok ? 'Offline ready' : !swReady ? 'Not offline-ready yet' : busy ? `Preparing offline… ${ready}/${live.length}` : `Offline: ${ready}/${live.length} apps`;
  chip.title = (navigator.onLine ? 'Online' : 'Offline') + ' · shell ' + (swReady ? 'cached' : 'not cached') + ' · apps ' + ready + '/' + live.length;
}

/* ---------------- service worker + automatic updates ----------------
 * New versions download in the background. They are applied without any user action:
 *  - at launch (nothing to lose yet),
 *  - when the window has been hidden/minimised for 60 s,
 *  - or at once if the user clicks "Restart now".  */
let waitingSW = null, regRef = null, hiddenTimer = 0;
const hadController = !!navigator.serviceWorker?.controller;
function applyUpdates() {
  for (const id of pendingReload) document.querySelectorAll(`iframe[src^="apps/${id}/"]`).forEach((f) => { try { f.contentWindow.location.reload(); } catch {} });
  pendingReload.clear();
  if (waitingSW) waitingSW.postMessage('SKIP_WAITING'); // controllerchange then reloads the shell
  $('update').hidden = true;
}
/* Someone is mid-task (a window/form open or typing) in any open app: don't reload under them. */
function busy() {
  for (const f of document.querySelectorAll('iframe')) { try { const d = f.contentDocument; if (d?.querySelector('[aria-modal]') || /^(INPUT|TEXTAREA|SELECT)$/.test(d?.activeElement?.tagName ?? '')) return true; } catch {} }
  return false;
}
let idleTimer = 0;
/* A new version applies itself as soon as nobody is mid-task, so every device runs the same version within minutes. */
function applyWhenIdle() { clearInterval(idleTimer); if (!busy()) return applyUpdates(); idleTimer = setInterval(() => { if (!busy()) { clearInterval(idleTimer); applyUpdates(); } }, 10_000); }
function offer(w) {
  waitingSW = w;
  if (!window.__nexopBooted) return applyUpdates(); // still launching: apply silently
  $('update').hidden = false; $('updateBtn').onclick = applyUpdates;
  applyWhenIdle();
}
NexOp.checkUpdates = async () => { await regRef?.update().catch(() => {}); await checkAll(); if (pendingReload.size && !waitingSW) { $('update').hidden = false; applyWhenIdle(); } $('updateBtn').onclick = applyUpdates; };
NexOp.applyUpdates = applyUpdates;
async function initSW() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return paintChip();
  try {
    const reg = regRef = await navigator.serviceWorker.register('sw.js');
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloaded || !hadController) return; reloaded = true; location.reload(); });
    await navigator.serviceWorker.ready;
    swReady = !!(await caches.match('index.html'));
    let last = Date.now();
    const poll = () => { if (Date.now() - last > 60_000) { last = Date.now(); NexOp.checkUpdates(); } };
    setInterval(() => { last = 0; poll(); }, 2 * 60 * 1000);
    addEventListener('online', poll); document.addEventListener('visibilitychange', () => {
      clearTimeout(hiddenTimer);
      if (document.hidden) hiddenTimer = setTimeout(() => (waitingSW || pendingReload.size) && applyUpdates(), 60_000);
      else poll();
    });
  } catch { /* no SW: app still works online */ }
  paintChip();
}

/* ---------------- tabs ---------------- */
const current = () => state.tabs[state.active];
function load() {
  if (PHONE) { state = { tabs: [{ id: 1, mod: 'emerald' }], active: 0, seq: 1 }; return; }
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && Array.isArray(s.tabs) && s.tabs.length) { s.tabs = s.tabs.filter((t) => t.mod === null || byId[t.mod]); if (s.tabs.length) { state = s; return; } }
  } catch {}
  state = { tabs: [{ id: 1, mod: 'emerald' }], active: 0, seq: 1 };
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
const title = (t) => (t.mod ? byId[t.mod].name : 'New tab');
function newTab() { state.seq++; state.tabs.push({ id: state.seq, mod: null }); state.active = state.tabs.length - 1; commit(); }
function openModule(tabId, mod) {
  const t = state.tabs.find((x) => x.id === tabId); if (!t) return;
  t.mod = mod; document.getElementById('p' + tabId)?.remove(); commit();
}
function closeTab(i) {
  const t = state.tabs[i]; if (!t) return;
  if (state.tabs.length === 1 && t.mod === 'emerald') return;
  document.getElementById('p' + t.id)?.remove(); state.tabs.splice(i, 1);
  if (!state.tabs.length) { state.seq++; state.tabs.push({ id: state.seq, mod: 'emerald' }); state.active = 0; }
  else if (state.active >= i && state.active > 0) state.active--;
  commit();
}
const select = (i) => { if (state.tabs[i]) { state.active = i; commit(); } };
const commit = () => { save(); render(); };

const tagsFor = (m) => `<span class="tag ${m.status === 'live' ? 'live' : ''}">${m.status === 'live' ? 'Live' : 'Planned'}</span>` +
  (m.heavy ? '<span class="tag worker">Runs in workers</span>' : '') + (appCache[m.id] === 'ready' ? '<span class="tag live">Offline ✓</span>' : '');
const fmt = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.ceil(n / 1e3) + ' KB');

async function systemInfo() {
  let gpu = 'unknown', webgl = false;
  try { const c = document.createElement('canvas'), g = c.getContext('webgl2') || c.getContext('webgl'); if (g) { webgl = true; const x = g.getExtension('WEBGL_debug_renderer_info'); gpu = x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'hidden by browser'; } } catch {}
  const soft = /swiftshader|software|llvmpipe|basic render/i.test(gpu);
  return { cores: navigator.hardwareConcurrency || '?', memory: navigator.deviceMemory ? '≥ ' + navigator.deviceMemory + ' GB' : 'unknown', gpu, webgl, soft, webgpu: !!navigator.gpu, isolated: !!self.crossOriginIsolated };
}
async function paintLibrary(el) {
  const [recs, p, u] = await Promise.all([library.list(), navigator.storage?.persisted?.() ?? false, usage()]);
  el.innerHTML = `<div class="pane"><div><h2>Library & backup</h2><p class="sub">Everything you save is stored on this computer. Back it up regularly.</p></div>
    <div class="box"><h3>Storage</h3><p>${fmt(u.used)} used of ${fmt(u.quota)} · ${p ? 'Protected from automatic cleanup' : 'Not protected: the browser may clear it under disk pressure'}</p>
    <div class="row" style="margin-top:10px">${p ? '' : '<button class="btn" id="persist">Protect my data</button>'}<button class="btn primary" id="exp">Export backup</button><button class="btn" id="imp">Restore backup…</button><input type="file" id="file" accept=".zip,application/zip" hidden></div><p class="mono" id="msg" role="status" style="margin-top:8px"></p></div>
    <div class="box" id="sys"><h3>This computer</h3><p>Reading…</p></div>
    <div class="box"><h3>Saved work (${recs.length})</h3>${recs.length ? `<table class="lib"><tr><th>Name</th><th>App</th><th>Size</th><th>Saved</th></tr>${recs.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.app)}</td><td>${r.size ? fmt(r.size) : '—'}</td><td>${new Date(r.updated).toLocaleString()}</td></tr>`).join('')}</table>` : '<p>Nothing saved in the library yet. Apps save here through <span class="mono">NexOp.library</span>.</p>'}</div></div>`;
  systemInfo().then((i) => { el.querySelector('#sys').innerHTML = `<h3>This computer</h3><p>${i.cores} logical cores · memory ${i.memory} · graphics: ${esc(i.gpu)}${i.soft ? ' <b>(software rendering: turn on hardware acceleration in Chrome, and on Windows set Chrome to "High performance" under Settings → System → Display → Graphics)</b>' : ''} · WebGPU ${i.webgpu ? 'yes' : 'no'}</p>`; });
  const msg = (t) => { el.querySelector('#msg').textContent = t; };
  el.querySelector('#persist')?.addEventListener('click', async () => { const r = await requestPersistence(); msg(r.persisted ? 'Protected.' : 'The browser declined. Use backups.'); paintLibrary(el); });
  el.querySelector('#exp').addEventListener('click', async () => {
    const blob = await backup.export(prefixes), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `nexop-backup-${new Date().toISOString().slice(0, 10)}.zip`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000); msg('Backup saved to your downloads.');
  });
  const file = el.querySelector('#file');
  el.querySelector('#imp').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    if (!file.files[0] || !confirm('Restore this backup? Items with the same id are replaced; settings are overwritten.')) return;
    try { const r = await backup.restore(file.files[0]); msg(`Restored ${r.records} items and ${r.settings} settings. Reload apps to see them.`); paintLibrary(el); }
    catch (e) { msg('Could not restore: ' + e.message); }
  });
}

function buildPanel(t) {
  const el = document.createElement('section');
  el.className = 'panel'; el.id = 'p' + t.id; el.setAttribute('role', 'tabpanel');
  if (!t.mod) {
    const cards = [...MODULES, LIBRARY].map((m) => `<button class="card" data-mod="${m.id}"><span class="name">${esc(m.name)}</span><span class="desc">${esc(m.desc)}</span><span class="tags">${tagsFor(m)}</span></button>`).join('');
    el.innerHTML = `<div class="picker"><div><h1>Open a tool</h1><p class="hint">Pick a module for this tab. <kbd>Alt</kbd> + <kbd>T</kbd> new tab · <kbd>Alt</kbd> + <kbd>W</kbd> close · <kbd>Alt</kbd> + <kbd>1</kbd>–<kbd>9</kbd> jump</p></div><div class="cards">${cards}</div></div>`;
    el.querySelectorAll('.card').forEach((b) => b.addEventListener('click', () => openModule(t.id, b.dataset.mod)));
    return el;
  }
  if (t.mod === 'library') { paintLibrary(el); return el; }
  const m = byId[t.mod];
  if (m.status === 'live') { // lazy: the module's files are only requested when its tab is first built
    el.className = 'panel flush';
    const fr = document.createElement('iframe');
    fr.title = m.name; fr.className = 'emerald-frame'; fr.src = m.core ? m.entry : `apps/${m.id}/${m.entry}`;
    el.appendChild(fr); ensureApp(m.id); return el;
  }
  el.innerHTML = `<div class="pane"><div><h2>${esc(m.name)}</h2><p class="sub">${esc(m.desc)}</p></div><div class="tags">${tagsFor(m)}</div><div class="box"><h3>Not built yet</h3><p>${esc(m.name)} will plug in here as its own module, with its own offline cache.</p></div></div>`;
  return el;
}

function render(force) {
  const strip = $('strip'); strip.innerHTML = '';
  const only = state.tabs.length === 1 && state.tabs[0].mod === 'emerald';
  state.tabs.forEach((t, i) => {
    const d = document.createElement('div'), sel = i === state.active;
    d.className = 'tab'; d.setAttribute('role', 'tab'); d.setAttribute('aria-selected', sel);
    d.innerHTML = `<button class="t-main" aria-label="${esc(title(t))}"><span class="dot"></span><span class="t-name">${esc(title(t))}</span></button><button class="x" aria-label="Close ${esc(title(t))}"${only ? ' hidden' : ''}>×</button>`;
    d.querySelector('.t-main').onclick = () => select(i);
    d.querySelector('.x').onclick = (e) => { e.stopPropagation(); closeTab(i); };
    strip.appendChild(d);
  });
  const cur = current();
  $('switcherBtn').innerHTML = `<span>${esc(title(cur))}</span><span class="mono">${state.tabs.length} tab${state.tabs.length === 1 ? '' : 's'} ▾</span>`;
  const menu = $('menu'); menu.innerHTML = '';
  state.tabs.forEach((t, i) => {
    const b = document.createElement('button'); b.setAttribute('aria-current', i === state.active);
    b.innerHTML = `<span>${esc(title(t))}</span>${only ? '' : '<span class="mono" data-close="1">close</span>'}`;
    b.onclick = (e) => { closeMenu(); e.target.dataset.close ? closeTab(i) : select(i); };
    menu.appendChild(b);
  });
  const host = $('panels');
  state.tabs.forEach((t, i) => {
    let el = document.getElementById('p' + t.id);
    if (el && force && t.mod === 'library') { el.remove(); el = null; }
    if (!el) { el = buildPanel(t); host.appendChild(el); }
    el.hidden = i !== state.active;
  });
  const h = cur.mod ? '#' + cur.mod : '';
  if (!PHONE && location.hash !== h && (h || location.hash)) { try { history.replaceState(null, '', h || location.pathname + location.search); } catch {} }
  document.title = 'NexOp' + (cur.mod ? ' · ' + byId[cur.mod].name : '');
}
const closeMenu = () => { $('menu').hidden = true; $('switcherBtn').setAttribute('aria-expanded', 'false'); };

function fromHash() {
  if (PHONE) return;
  const id = location.hash.replace('#', ''); if (!byId[id]) return;
  const i = state.tabs.findIndex((t) => t.mod === id); if (i >= 0) { state.active = i; return; }
  const empty = state.tabs.find((t) => t.mod === null);
  if (empty) { empty.mod = id; state.active = state.tabs.indexOf(empty); } else { state.seq++; state.tabs.push({ id: state.seq, mod: id }); state.active = state.tabs.length - 1; }
}

async function start() {
  try { MODULES = await (await fetch('apps.json')).json(); } catch { MODULES = []; }
  MODULES.forEach((m) => (byId[m.id] = m)); byId.library = LIBRARY;
  prefixes = MODULES.flatMap((m) => m.storagePrefixes || []).concat(['nexop.']);
  $('plus').onclick = newTab;
  $('switcherBtn').onclick = function () { const m = $('menu'); m.hidden = !m.hidden; this.setAttribute('aria-expanded', !m.hidden); };
  document.addEventListener('click', (e) => { if (!$('switcher').contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === 'KeyT') { e.preventDefault(); newTab(); } else if (e.code === 'KeyW') { e.preventDefault(); closeTab(state.active); }
    else if (/^Digit[1-9]$/.test(e.code)) { e.preventDefault(); select(+e.code.slice(5) - 1); }
  });
  addEventListener('hashchange', () => { fromHash(); commit(); });
  addEventListener('online', paintChip); addEventListener('offline', paintChip);
  load(); fromHash(); commit(); paintChip(); setTimeout(() => (window.__nexopBooted = true), 3000);
  requestPersistence().catch(() => {});
  // Chrome's own install icon appears in the address bar too; this is the same thing inside the app
  let installEvt = null; const ib = $('install');
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; ib.hidden = false; });
  ib.onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; ib.hidden = true; };
  addEventListener('appinstalled', () => { ib.hidden = true; });
  initSW().then(() => {
    // after first paint, pre-fetch every live app for offline use (skipped on Data Saver)
    if (!navigator.connection?.saveData) MODULES.filter((m) => m.status === 'live').forEach((m) => ensureApp(m.id));
  });
  setTimeout(() => initOnline(NexOp).catch(() => {}), 0); // optional layer, never awaited
}
start();
