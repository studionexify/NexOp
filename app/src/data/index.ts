/** Data access. Phase 1 reads in-memory mock; phase 2 swaps in the API. */
import { effect } from "@preact/signals";
import { persisted as P } from "./store";
import type { Batch, BatchStage, ConKind, Consumption, Log, LogKind, Order, OrderType, Stage } from "../mock/types";
import { STAGE_LABEL, STAGE_ORDER } from "./flows";
import { expensesSig } from "./ledger";
import { movedNet, type WhMove } from "./warehouse";
export * from "./warehouse";

export * from "../mock/types";

export const ordersSig = P<Order[]>("orders", []);
/** The PO stage was retired — anything still parked there moves on to Production. */
effect(() => { const o = ordersSig.value; if (o.some((x) => x.stage === "po")) ordersSig.value = o.map((x) => (x.stage === "po" ? { ...x, stage: "production" as const } : x)); });
export const batchesSig = P<Batch[]>("batches", []);
export const logsSig = P<Log[]>("logs", []);
export const consSig = P<Consumption[]>("consumption", []);
/** Warehouse moves of finished pieces (see warehouse.ts). */
export const whMovesSig = P<WhMove[]>("warehouse", []);
spoolUseSrc.value = consSig;
import { spoolUseSrc, spoolsSig, packSig, itemsSig, printersSig, jobsSig, isSpoolItem, nextSpoolNo, filMasterSig } from "./inventory";
export * from "./inventory";

export const STAGES = STAGE_ORDER.map((key, i) => ({ key, label: STAGE_LABEL[key], n: i + 1 }));

export const TYPE_LABEL: Record<OrderType, string> = { inhouse: "In-house", client: "Client", bulk: "Bulk" };

export const orderTotal = (o: Order) => o.items.reduce((s, i) => s + i.qty * i.price, 0);
/** What the order really cost: everything consumed on it (filament, scrap, machine, power, labour, packing, parts, freight) at the Store prices,
 *  plus expenses booked against it. Until something is recorded, the planned cost typed on the lines (e.g. from Nexcal); never a guess. */
export const orderCostParts = (o: Order) => {
  const p = { material: 0, machine: 0, pack: 0, other: 0 };
  for (const c of consSig.value) if (c.orderNo === o.no) { if (c.kind === "filament" || c.kind === "scrap") p.material += c.cost; else if (c.kind === "machine" || c.kind === "power" || c.kind === "labour") p.machine += c.cost; else if (c.kind === "packing" || c.kind === "freight") p.pack += c.cost; else p.other += c.cost; }
  for (const e of expensesSig.value) if (e.orderNo === o.no) p.other += e.amount - e.tax;
  return p;
};
export const orderCost = (o: Order) => { const p = orderCostParts(o), rec = p.material + p.machine + p.pack + p.other; return rec > 0 ? rec : o.items.reduce((s, i) => s + i.qty * i.cost, 0); };
/** Margin %, or null while no cost is known. */
export const orderMargin = (o: Order) => { const t = orderTotal(o), c = orderCost(o); return t > 0 && c > 0 ? Math.round((1 - c / t) * 100) : null; };
export const orderUnits = (o: Order) => o.items.reduce((s, i) => s + i.qty, 0);

export const inr = (n: number) => (n < 0 ? "−" : "") + "₹" + Math.abs(Math.round(n)).toLocaleString("en-IN");
export const shortDate = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short" });

export function duplicateOrder(o: Order): Order {
  const max = nextOrderBase();
  const today = ymd(new Date());
  const copy: Order = {
    ...o, id: crypto.randomUUID(), no: `EM-${max + 1}`, stage: o.type === "inhouse" ? "production" : "quotation",
    created: today, due: today, items: o.items.map((i) => ({ ...i })), blocked: undefined, invoiced: false,
    approved: false, jobsDone: false, qcLogged: false, packed: false, tracking: undefined, po: undefined, paid: false,
  };
  ordersSig.value = [copy, ...ordersSig.value];
  log("Duplicated order", `${o.no} → ${copy.no}`);
  return copy;
}

