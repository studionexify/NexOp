import { library, backup, requestPersistence, usage } from './storage.js';
import { initOnline } from './online.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LIBRARY = { id: 'library', name: 'Library & backup', desc: 'Your saved work, storage and backups.', status: 'live', heavy: false, builtin: true };

// API for apps (same-origin iframes call parent.NexOp)
const NexOp = (window.NexOp = { library, backup, online: { enabled: false }, version: 1 });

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
export async function ensureApp(id) {
  const m = byId[id]; if (!m || m.status !== 'live' || !('caches' in window)) return;
  try {
    const r = await fetch(`apps/${id}/app-manifest.json`, { cache: 'no-store' });
    if (!r.ok) throw 0;
    const man = await r.json(), have = await installedVersion(id);
    if (have === man.version) { appCache[id] = 'ready'; return paintChip(); }
    appCache[id] = 'loading'; paintChip();
    const name = `app-${id}-${man.version}`, c = await caches.open(name);
    await c.addAll(man.files.map((f) => `apps/${id}/${f}`));
    await c.put(new URL(`apps/${id}/app-manifest.json`, location.href).href, new Response(JSON.stringify(man))); // offline fallback for the version check
    await c.put('__complete', new Response('ok'));
    for (const n of await caches.keys()) if (n.startsWith('app-' + id + '-') && n !== name) await caches.delete(n);
    appCache[id] = 'ready';
  } catch {
    appCache[id] = (await installedVersion(id)) ? 'ready' : 'none'; // offline: keep what we have
  }
  paintChip(); if (current()?.mod === 'library') render(true);
}

/* ---------------- offline indicator ---------------- */
let swReady = false;
function paintChip() {
  const live = MODULES.filter((m) => m.status === 'live' && !m.builtin);
  const ready = live.filter((m) => appCache[m.id] === 'ready').length;
  const busy = live.some((m) => appCache[m.id] === 'loading');
  const chip = $('chip'), t = $('chipText');
  const ok = swReady && ready === live.length && live.length > 0;
  chip.className = 'chip ' + (ok ? 'ok' : 'off');
  t.textContent = ok ? 'Offline ready' : !swReady ? 'Not offline-ready yet' : busy ? `Preparing offline… ${ready}/${live.length}` : `Offline: ${ready}/${live.length} apps`;
  chip.title = (navigator.onLine ? 'Online' : 'Offline') + ' · shell ' + (swReady ? 'cached' : 'not cached') + ' · apps ' + ready + '/' + live.length;
}

/* ---------------- service worker + update prompt ---------------- */
async function initSW() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return paintChip();
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    const offer = (w) => { $('update').hidden = false; $('updateBtn').onclick = () => w.postMessage('SKIP_WAITING'); };
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloaded || !hadController) return; reloaded = true; location.reload(); });
    await navigator.serviceWorker.ready;
    swReady = !!(await caches.match('index.html'));
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    addEventListener('online', () => reg.update().catch(() => {}));
  } catch { /* no SW: app still works online */ }
  paintChip();
}
const hadController = !!navigator.serviceWorker?.controller;

/* ---------------- tabs ---------------- */
const current = () => state.tabs[state.active];
function load() {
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

async function paintLibrary(el) {
  const [recs, p, u] = await Promise.all([library.list(), navigator.storage?.persisted?.() ?? false, usage()]);
  el.innerHTML = `<div class="pane"><div><h2>Library & backup</h2><p class="sub">Everything you save is stored on this computer. Back it up regularly.</p></div>
    <div class="box"><h3>Storage</h3><p>${fmt(u.used)} used of ${fmt(u.quota)} · ${p ? 'Protected from automatic cleanup' : 'Not protected: the browser may clear it under disk pressure'}</p>
    <div class="row" style="margin-top:10px">${p ? '' : '<button class="btn" id="persist">Protect my data</button>'}<button class="btn primary" id="exp">Export backup</button><button class="btn" id="imp">Restore backup…</button><input type="file" id="file" accept=".zip,application/zip" hidden></div><p class="mono" id="msg" role="status" style="margin-top:8px"></p></div>
    <div class="box"><h3>Saved work (${recs.length})</h3>${recs.length ? `<table class="lib"><tr><th>Name</th><th>App</th><th>Size</th><th>Saved</th></tr>${recs.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.app)}</td><td>${r.size ? fmt(r.size) : '—'}</td><td>${new Date(r.updated).toLocaleString()}</td></tr>`).join('')}</table>` : '<p>Nothing saved in the library yet. Apps save here through <span class="mono">NexOp.library</span>.</p>'}</div></div>`;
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
    fr.title = m.name; fr.className = 'emerald-frame'; fr.src = `apps/${m.id}/${m.entry}`;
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
  if (location.hash !== h && (h || location.hash)) { try { history.replaceState(null, '', h || location.pathname + location.search); } catch {} }
  document.title = 'NexOp' + (cur.mod ? ' · ' + byId[cur.mod].name : '');
}
const closeMenu = () => { $('menu').hidden = true; $('switcherBtn').setAttribute('aria-expanded', 'false'); };

function fromHash() {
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
  load(); fromHash(); commit(); paintChip();
  requestPersistence().catch(() => {});
  initSW().then(() => {
    // after first paint, pre-fetch every live app for offline use (skipped on Data Saver)
    if (!navigator.connection?.saveData) MODULES.filter((m) => m.status === 'live').forEach((m) => ensureApp(m.id));
  });
  setTimeout(() => initOnline(NexOp).catch(() => {}), 0); // optional layer, never awaited
}
start();
