/** Shop Retail: our products kept in shops on sale-or-return. Each month we count what is left; the rest is worked out. */
import { persisted, today, uid } from "./store";

export type RtProduct = { id: string; name: string; cat?: string; mrp: number; /** price in a given shop (shop id → ₹); absent = mrp */ px?: Record<string, number>; cost?: number; hsn?: string; gst?: number; photo?: string; off?: boolean; note?: string };
/** One design at one visit. `mrp` is the shop's price on that day, so past visits keep their numbers. */
export type RtRow = { p: string; was: number; left: number; dmg: number; back: number; add: number; mrp: number };
/** st: 0 shop to check · 1 shop said OK · 2 slip signed */
export type RtVisit = { id: string; d: string; st: 0 | 1 | 2; rows: RtRow[]; note?: string; signedBy?: string };
export type RtPay = { id: string; d: string; a: number; m: string };
export type RtReg = "Regular" | "Composition" | "Unregistered";
export type RtShop = {
  id: string; name: string; area: string; margin: number; owner?: string; phone?: string; email?: string; addr?: string; notes?: string; logo?: string;
  reg: RtReg; gst?: string; legal?: string; /** two-digit GST state code */ stc?: string; since: string;
  /** on the shelf now: product id → pieces */ shelf: Record<string, number>; visits: RtVisit[]; pays: RtPay[];
};

export const rtProductsSig = persisted<RtProduct[]>("retailProducts", []);
export const rtShopsSig = persisted<RtShop[]>("retailShops", []);
export const rtCatsSig = persisted<string[]>("retailCats", []);
/** Written only by the shop login (shop_log in the database): opened, count OK, problem. */
export type RtLog = { id: string; shop: string; ev: "opened" | "ok" | "problem"; visit?: string; note?: string; by: string; at: string };
export const rtLogSig = persisted<RtLog[]>("retailLog", []);

export const OUR_STATE = "24";
export const rtProduct = (id: string) => rtProductsSig.value.find((p) => p.id === id);
/** The price this shop sells the design at today. Applies to everything on its shelf, old pieces too. */
export const priceIn = (s: RtShop, id: string) => { const p = rtProduct(id); return p ? p.px?.[s.id] ?? p.mrp : 0; };
export const soldOf = (r: RtRow) => Math.max(0, r.was - r.left - r.dmg - r.back);
export const soldValue = (v: RtVisit) => v.rows.reduce((t, r) => t + soldOf(r) * r.mrp, 0);
export const addValue = (v: RtVisit) => v.rows.reduce((t, r) => t + r.add * r.mrp, 0);
export const shelfPieces = (s: RtShop) => Object.values(s.shelf).reduce((a, b) => a + b, 0);
export const shelfValue = (s: RtShop) => Object.entries(s.shelf).reduce((t, [p, q]) => t + q * priceIn(s, p), 0);
/** Our part of what the shop sold: the shop keeps its margin. */
export const ourShare = (s: RtShop, v: RtVisit) => soldValue(v) * (1 - s.margin / 100);
export const toCollect = (s: RtShop) => s.visits.reduce((t, v) => t + ourShare(s, v), 0) - s.pays.reduce((t, p) => t + p.a, 0);
export const totals = (s: RtShop) => s.visits.reduce((t, v) => { for (const r of v.rows) { t.sold += soldOf(r); t.dmg += r.dmg; t.back += r.back; } return t; }, { sold: 0, dmg: 0, back: 0 });

const GC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** GSTIN: 15 characters with a base-36 check digit at the end. */
export function gstinOk(g: string) {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  let t = 0; for (let i = 0; i < 14; i++) { const p = GC.indexOf(g[i]) * (i % 2 ? 2 : 1); t += Math.floor(p / 36) + (p % 36); }
  return GC[(36 - (t % 36)) % 36] === g[14];
}

export const putShop = (s: RtShop) => (rtShopsSig.value = rtShopsSig.value.some((x) => x.id === s.id) ? rtShopsSig.value.map((x) => (x.id === s.id ? s : x)) : [s, ...rtShopsSig.value]);
export const putProduct = (p: RtProduct) => (rtProductsSig.value = rtProductsSig.value.some((x) => x.id === p.id) ? rtProductsSig.value.map((x) => (x.id === p.id ? p : x)) : [p, ...rtProductsSig.value]);
export const newShop = (): RtShop => ({ id: uid(), name: "", area: "", margin: 30, reg: "Regular", stc: OUR_STATE, since: today(), shelf: {}, visits: [], pays: [] });

/** Save a visit: the shelf becomes left + added. A new shop just gets its first pieces (was = 0). */
export function saveVisit(s: RtShop, rows: Omit<RtRow, "mrp">[], d = today()): RtShop {
  const priced = rows.filter((r) => r.was || r.add).map((r) => ({ ...r, mrp: priceIn(s, r.p) }));
  const shelf: Record<string, number> = {};
  for (const r of priced) { const q = r.left + r.add; if (q > 0) shelf[r.p] = q; }
  const n = { ...s, shelf, visits: [{ id: uid(), d, st: 0 as const, rows: priced }, ...s.visits] };
  putShop(n); return n;
}

/* self-check */
{
  const s = { ...newShop(), id: "t", margin: 25 }, v: RtVisit = { id: "v", d: "", st: 0, rows: [{ p: "x", was: 10, left: 4, dmg: 1, back: 2, add: 5, mrp: 100 }] };
  console.assert(soldOf(v.rows[0]) === 3 && soldValue(v) === 300 && ourShare(s, v) === 225, "retail sums");
  console.assert(gstinOk("27AAPFU0939F1ZV") && !gstinOk("27AAPFU0939F1ZX"), "gstin check");
}