export * from "./flows";
export * from "./rates";
export * from "./store";
export * from "./ledger";
export * from "./auth";
export * from "./image";
export * from "./media";
import { me } from "./auth";
import { setLogger, historySig } from "./ledger";
import { rate } from "./rates";

const now = nowStamp;
export function log(action: string, target: string, kind: LogKind = "order") {
  logsSig.value = [{ id: crypto.randomUUID(), at: now(), who: me.value?.name ?? "You", action, target, kind }, ...logsSig.value];
}
setLogger(log);
import { applyMove, asHuman, binSig, registerBin, setHumanName } from "./inventory";
setHumanName(() => me.value?.name ?? "");
import { setStockSink } from "./ledger";
/** Filament on a bill arrives as sealed 1 kg spools (material and colour read from the line); other stock tops up its item. */
setStockSink((m) => asHuman("bill", () => {
  if (m.cat !== "filament") return applyMove(m);
  const mat = /PETG|ABS|TPU|ASA|PLA/i.exec(m.item)?.[0].toUpperCase() ?? "PLA";
  const colour = m.item.split("/").pop()?.trim() || "—";
  const n = Math.max(1, Math.round(m.qty / 1000));
  spoolsSig.value = [...Array.from({ length: n }, (_, k) => ({ id: crypto.randomUUID(), material: mat, colour, brand: m.vendor, grams: 1000, size: 1000, spoolNo: nextSpoolNo(k + 1),
    tare: 250, gross: 1250, costKg: Math.round(m.unitCost * 1000), vendor: m.vendor, bought: m.date, status: "sealed" as const, active: true, notes: m.notes })), ...spoolsSig.value];
  applyMove({ ...m, item: `${mat} ${colour}` }, true);
}));
/** Highest EM-number in use (bulk orders carry other ids), at least 1000. */
/** Highest EM- number ever used, including orders sitting in the Bin, so a restored order never shares a number with a new one. */
const nextOrderBase = () => Math.max(1000, ...[...ordersSig.value, ...binSig.value.filter((b) => b.kind === "Order").map((b) => b.data as Order)].map((x) => Number(/^EM-(\d+)$/.exec(x?.no ?? "")?.[1] ?? 0)));
const putOrder = (o: Order) => (ordersSig.value = ordersSig.value.map((x) => (x.id === o.id ? o : x)));
const putBatch = (b: Batch) => (batchesSig.value = batchesSig.value.map((x) => (x.id === b.id ? b : x)));

export function patchOrder(o: Order, p: Partial<Order>): Order { const n = { ...o, ...p }; putOrder(n); return n; }

/** Move to any stage — no gates. */
export function moveTo(o: Order, to: Stage, reason = ""): Order {
  const n = { ...o, stage: to };
  putOrder(n); log(`${STAGE_LABEL[o.stage]} → ${STAGE_LABEL[to]}${reason ? ` (${reason})` : ""}`, o.no);
  historySig.value = [{ id: crypto.randomUUID(), orderNo: o.no, from: o.stage, to, by: me.value?.name ?? "You", at: now(), reason }, ...historySig.value];
  return n;
}

export function batchSet(b: Batch, p: Partial<Batch>, what: string) { putBatch({ ...b, ...p }); log(what, `${b.orderNo} · ${b.name}`); }
export const batchTo = (b: Batch, to: BatchStage) => batchSet(b, { stage: to }, `Batch → ${to}`);

/** ₹ per gram of filament: that spool's own price, else the material's price in Store → Prices, else the rate table. */
const perG = (item: string, spoolId?: string) => {
  const sp = spoolsSig.value.find((s) => (spoolId && s.id === spoolId) || isSpoolItem(item, s.spoolNo));
  if (sp?.costKg) return sp.costKg / 1000;
  const mat = /PETG|TPU|ABS|ASA|PLA/i.exec(item)?.[0] ?? sp?.material ?? "PLA", m = filMasterSig.value.materials.find((x) => x.name.toLowerCase() === mat.toLowerCase());
  return (m?.costKg || rate(/PETG/i.test(mat) ? "petg" : /TPU/i.test(mat) ? "tpu" : /ABS/i.test(mat) ? "abs" : "pla")) / 1000;
};
const RATE: Record<ConKind, (item: string, spoolId?: string) => number> = { filament: perG, scrap: perG, packing: () => 0, accessory: () => 0, part: () => 0, machine: () => rate("machine"), power: () => rate("power"), labour: () => rate("labour"), freight: () => 1 };
export const UNIT: Record<ConKind, string> = { filament: "g", packing: "pcs", accessory: "pcs", part: "pcs", machine: "h", power: "h", labour: "h", freight: "₹", scrap: "g" };

