// User work lives here: IndexedDB for records, OPFS for large blobs. Never needs the network.
const DB = 'nexop', STORE = 'library', BIG = 1 << 20; // blobs over 1 MB go to OPFS when available

let dbp;
function db() {
  return (dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction(STORE, mode), res = fn(t.objectStore(STORE));
    t.oncomplete = () => ok(res && 'result' in res ? res.result : undefined);
    t.onerror = t.onabort = () => no(t.error);
  });
}

async function opfsDir() {
  if (!navigator.storage?.getDirectory) return null;
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle('library', { create: true });
}

export const library = {
  /** rec: { id?, app, name, data: Blob | JSON-able } -> stored record id */
  async put(rec) {
    const id = rec.id || crypto.randomUUID();
    const out = { id, app: rec.app, name: rec.name, updated: Date.now() };
    if (rec.data instanceof Blob) {
      out.type = rec.data.type; out.size = rec.data.size;
      const dir = rec.data.size > BIG ? await opfsDir() : null;
      if (dir) {
        const fh = await dir.getFileHandle(id, { create: true }), w = await fh.createWritable();
        await w.write(rec.data); await w.close(); out.opfs = true;
      } else out.blob = rec.data;
    } else out.json = rec.data;
    await tx('readwrite', (s) => s.put(out));
    return id;
  },
  async list(app) {
    const all = await tx('readonly', (s) => s.getAll());
    return all.filter((r) => !app || r.app === app).map(({ blob, ...meta }) => meta).sort((a, b) => b.updated - a.updated);
  },
  /** returns { ...meta, data } where data is a Blob or the stored JSON */
  async get(id) {
    const r = await tx('readonly', (s) => s.get(id));
    if (!r) return null;
    if (r.opfs) { const dir = await opfsDir(); r.data = await (await dir.getFileHandle(id)).getFile(); }
    else r.data = r.blob ?? r.json;
    delete r.blob; delete r.json;
    return r;
  },
  async remove(id) {
    await tx('readwrite', (s) => s.delete(id));
    try { const dir = await opfsDir(); await dir?.removeEntry(id); } catch {}
  },
};

export async function requestPersistence() {
  if (!navigator.storage?.persist) return { supported: false, persisted: false };
  const persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  return { supported: true, persisted };
}
export async function usage() {
  const e = (await navigator.storage?.estimate?.()) || {};
  return { used: e.usage || 0, quota: e.quota || 0 };
}

// ---------- backup: one store-only zip (no compression keeps it simple and fast) ----------
const T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (u) => { let c = ~0; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
const enc = new TextEncoder(), dec = new TextDecoder();

function zip(files) { // files: [{name, data: Uint8Array}]
  const parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + f.data.length;
  }
  const csize = central.reduce((n, p) => n + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
async function unzip(blob) {
  const u = new Uint8Array(await blob.arrayBuffer()), v = new DataView(u.buffer);
  let e = u.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Not a NexOp backup');
  const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const out = {};
  for (let i = 0; i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Corrupt backup');
    const size = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
    const name = dec.decode(u.subarray(p + 46, p + 46 + nl)), crc = v.getUint32(p + 16, true);
    const data = u.subarray(lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true) + size);
    if (crc32(data) !== crc) throw new Error('Backup failed its checksum: ' + name);
    out[name] = data; p += 46 + nl + el + cl;
  }
  return out;
}


/** Modeller keeps its saved designs in its own IndexedDB store (same origin as the shell): dumped to / loaded from a backup as JSON. */
const MDB = 'motionex-modeller', MSTORE = 'kv';
const mopen = () => new Promise((ok, no) => { const r = indexedDB.open(MDB, 1); r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(MSTORE)) r.result.createObjectStore(MSTORE); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function modellerDump() {
  try {
    if (indexedDB.databases && !(await indexedDB.databases()).some((d) => d.name === MDB)) return null; // never opened Modeller: nothing to save (and opening would create an empty store)
    const d = await mopen(), s = d.transaction(MSTORE, 'readonly').objectStore(MSTORE);
    const keys = await new Promise((ok, no) => { const r = s.getAllKeys(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const vals = await new Promise((ok, no) => { const r = s.getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    d.close(); return keys.length ? keys.map((k, i) => [k, vals[i]]) : null;
  } catch { return null; }
}
async function modellerLoad(rows) {
  const d = await mopen();
  await new Promise((ok, no) => { const t = d.transaction(MSTORE, 'readwrite'), s = t.objectStore(MSTORE); for (const [k, v] of rows) s.put(v, k); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
  d.close();
}

/** prefixes: localStorage key prefixes the apps use (from apps.json) */
export const backup = {
  async export(prefixes = []) {
    const recs = await tx('readonly', (s) => s.getAll()), files = [], meta = [];
    for (const r of recs) {
      const full = await library.get(r.id), { data, ...m } = full;
      if (data instanceof Blob) files.push({ name: 'blobs/' + r.id, data: new Uint8Array(await data.arrayBuffer()) });
      else m.json = data;
      meta.push(m);
    }
    const ls = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (prefixes.some((p) => k.startsWith(p))) ls[k] = localStorage.getItem(k); }
    const md = await modellerDump(); if (md) files.push({ name: 'modeller-library.json', data: enc.encode(JSON.stringify(md)) });
    files.unshift({ name: 'manifest.json', data: enc.encode(JSON.stringify({ format: 'nexop-backup', version: 1, created: new Date().toISOString() })) },
      { name: 'library.json', data: enc.encode(JSON.stringify(meta)) }, { name: 'localstorage.json', data: enc.encode(JSON.stringify(ls)) });
    return zip(files);
  },
  async restore(blob) {
    const f = await unzip(blob);
    if (!f['manifest.json'] || JSON.parse(dec.decode(f['manifest.json'])).format !== 'nexop-backup') throw new Error('Not a NexOp backup');
    const meta = JSON.parse(dec.decode(f['library.json']));
    for (const m of meta) {
      const b = f['blobs/' + m.id];
      await library.put({ id: m.id, app: m.app, name: m.name, data: b ? new Blob([b], { type: m.type || '' }) : m.json });
    }
    const ls = JSON.parse(dec.decode(f['localstorage.json']));
    for (const k in ls) localStorage.setItem(k, ls[k]);
    if (f['modeller-library.json']) await modellerLoad(JSON.parse(dec.decode(f['modeller-library.json'])));
    return { records: meta.length, settings: Object.keys(ls).length };
  },
};
