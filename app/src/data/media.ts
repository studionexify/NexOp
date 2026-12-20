/**
 * Photos and bill files: stored in Google Drive (via the drive-media Edge Function), never in the database.
 * Records keep only a reference "m:<id>". Until the upload succeeds the file waits on this device (offline-safe);
 * once viewed, each file is cached on the device so it is downloaded at most once.
 * Without cloud sync configured, files stay inline as data URLs (single-device mode).
 */
import { signal } from "@preact/signals";
import { useEffect, useState } from "preact/hooks";
import { localGet, persisted, uid } from "./store";

export type Media = { id: string; drive: string; mime: string };
/** id → Drive file id. Synced, a few dozen bytes per file. */
export const mediaSig = persisted<Media[]>("media", []);
type Pending = { name: string; mime: string; data: string };
const LS = "emerald:media:queue";
const queue = signal<Record<string, Pending>>(localGet("media:queue", {}));
/** True while a waiting photo could not be saved on the device: it is only in this tab's memory until it uploads. */
export const mediaUnsaved = signal(false);
/* Waiting photos live in IndexedDB: localStorage holds only ~5 MB per site, a handful of photos. */
const db = typeof indexedDB === "undefined" ? Promise.reject(new Error("no IndexedDB")) : new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open("emerald-media", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("queue"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
db.catch(() => {});
const idb = (mode: IDBTransactionMode, fn: (s: IDBObjectStore) => void) => db.then((d) => new Promise<void>((ok, no) => {
  const t = d.transaction("queue", mode); fn(t.objectStore("queue")); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error);
}));
/** Without IndexedDB, fall back to the old localStorage copy of the whole queue. */
const saveOld = () => { try { localStorage.setItem(LS, JSON.stringify(queue.value)); return true; } catch { return false; } };
const keep = (id: string, p: Pending) => idb("readwrite", (s) => s.put(p, id)).catch(() => { if (!saveOld()) mediaUnsaved.value = true; });
const drop = (id: string) => idb("readwrite", (s) => s.delete(id)).catch(() => { saveOld(); });
/** Loads waiting photos from IndexedDB and moves across any an older version left in localStorage; that copy is removed only once IndexedDB holds it. */
const ready: Promise<void> = (async () => {
  const old = queue.value, found: Record<string, Pending> = {};
  try {
    await idb("readwrite", (s) => {
      for (const [id, p] of Object.entries(old)) s.put(p, id);
      const c = s.openCursor(); c.onsuccess = () => { const r = c.result; if (r) { found[r.key as string] = r.value; r.continue(); } };
    });
    queue.value = { ...found, ...queue.value };
    if (Object.keys(old).length) localStorage.removeItem(LS);
  } catch { /* no IndexedDB: the photos stay in localStorage as before */ }
})();
const cloud = !!import.meta.env.VITE_SUPABASE_URL && import.meta.env.MODE !== "artifact";
export const isRef = (v?: string) => !!v && v.startsWith("m:");

/** Keep a file: returns what to store on the record (a reference in cloud mode, the data URL otherwise). */
export function storeMedia(dataUrl: string, name: string): string {
  if (!cloud) return dataUrl;
  const id = uid().replace(/[^A-Za-z0-9-]/g, "");
  const mime = dataUrl.slice(5, dataUrl.indexOf(";")) || "application/octet-stream";
  const p = { name, mime, data: dataUrl };
  queue.value = { ...queue.value, [id]: p };
  keep(id, p).then(uploadPending);
  return "m:" + id;
}

let uploading = false;
/** Sends waiting files to Drive. Called on store, on sign-in, and when the device comes back online. */
export async function uploadPending() {
  if (!cloud) return;
  await ready;
  if (uploading || !Object.keys(queue.value).length) return;
  const sync = await import("./sync");
  if (!sync.cloudUser.value) return;
  uploading = true;
  try {
    for (const [id, p] of Object.entries(queue.value)) {
      const res = await sync.mediaUpload({ id, name: p.name, mime: p.mime, data: p.data.slice(p.data.indexOf(",") + 1) });
      if (!res) break; // offline or failing: try again later, nothing is lost
      if (!mediaSig.value.some((m) => m.id === id)) mediaSig.value = [...mediaSig.value, { id, drive: res, mime: p.mime }];
      const { [id]: _done, ...rest } = queue.value; queue.value = rest; await drop(id);
    }
    if (!Object.keys(queue.value).length) mediaUnsaved.value = false;
  } finally { uploading = false; }
}
if (cloud) addEventListener("online", () => uploadPending());

const urls = new Map<string, string>();
async function resolve(v: string): Promise<string> {
  if (!isRef(v)) return v;
  const id = v.slice(2);
  await ready;
  const local = queue.value[id]; if (local) return local.data;
  if (urls.has(id)) return urls.get(id)!;
  const m = mediaSig.value.find((x) => x.id === id); if (!m) return "";
  const cache = "caches" in self ? await caches.open("emerald-media").catch(() => null) : null;
  const key = new Request(location.origin + "/__media/" + id);
  let res = await cache?.match(key);
  if (!res) {
    const blob = await (await import("./sync")).mediaDownload(m.drive); if (!blob) return "";
    res = new Response(blob, { headers: { "Content-Type": m.mime } });
    await cache?.put(key, res.clone()).catch(() => {});
  }
  const url = URL.createObjectURL(await res.blob()); urls.set(id, url); return url;
}
/** Display source for a stored file value (data URL or reference). "" while loading or unavailable. */
export function useMedia(v?: string): string {
  const [src, setSrc] = useState(v && !isRef(v) ? v : "");
  const known = isRef(v) && mediaSig.value.some((m) => m.id === v!.slice(2));
  useEffect(() => { let live = true; if (v) resolve(v).then((s) => live && setSrc(s)); else setSrc(""); return () => { live = false; }; }, [v, known]);
  return src;
}
export const mediaMime = (v?: string) => (!v ? "" : isRef(v) ? (queue.value[v.slice(2)]?.mime ?? mediaSig.value.find((m) => m.id === v.slice(2))?.mime ?? "") : v.slice(5, v.indexOf(";")));

/** Photos still waiting to upload, for the backup file. */
export const pendingPhotos = () => queue.value;