/** Record any consumption; decrements stock where it applies and writes a log row. */
export function consume(d: { kind: ConKind; item: string; qty: number; orderNo?: string; batch?: string; printer?: string; /** print-run usage: counted against this spool, sync-safe */ spoolId?: string }) {
  let cost = d.qty * RATE[d.kind](d.item, d.spoolId);
  if (d.kind === "filament" && !d.spoolId) asHuman("print-usage", () => spoolsSig.value = spoolsSig.value.map((s) => (isSpoolItem(d.item, s.spoolNo) ? { ...s, grams: Math.max(0, s.grams - d.qty) } : s)));
  if (d.kind === "packing") {
    const it = packSig.value.find((p) => p.name === d.item); if (it) cost = it.cost * d.qty;
    packSig.value = packSig.value.map((p) => (p.name === d.item ? { ...p, qty: Math.max(0, p.qty - d.qty) } : p));
  }
  if (d.kind === "accessory" || d.kind === "part") { const it = itemsSig.value.find((p) => p.name === d.item); if (it) { cost = it.cost * d.qty; itemsSig.value = itemsSig.value.map((p) => (p.name === d.item ? { ...p, qty: Math.max(0, p.qty - d.qty) } : p)); } }
  const e: Consumption = { id: crypto.randomUUID(), at: now(), who: me.value?.name ?? "You", unit: UNIT[d.kind], cost: Math.round(cost), ...d };
  consSig.value = [e, ...consSig.value];
  log(`Consumed ${d.qty} ${e.unit} ${d.item}`, d.orderNo ?? "Store", "consumption");
  return e;
}
export const orderConsumption = (no: string) => consSig.value.filter((c) => c.orderNo === no);

export function addBatch(o: Order, name: string, units: number) {
  batchesSig.value = [...batchesSig.value, { id: crypto.randomUUID(), orderNo: o.no, customer: o.customer, name, units, done: 0, stage: "production" }];
  log("Added batch", `${o.no} · ${units}× ${name}`);
}

export function createOrder(d: { type: OrderType; customer: string; item: string; qty: number; price: number; medium: string; due: string; delivery?: Order["delivery"]; supports?: boolean; material?: string; colour?: string; purpose?: string; size?: Order["size"]; b2b?: string; pay?: Order["pay"] }): Order {
  const max = nextOrderBase();
  const today = ymd(new Date());
  const o: Order = { id: crypto.randomUUID(), no: `EM-${max + 1}`, type: d.type, customer: d.type === "inhouse" ? "Studio Nexify" : d.customer || "New client",
    medium: d.type === "inhouse" ? "Internal" : d.medium, stage: d.type === "inhouse" ? "production" : "quotation", created: today, due: d.due || today,
    delivery: d.delivery, supports: d.supports, size: d.type === "inhouse" ? undefined : d.size ?? (d.type === "bulk" ? "bulk" : "small"), b2b: d.size === "b2b" ? d.b2b : undefined, pay: d.pay ?? "alpha",
    items: [{ name: d.item || "Item", material: d.material || "PLA", colour: d.colour || "Black", qty: d.qty || 1, purpose: d.type === "inhouse" ? d.purpose || "Jig / tool" : undefined, price: d.type === "inhouse" ? 0 : d.price, cost: 0 }] };
  ordersSig.value = [o, ...ordersSig.value]; log("Created order", `${o.no} · ${o.customer}`); return o;
}

export function batchAction(b: Batch, what: "invoice") {
  // A dispatch invoice starts as a draft: the owner checks it and issues it, which takes the number.
  if (what === "invoice") { const o = ordersSig.value.find((x) => x.no === b.orderNo); const price = o?.items.find((i) => i.name === b.name)?.price ?? o?.items[0]?.price ?? 0;
    import("./invoicing").then(({ newDraft, lookupParty, blankParty }) => newDraft({ billTo: lookupParty({ name: b.customer }) ?? { ...blankParty(), name: b.customer }, orderNo: b.orderNo, batch: b.name, lines: [{ desc: b.name, hsn: "491199", qty: b.done || b.units, rate: price }] })); log("Drafted dispatch invoice", `${b.orderNo} · ${b.name}`); }
}

import { purgeSample, ymd, nowStamp } from "./store";
purgeSample();
registerBin("Order", ordersSig);
export * from "./mode";
import { shown as _shown, shownMoney as _sm, shownExp as _se } from "./mode";
import { moneySig as _money, expensesSig as _exp, billsSig as _bills, quotesSig as _quotes } from "./ledger";
/** View-filtered reads (Alpha / Beta). Writes always go to the full signals. */
export const vOrders = () => ordersSig.value.filter((o) => _shown(o.pay));
export const vMoney = () => _money.value.filter(_sm);
export const vExpenses = () => _exp.value.filter(_se);
export const vBills = () => _bills.value.filter((b) => _shown(b.pay));
export const vQuotes = () => _quotes.value.filter((q) => _shown(q.pay ?? ordersSig.value.find((o) => o.no === q.orderNo)?.pay));

/** Bulk tracking per line: good units printed, units wasted to bad prints, units still to print.
 *  Uses the counts stored on the line; falls back to this order's batches named after the line. */
/** `own`: this line's own prints only, without warehouse moves in or out. Use it wherever counts are written back onto the line. */
export function lineProgress(o: Order, i: Order["items"][number], batches = batchesSig.value, own = false) {
  const all = batches.filter((b) => b.orderNo === o.no && b.name === i.name), mine = all.filter((b) => !b.running);
  // warehouse moves: pieces moved in count as printed for this line, pieces moved out no longer do
  const printed = Math.max(0, (i.printed ?? mine.reduce((s, b) => s + (b.done || 0), 0)) + (own ? 0 : movedNet(o.no, i.name, whMovesSig.value)));
  const failed = i.failed ?? mine.reduce((s, b) => s + (b.failed ?? (b.stage !== "production" ? Math.max(0, b.units - b.done) : 0)), 0);
  const printing = all.filter((b) => b.running).reduce((s, b) => s + b.units, 0);
  return { printed, failed, printing, pending: Math.max(0, i.qty - printed) };
}
/** Print runs: start a run of N units on a printer with a spool, then log good / failed when it comes off. */
export function startRun(o: Order, item: string, units: number, printer: string, spools: { id: string; label: string }[], part?: string) {
  // the spools go on the printer (status and place only, never a weight); grams come from their weigh when taken off
  const ids = spools.map((x) => x.id), at = new Date().toISOString();
  spoolsSig.value = spoolsSig.value.map((s) => (ids.includes(s.id) ? { ...s, status: "loaded", printer, loadedAt: s.status === "loaded" && s.loadedAt && s.printer === printer ? s.loadedAt : at } : s));
  batchesSig.value = [...batchesSig.value, { id: crypto.randomUUID(), orderNo: o.no, customer: o.customer, name: item, units, done: 0, printer, spool: spools.map((x) => x.label).join(" + ") || undefined, spoolIds: spools.map((x) => x.id), running: true, ...(part ? { part } : {}), at: new Date().toISOString(), by: me.value?.name, stage: "production" }];
  log("Started print", `${o.no} · ${units}× ${item}${part ? ` (${part})` : ""} on ${printer}`);
}
/** A run's spools as {id, label}: by id for new runs; older runs fall back to spool numbers in the label. */
export function runSpools(b: Batch): { id: string; label: string }[] {
  const labels = b.spool ? b.spool.split(" + ") : [];
  if (b.spoolIds?.length) return b.spoolIds.map((id, k) => ({ id, label: labels[k] ?? id }));
  return labels.map((l) => { const no = l.split(" · ")[0].trim(); return { id: spoolsSig.value.find((s) => s.spoolNo === no)?.id ?? no, label: l }; });
}
export const spoolLabel = (s: { spoolNo: string; material: string; colour: string }) => `${s.spoolNo} · ${s.material} ${s.colour}`.trim();
/** Grams per piece for a product, learnt from its most recent finished run that logged grams. */
export function gramsPerPiece(item: string, batches = batchesSig.value) {
  const r = [...batches].reverse().find((b) => b.name === item && !b.running && b.grams && b.done + (b.failed ?? 0) > 0);
  if (!r) return 0;
  const g = Object.values(r.grams!).reduce((a, x) => a + x, 0);
  return g / (r.done + (r.failed ?? 0));
}
/**
 * A line cut into parts: a piece counts once EVERY part of it is printed good, so the pieces done are the fewest good prints of any part,
 * and the pieces failed are the most failed prints of any part. Runs not tied to a part count as before.
 */
/** The parts of a cut piece this run printed (one, or several together on one plate). */
export const onParts = (b: { part?: string; partsOn?: string[] }) => b.partsOn ?? (b.part ? [b.part] : []);
export function partPieces(i: Order["items"][number], batches: Batch[], orderNo: string) {
  if (!i.parts?.length) return null;
  const per = i.parts.map((p) => { const rs = batches.filter((b) => b.orderNo === orderNo && b.name === i.name && onParts(b).includes(p.name) && !b.running); return { good: rs.reduce((a, b) => a + (b.done || 0), 0), bad: rs.reduce((a, b) => a + (b.failed ?? 0), 0) }; });
  return { printed: Math.min(...per.map((x) => x.good)), failed: Math.max(...per.map((x) => x.bad)) };
}
/** Move a part line's counts by what one run changed (before and after the run's state flipped). */
export function applyPartDelta(o: Order, name: string, before: ReturnType<typeof partPieces>, after: ReturnType<typeof partPieces>): Order {
  const i = o.items.find((x) => x.name === name); if (!i || !before || !after) return o;
  /* counts not yet stored on the line are summed from the runs, but only the runs that are not parts: those are handled by `after` */
  const plain = batchesSig.value.filter((b) => b.orderNo === o.no && b.name === name && !b.running && !b.part);
  const printed = (i.printed !== undefined ? i.printed - before.printed : plain.reduce((a, b) => a + (b.done || 0), 0)) + after.printed;
  const failed = (i.failed !== undefined ? i.failed - before.failed : plain.reduce((a, b) => a + (b.failed ?? 0), 0)) + after.failed;
  return patchOrder(o, { items: o.items.map((x) => (x === i ? { ...x, printed: Math.max(0, printed), failed: Math.max(0, failed) } : x)) });
}
const addToLine = (o: Order, name: string, good: number, bad: number): Order =>
  o.items.some((i) => i.name === name && (i.printed !== undefined || i.failed !== undefined))
    ? patchOrder(o, { items: o.items.map((i) => (i.name === name && (i.printed !== undefined || i.failed !== undefined) ? { ...i, printed: Math.max(0, (i.printed ?? 0) + good), failed: Math.max(0, (i.failed ?? 0) + bad) } : i)) })
    : o;
/** Hours since a run was started, to one decimal: the default for "how long did it print". */
export const runHours = (b: { at?: string }) => (b.at ? Math.max(0.1, Math.round(((Date.now() - Date.parse(b.at)) / 36e5) * 10) / 10) : 0);
/** The printer log for a finished run: lifetime hours on each printer, a job row (done / failed) so failure % and service dates are real, and machine + electricity cost on the order. */
export function logMachineTime(o: Order, run: { name: string; printer?: string; spoolIds?: string[] }, hours: number, good: number, bad: number, grams = 0) {
  const names = (run.printer ?? "").split(" + ").map((x) => x.trim()).filter(Boolean);
  const out = { cons: [] as string[], jobIds: [] as string[] };
  if (!(hours > 0) || !names.length) return out;
  const total = Math.max(1, good + bad);
  for (const name of names) {
    printersSig.value = printersSig.value.map((p) => (p.name === name ? { ...p, hours: Math.round((p.hours + hours) * 10) / 10 } : p));
    const mk = (status: "done" | "failed", h: number, g: number) => { const j = { id: crypto.randomUUID(), orderNo: o.no, item: run.name, printer: name, operator: me.value?.name ?? "You", status, hours: Math.round(h * 10) / 10, grams: Math.round(g) }; jobsSig.value = [j, ...jobsSig.value]; out.jobIds.push(j.id); };
    if (bad > 0 && good > 0) { mk("done", (hours * good) / total, (grams * good) / total / names.length); mk("failed", (hours * bad) / total, (grams * bad) / total / names.length); }
    else mk(good > 0 ? "done" : "failed", hours, grams / names.length);
    out.cons.push(consume({ kind: "machine", item: name, qty: hours, orderNo: o.no, batch: run.name, printer: name }).id, consume({ kind: "power", item: "Electricity", qty: hours, orderNo: o.no, batch: run.name, printer: name }).id);
  }
  return out;
}
export function finishRun(o: Order, id: string, good: number, bad: number, grams: Record<string, number> = {}, reason?: string, hours = 0): Order {
  const b = batchesSig.value.find((x) => x.id === id); if (!b) return o;
  const line = o.items.find((x) => x.name === b.name), was = b.part && line?.parts?.length ? partPieces(line, batchesSig.value, o.no) : null;
  // Filament used (good and failed pieces alike) comes off each spool and lands in the order's consumption.
  const cons: string[] = [];
  for (const [id, g] of Object.entries(grams)) { const sp = spoolsSig.value.find((x) => x.id === id); if (g > 0) cons.push(consume({ kind: "filament", item: sp ? spoolLabel(sp) : id, qty: g, orderNo: o.no, batch: b.name, printer: b.printer, spoolId: sp?.id }).id); }
  const lg = logMachineTime(o, b, hours, good, bad, Object.values(grams).reduce((a, x) => a + x, 0)); cons.push(...lg.cons);
  batchesSig.value = batchesSig.value.map((x) => (x.id === id ? { ...x, running: false, endAt: new Date().toISOString(), done: good, failed: bad, grams: Object.keys(grams).length ? grams : x.grams, weighLater: !Object.keys(grams).length && (x.spoolIds ?? []).some((s) => !(x.grams && s in x.grams)) || undefined, cons: [...(Object.keys(grams).length ? [] : x.cons ?? []), ...cons], hours: hours || undefined, jobIds: lg.jobIds.length ? lg.jobIds : undefined, reason: bad > 0 ? reason || undefined : undefined, by: me.value?.name ?? x.by } : x));
  log("Print done", `${o.no} · ${b.name}: ${good} good, ${bad} failed on ${b.printer}${bad && reason ? ` (${reason})` : ""}`);
  if (was && line) return applyPartDelta(o, b.name, was, partPieces(line, batchesSig.value, o.no));
  return addToLine(o, b.name, good, bad);
}
/** Undo a finished run: counts come back off the line, grams go back on the spools, and the run is on the plate again to re-log. */
export function undoRun(o: Order, id: string): Order {
  const b = batchesSig.value.find((x) => x.id === id); if (!b || b.running) return o;
  const line = o.items.find((x) => x.name === b.name), was = b.part && line?.parts?.length ? partPieces(line, batchesSig.value, o.no) : null;
  // New runs: removing their usage rows puts the grams back. Older runs deducted directly, so add those back by hand.
  // Weighed filament (rows tied to a spool) really left the spool: it stays on the run and the spool. Only other rows go back.
  const rows = consSig.value.filter((c) => b.cons?.includes(c.id) && !(c.kind === "filament" && c.spoolId)), kept = (b.cons ?? []).filter((c) => !rows.some((r) => r.id === c));
  for (const c of rows) if (!c.spoolId) asHuman("undo-print", () => spoolsSig.value = spoolsSig.value.map((s) => (isSpoolItem(c.item, s.spoolNo) || s.spoolNo === c.item ? { ...s, grams: s.grams + c.qty } : s)));
  if (rows.length) consSig.value = consSig.value.filter((c) => !rows.some((r) => r.id === c.id));
  if (b.jobIds?.length) jobsSig.value = jobsSig.value.filter((j) => !b.jobIds!.includes(j.id));
  if (b.hours && b.printer) for (const n of b.printer.split(" + ").map((x) => x.trim())) printersSig.value = printersSig.value.map((p) => (p.name === n ? { ...p, hours: Math.max(0, Math.round((p.hours - b.hours!) * 10) / 10) } : p));
  batchesSig.value = batchesSig.value.map((x) => (x.id === id ? { ...x, running: true, endAt: undefined, done: 0, failed: undefined, cons: kept.length ? kept : undefined, hours: undefined, jobIds: undefined, reason: undefined } : x));
  log("Undid print", `${o.no} · ${b.name}: ${b.done} good, ${b.failed ?? 0} failed`);
  if (was && line) return applyPartDelta(o, b.name, was, partPieces(line, batchesSig.value, o.no));
  return addToLine(o, b.name, -b.done, -(b.failed ?? 0));
}
/** Pace forecast for an order from its print runs: pieces per day since the first run, and the finish date at that pace. */
export function orderPace(o: Order, batches = batchesSig.value) {
  const runs = batches.filter((b) => b.orderNo === o.no && b.at && !b.running);
  if (!runs.length) return null;
  const first = Math.min(...runs.map((b) => Date.parse(b.at!)));
  const days = Math.max(1, (Date.now() - first) / 864e5);
  const made = runs.reduce((a, b) => a + b.done, 0), rate = made / days;
  const left = orderProgress(o, batches).pending;
  if (!left) return { rate, finish: null, late: 0 };
  if (rate <= 0) return { rate: 0, finish: null, late: Infinity };
  const finish = ymd(new Date(Date.now() + (left / rate) * 864e5));
  const late = Math.round((Date.parse(finish) - Date.parse(o.due)) / 864e5);
  return { rate, finish, late };
}
/** Machines a line was printed on, from print batches and production jobs. */
export function lineMachines(o: Order, i: Order["items"][number], batches = batchesSig.value, jobs = jobsSig.value) {
  const m = new Map<string, number>();
  for (const b of batches) if (b.orderNo === o.no && b.name === i.name && b.printer) m.set(b.printer, (m.get(b.printer) ?? 0) + (b.done || 0));
  for (const j of jobs) if (j.orderNo === o.no && j.item === i.name && j.printer && !m.has(j.printer)) m.set(j.printer, 0);
  return [...m].map(([name, units]) => ({ name, units }));
}
export function orderProgress(o: Order, batches = batchesSig.value) {
  return o.items.reduce((t, i) => { const p = lineProgress(o, i, batches); return { qty: t.qty + i.qty, printed: t.printed + p.printed, failed: t.failed + p.failed, pending: t.pending + p.pending }; }, { qty: 0, printed: 0, failed: 0, pending: 0 });
}

/* ---- Live machine state: what a machine is really doing, not just its stored status ------------------ */
const ranOnMachine = (printer: string | undefined, name: string) => !!printer && printer.split(" + ").map((x) => x.trim()).includes(name);
/** The job or plate run on a machine right now, if any. */
export function machineWork(p: { name: string }) {
  const job = jobsSig.value.find((j) => j.printer === p.name && j.status === "printing");
  const run = batchesSig.value.find((b) => b.running && ranOnMachine(b.printer, p.name));
  return { job, run };
}
/** idle / printing / down, derived: "down" is a person's call and wins; otherwise a printing job or a running plate means printing. */
export function machineLive(p: { name: string; status: "printing" | "idle" | "down" }): "printing" | "idle" | "down" {
  if (p.status === "down") return "down";
  if (p.status === "printing") return "printing";
  const { job, run } = machineWork(p);
  return job || run ? "printing" : "idle";
}
