/* Shop Retail: shops that hold our products on sale-or-return. One screen: pick the shop, its products are lines;
   type what is on the shelf, broken, taken back and new. Sold and money are worked out. Built for phone and tablet. */
import { Fragment, type ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { bizSig } from "../data/biz";
import { can, inr, shortDate, shrinkImage, today, uid } from "../data";
import {
  gstinOk, newShop, rtLogSig, ourShare, OUR_STATE, priceIn, putProduct, putShop, rtProduct, rtShopsSig, saveVisit, shelfPieces, shelfValue, shopProducts, soldOf, soldValue, addValue, toCollect, totals, editInShop,
  type RtReg, type RtRow, type RtShop, type RtVisit,
} from "../data/retail";
import { ask, askText, Button, Empty, Field, inputCls, KV, Page, Section, Sheet } from "../ui";
import { Lightbox } from "../ui/media";
import { saveBlob } from "./quotation/pdf-lazy";

const ST = ["Shop to check", "Shop said OK", "Slip signed"];
const byName = (a: string, b: string) => (rtProduct(a)?.name ?? "").localeCompare(rtProduct(b)?.name ?? "");
const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
/** Unsaved stock lines on screen: going back to the shop list asks first. */
const dirty = { lib: false, visit: false };

/** Photo tap → full screen. `zoom={false}` inside a row that is itself a button. */
function Thumb({ src, name, size = 40, zoom = true }: { src?: string; name: string; size?: number; zoom?: boolean }) {
  const [big, setBig] = useState(false);
  const img = <img src={src} alt="" width={size} height={size} class="rounded-lg object-cover shrink-0" style={{ width: `${size}px`, height: `${size}px` }} />;
  return src ? (zoom ? <><button type="button" aria-label={`View ${name}`} class="shrink-0 cursor-zoom-in !min-h-0 p-0" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setBig(true); }}>{img}</button>
    {big && <Lightbox v={src} alt={name} onClose={() => setBig(false)} />}</> : img)
    : <span aria-hidden="true" class="rounded-lg bg-c1 grid place-items-center text-c3 font-semibold shrink-0" style={{ width: `${size}px`, height: `${size}px` }}>{(name || "?").slice(0, 1).toUpperCase()}</span>;
}

export default function Retail() {
  const [id, setId] = useState(""), [q, setQ] = useState("");
  const [edit, setEdit] = useState<RtShop | null>(null);
  const write = can("retail", "full");
  const s = rtShopsSig.value.find((x) => x.id === id);
  const back = async () => { if (!(dirty.lib || dirty.visit) || (await ask("Leave without saving what you typed?", { ok: "Leave" }))) { dirty.lib = dirty.visit = false; setId(""); } };
  const shops = rtShopsSig.value.filter((x) => (x.name + " " + x.area).toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  const sheet = edit && <ProfileSheet s={edit} close={(saved) => { setEdit(null); if (saved) { dirty.lib = dirty.visit = false; setId(saved.id); } }} />;
  if (s) return <Page title={s.name} sub={[s.area, `shop keeps ${s.margin}%`, s.phone].filter(Boolean).join(" · ")}
    actions={write && <Button variant="outline" onClick={() => setEdit(s)}>Edit shop</Button>}>
    <button type="button" onClick={back} class="self-start -ml-2 -my-1 flex items-center gap-1 h-10 pl-2 pr-4 rounded-full text-[15px] font-medium cursor-pointer hover:bg-c1 active:bg-c1"><span aria-hidden="true" class="text-[22px] leading-none">←</span>All shops</button>
    <ShopView key={s.id} s={s} write={write} />{sheet}</Page>;
  return (
    <Page title="Shop Retail" sub="Tap a shop to update its stock." actions={write && <Button onClick={() => setEdit(newShop())}>+ Add shop</Button>}>
      {rtShopsSig.value.length > 6 && <input type="search" class={inputCls + " !h-12 !text-[15px]"} placeholder="Search shops" value={q} onInput={(e) => setQ(e.currentTarget.value)} />}
      {!rtShopsSig.value.length ? <Empty title="No shops yet" action={write && <Button onClick={() => setEdit(newShop())}>+ Add shop</Button>} />
        : <div class="listbox flex flex-col">{shops.map((x) => { const due = toCollect(x); return (
          <button key={x.id} type="button" onClick={() => setId(x.id)} class="flex items-center gap-3 px-3 py-2 min-h-[68px] text-left cursor-pointer active:bg-c1 hover:bg-c1">
            <Thumb src={x.logo} name={x.name} size={48} zoom={false} />
            <span class="flex-1 min-w-0"><b class="block truncate text-[16px] font-semibold">{x.name}</b>
              <span class="t-meta num block">{[x.area, `${shelfPieces(x)} pcs`, inr(shelfValue(x))].filter(Boolean).join(" · ")}</span></span>
            {due > 0.5 && <span class="text-right shrink-0"><span class="t-meta block">To collect</span><b class="num">{inr(due)}</b></span>}
            <span aria-hidden="true" class="text-c3 text-[20px]">›</span>
          </button>); })}</div>}
      {sheet}
    </Page>
  );
}

function ShopView({ s, write }: { s: RtShop; write: boolean }) {
  const [tab, setTab] = useState<"stock" | "visits" | "money" | "log">("stock");
  const [fix, setFix] = useState<RtVisit | null>(null), [pay, setPay] = useState(false);
  const [visit, setVisit] = useState(false), [msg, setMsg] = useState("");
  const closeVisit = async () => { if (!dirty.visit || (await ask("Close without saving this visit?", { ok: "Close" }))) { dirty.visit = false; setVisit(false); setFix(null); } };
  const [report, setReport] = useState<{ v: RtVisit; saved?: boolean } | null>(null);
  const saved = (n: RtShop) => { const v = (fix && n.visits.find((x) => x.id === fix.id)) || n.visits[0]; setVisit(false); setFix(null); setTab("visits"); setReport(v ? { v, saved: true } : null); };
  const t = totals(s), due = toCollect(s);
  return <>
    <div class="listbox grid grid-cols-4 !gap-0 [&>*+*]:!border-t-0 [&>*+*]:border-l [&>*+*]:border-line">
      <Tile label="On shelf" value={String(shelfPieces(s))} sub={inr(shelfValue(s))} />
      <Tile label="Sold" value={String(t.sold)} />
      <Tile label="Broken / back" value={`${t.dmg} / ${t.back}`} />
      <Tile label="To collect" value={inr(Math.max(0, due))} />
    </div>
    {write && (tab === "stock" || tab === "visits") && <Button class="!h-12 w-full md:w-auto md:self-start md:!px-8 !text-[16px]" onClick={() => setVisit(true)}>+ Make a visit</Button>}
    <Segmented value={tab} on={setTab} items={[["stock", "Library"], ["visits", "Visits"], ["money", "Money"], ["log", "Activity"]]} />
    {tab === "stock" && (write ? <StockLines s={s} /> : <ReadStock s={s} />)}
    {tab === "visits" && (s.visits.length ? s.visits.map((v, i) => <VisitCard key={v.id} s={s} v={v} write={write} latest={i === 0} onEdit={() => setFix(v)} onReport={() => setReport({ v })} />) : <Empty title="No visits yet" />)}
    {tab === "money" && <Money s={s} write={write} onPay={() => setPay(true)} />}
    {tab === "log" && <ShopLog s={s} />}
    {(visit || fix) && <Sheet full onClose={closeVisit} title={fix ? `Correct visit · ${shortDate(fix.d)}` : `Visit · ${s.name}`}>
      <StockLines s={s} edit={fix ?? undefined} flow done={saved} /></Sheet>}
    {report && <ReportView s={s} v={report.v} saved={report.saved} close={() => setReport(null)} />}
    {msg && <Snackbar text={msg} close={() => setMsg("")} />}
    {pay && <PaySheet s={s} close={() => setPay(false)} />}
  </>;
}

/** The visit report on screen first (page pictures, tap to zoom); then save the A4 PDF or share it. */
function ReportView({ s, v, saved, close }: { s: RtShop; v: RtVisit; saved?: boolean; close: () => void }) {
  const [r, setR] = useState<Awaited<ReturnType<typeof visitReport>> | null>(null), [note, setNote] = useState(""), [big, setBig] = useState("");
  useEffect(() => { visitReport(s, v).then(setR, (e: Error) => setNote(`Could not make the report: ${e.message}`)); }, [v.id]);
  const canShare = typeof navigator !== "undefined" && "canShare" in navigator && (() => { try { return navigator.canShare({ files: [new File([""], "x.pdf", { type: "application/pdf" })] }); } catch { return false; } })();
  const download = () => { saveBlob(r!.blob, r!.name); setNote("PDF saved to your downloads."); };
  const share = async () => {
    try { await navigator.share({ files: [new File([r!.blob], r!.name, { type: "application/pdf" })], title: r!.name, text: `Visit report · ${s.name} · ${shortDate(v.d)}` }); }
    catch (e) { if ((e as Error).name !== "AbortError") { saveBlob(r!.blob, r!.name); setNote("Sharing is not allowed here, so the PDF was saved to your downloads. Send it from there."); } }
  };
  return <Sheet full onClose={close} title={saved ? "Visit saved" : `Visit report · ${shortDate(v.d)}`}
    footer={<div class="flex gap-2 w-full">
      <Button class="flex-1 !h-12 !text-[16px]" disabled={!r} onClick={download}>Download PDF</Button>
      {canShare && <Button variant="outline" class="flex-1 !h-12 !text-[16px]" disabled={!r} onClick={share}>Share PDF</Button>}
    </div>}>
    <div class="flex flex-col gap-3">
      {saved && <p class="text-[15px]">Sold <b class="num">{v.rows.reduce((t, x) => t + soldOf(x), 0)}</b> pcs · <b class="num">{inr(soldValue(v))}</b>. Check the report, then download it or share it with the shop so you both keep the same record.</p>}
      {!r && !note && <p class="t-meta py-8 text-center">Making the report…</p>}
      {r?.pages.map((src, i) => <button key={i} type="button" onClick={() => setBig(src)} class="!min-h-0 p-0 cursor-zoom-in block w-full">
        <img src={src} alt={`Visit report, page ${i + 1}`} class="w-full h-auto rounded-lg border border-line shadow-sm bg-white" /></button>)}
      {r && <p class="t-meta text-center">A4 · {r.pages.length} page{r.pages.length > 1 ? "s" : ""} · tap a page to zoom</p>}
      {note && <p role="status" class="text-[14px] font-medium">{note}</p>}
    </div>
    {big && <Lightbox v={big} alt="Visit report" onClose={() => setBig("")} />}
  </Sheet>;
}

/** Material 3 segmented buttons: every view visible, one tap, 48px high. */
function Segmented<T extends string>({ value, on, items }: { value: T; on: (v: T) => void; items: [T, string][] }) {
  return <div role="tablist" class="grid rounded-full border border-line overflow-hidden" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
    {items.map(([k, l], i) => <button key={k} type="button" role="tab" aria-selected={k === value} onClick={() => on(k)}
      class={`h-10 px-1 text-[14px] font-medium truncate cursor-pointer ${i ? "border-l border-line" : ""} ${k === value ? "bg-acc text-on-acc font-semibold" : "text-c4 active:bg-c1"}`}>{k === value ? "✓ " : ""}{l}</button>)}
  </div>;
}

/** Material 3 snackbar: short confirmation above the bottom bar, gone after 4 s. */
function Snackbar({ text, close }: { text: string; close: () => void }) {
  useEffect(() => { const t = setTimeout(close, 4000); return () => clearTimeout(t); }, [text]);
  return <div role="status" class="fixed z-50 left-3 right-3 md:left-auto md:right-6 md:w-96 bottom-[calc(9rem+env(safe-area-inset-bottom))] md:bottom-6 flex items-center gap-3 px-4 py-3 rounded-xl bg-c4 text-c0 shadow-lg text-[14px]">
    <span class="flex-1">{text}</span><button type="button" class="font-semibold underline cursor-pointer" onClick={close}>OK</button></div>;
}

const Tile = ({ label, value, sub }: { label: string; value: string; sub?: string }) =>
  <div class="px-2 py-1.5 min-w-0"><span class="t-meta block leading-tight">{label}</span><b class="num text-[15px] block leading-tight break-all">{value}</b>{sub && <span class="t-meta num block leading-tight">{sub}</span>}</div>;

/** View-only staff: what is on the shelf. */
function ReadStock({ s }: { s: RtShop }) {
  const ids = Object.keys(s.shelf).sort(byName);
  return ids.length ? <div class="listbox flex flex-col">{ids.map((id) => { const p = rtProduct(id); return (
    <div key={id} class="flex items-center gap-3 p-3 border-t border-line first:border-0"><Thumb src={p?.photo} name={p?.name ?? "?"} size={48} />
      <span class="flex-1 min-w-0"><b class="block truncate">{p?.name ?? "Removed design"}</b><span class="t-meta">{inr(priceIn(s, id))} each</span></span>
      <b class="num text-[17px]">{s.shelf[id]}</b></div>); })}</div> : <Empty title="Nothing on the shelf yet" />;
}

/** One product line. `was` = on the shelf after the last visit; `left` = good pieces staying; sold = was − left − broken − taken back. */
/** `typed`: the shelf count was typed; until then it follows was − broken − taken back (they are removed before counting). */
type Line = Omit<RtRow, "mrp"> & { mrp: number; name: string; photo?: string; /** library: pieces to give */ plan?: number; fresh?: boolean; typed?: boolean };
const lineOf = (s: RtShop, r: Omit<RtRow, "mrp"> & { mrp?: number }): Line => { const p = rtProduct(r.p); return { ...r, mrp: r.mrp ?? priceIn(s, r.p), name: p?.name ?? "", photo: p?.photo, plan: p?.qty }; };
const counted = (l: Line) => l.left !== l.was || l.dmg > 0 || l.back > 0 || l.add > 0;
const lineErr = (l: Line) => l.left + l.dmg + l.back > l.was ? `Only ${l.was} were on the shelf` : !l.name.trim() ? "Type the product name" : !(l.mrp > 0) ? "Type the MRP" : "";

/** The single stock screen: every product of this shop as a line; new products are added as lines too.
    With `edit`, corrects that visit (the shop has to check it again). */
function StockLines({ s, edit, done, flow }: { s: RtShop; edit?: RtVisit; done?: (n: RtShop) => void; /** Step by step, in the order a visit is done. */ flow?: boolean }) {
  const init = (x: RtShop): Line[] => edit ? edit.rows.map((r) => ({ ...lineOf(x, r), typed: true })).sort((a, b) => a.name.localeCompare(b.name))
    : shopProducts(x).filter((p) => !p.off || (flow && x.shelf[p.id])).map((p) => lineOf(x, { p: p.id, was: x.shelf[p.id] ?? 0, left: x.shelf[p.id] ?? 0, dmg: 0, back: 0, add: 0 }))
      .sort((a, b) => (b.was ? 1 : 0) - (a.was ? 1 : 0) || a.name.localeCompare(b.name));
  const [lines, setLines] = useState<Line[]>(() => init(s));
  const [q, setQ] = useState(""), [tried, setTried] = useState(false), [msg, setMsg] = useState("");
  const set = (p: string, x: Partial<Line>) => { setMsg(""); setLines((ls) => ls.map((l) => { if (l.p !== p) return l; const n = { ...l, ...x }; if ("left" in x) n.typed = true; else if (!n.typed && ("dmg" in x || "back" in x)) n.left = Math.max(0, n.was - n.dmg - n.back); return n; })); };
  const prodChanged = (l: Line) => { const p = rtProduct(l.p); return !p || p.name !== l.name.trim() || p.photo !== l.photo || priceIn(s, l.p) !== l.mrp || (p.qty ?? 0) !== (l.plan ?? 0); };
  // a new line left blank is ignored
  const live = lines.filter((l) => !(l.fresh && !l.name.trim() && !l.photo && !counted(l)));
  const changed = live.filter((l) => counted(l) || prodChanged(l));
  const bad = changed.filter((l) => lineErr(l));
  if (flow) dirty.visit = changed.length > 0; else if (!edit) dirty.lib = changed.length > 0;
  const sum = (f: (l: Line) => number) => live.reduce((t, l) => t + f(l), 0);
  const sold = sum((l) => soldOf(l)), soldRs = sum((l) => soldOf(l) * l.mrp), broken = sum((l) => l.dmg), back = sum((l) => l.back), added = sum((l) => l.add);
  const addLine = () => { setQ(""); setMsg(""); setLines((ls) => [{ p: uid(), name: "", mrp: 0, was: 0, left: 0, dmg: 0, back: 0, add: 0, fresh: true }, ...ls]); };
  const save = () => {
    setTried(true);
    if (bad.length) return;
    // every edit stays in this shop: a shared design is copied first and the line moves to the copy
    const ids: Record<string, string> = {};
    for (const l of changed) if (prodChanged(l)) ids[l.p] = editInShop(s, l.p, { name: l.name.trim(), mrp: l.mrp, photo: l.photo, qty: l.plan || undefined });
    const visit = !!edit || live.some(counted);
    const cur = () => rtShopsSig.value.find((x) => x.id === s.id) ?? s;
    const n = visit ? saveVisit(cur(), live.map(({ p, was, left, dmg, back, add, mrp }) => ({ p: ids[p] ?? p, was, left, dmg, back, add, mrp })), today(), edit?.id) : cur();
    if (flow) dirty.visit = false; else dirty.lib = false; setTried(false);
    if (done) return done(n);
    setLines(init(n)); setMsg(visit ? "Saved. Today's visit is in Visits: ask the shop to check the count." : "Saved.");
  };
  const shown = lines.filter((l) => !q || l.fresh || l.name.toLowerCase().includes(q.toLowerCase()));
  // hiding keeps the design (past visits show it) and can be undone below; a shared design is copied into this shop first
  const hide = async (l: Line) => {
    const p = rtProduct(l.p); if (!p) return;
    if (!(await ask(`Hide “${p.name}” from ${s.name}'s library? Past visits keep it${l.was ? `, its ${l.was} pieces stay counted at visits` : ""}, and you can show it again any time.`, { ok: "Hide" }))) return;
    editInShop(s, l.p, { name: p.name, mrp: priceIn(s, l.p), photo: p.photo, qty: p.qty, off: true });
    setLines((ls) => ls.filter((x) => x.p !== l.p));
  };
  const hidden = flow || edit ? [] : shopProducts(s).filter((p) => p.off);
  const unhide = (id: string) => { const p = rtProduct(id); if (!p) return; putProduct({ ...p, off: false }); setLines((ls) => [...ls, lineOf(s, { p: id, was: s.shelf[id] ?? 0, left: s.shelf[id] ?? 0, dmg: 0, back: 0, add: 0 })]); };
  const totalsBar = <span class="t-meta num flex-1 min-w-0">Sold <b>{sold}</b> · {inr(soldRs)} · Broken <b>{broken}</b> · Back <b>{back}</b> · New <b>{added}</b>
    {tried && bad.length > 0 && <span class="block text-red">{bad.length} line{bad.length > 1 ? "s need" : " needs"} fixing</span>}</span>;
  if (flow) return <VisitSteps {...{ lines, shown, live, changed, bad, q, setQ, set, addLine, save, tried, setTried, totalsBar, edit: !!edit, sold, soldRs, broken, back, added }}
    drop={(p) => setLines((ls) => ls.filter((x) => x.p !== p))} />;
  return <div class="flex flex-col gap-2">
    <div class="flex items-center gap-3">
      <p class="t-meta px-1 flex-1 min-w-0">This shop's own design library: every design you give them, with its price and how many to give. Fill it in before a visit; pieces go on the shelf during the visit.</p>
      <Button class="!h-10 shrink-0" onClick={addLine}>+ Add design</Button>
    </div>
    {lines.length > 6 && <input type="search" class={inputCls + " !h-10 !text-[15px]"} placeholder="Search design" value={q} onInput={(e) => setQ(e.currentTarget.value)} />}
    {!lines.length && <Empty title="The library is empty" action={<Button onClick={addLine}>+ Add first design</Button>} />}
    {shown.length > 0 && <div class="grid lg:grid-cols-2 gap-2">{shown.map((l) => <LineRow key={l.p} l={l} set={(x) => set(l.p, x)}
      details err={changed.includes(l) && tried ? lineErr(l) : ""} drop={l.fresh ? () => setLines((ls) => ls.filter((x) => x.p !== l.p)) : undefined} hide={l.fresh ? undefined : () => hide(l)} />)}</div>}
    {lines.length > 0 && <button type="button" onClick={addLine} class="h-11 rounded-xl border-2 border-dashed border-line text-c3 font-medium cursor-pointer">+ Add another design</button>}
    {hidden.length > 0 && <details class="listbox px-3 py-1">
      <summary class="cursor-pointer font-medium text-c3">Hidden designs ({hidden.length})</summary>
      {hidden.map((p) => <div key={p.id} class="flex items-center gap-3 py-2 border-t border-line"><Thumb src={p.photo} name={p.name} size={40} />
        <span class="flex-1 min-w-0"><b class="block truncate">{p.name}</b><span class="t-meta num">{inr(priceIn(s, p.id))}{s.shelf[p.id] ? ` · ${s.shelf[p.id]} on the shelf` : ""}</span></span>
        <Button variant="outline" class="!h-10" onClick={() => unhide(p.id)}>Show again</Button></div>)}
    </details>}
    {msg && <Snackbar text={msg} close={() => setMsg("")} />}
    {changed.length > 0 && <div class="sticky bottom-0 z-10 px-3 py-2 rounded-xl border border-line bg-c0/95 backdrop-blur flex flex-wrap items-center gap-x-4 gap-y-1">
      <span class="t-meta num flex-1 min-w-0"><b>{changed.length}</b> design{changed.length === 1 ? "" : "s"} changed{tried && bad.length > 0 && <span class="block text-red">{bad.length} need{bad.length > 1 ? "" : "s"} a name and price</span>}</span>
      <Button class="!h-10 !px-5" onClick={save}>Save changes</Button>
    </div>}
  </div>;
}

function LineRow({ l, set, err, drop, hide, details }: { l: Line; set: (x: Partial<Line>) => void; err: string; drop?: () => void; hide?: () => void; /** name, price and photo only */ details?: boolean }) {
  const sold = soldOf(l);
  const n = (label: string, k: NumKey, zero = false) => <NumIn l={l} k={k} label={label} set={set} zero={zero} />;
  return <div class="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-2 p-2.5 rounded-2xl bg-c0 shadow-sm">
    <div class={`flex items-start gap-3 min-w-0 ${details ? "w-full" : "sm:w-[44%]"}`}>
      <PhotoSlot src={l.photo} name={l.name} on={(photo) => set({ photo })} />
      <div class="flex-1 min-w-0 flex flex-col gap-1.5">
        <input class={inputCls + " !h-10 !text-[15px] font-semibold"} placeholder="Product name" value={l.name} autoFocus={l.fresh && !l.name} onInput={(e) => set({ name: e.currentTarget.value })} />
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <label class="flex items-center gap-1 text-c3 text-[13px] shrink-0">MRP ₹<input class={inputCls + " !h-10 !w-24 num !text-[15px]"} inputMode="decimal" placeholder="0" value={l.mrp || ""} onFocus={(e) => e.currentTarget.select()} onInput={(e) => set({ mrp: Math.max(0, Number(e.currentTarget.value) || 0) })} /></label>
          {details && <label class="flex items-center gap-1 text-c3 text-[13px] shrink-0">Qty<input class={inputCls + " !h-10 !w-16 num !text-[15px] text-center"} inputMode="numeric" placeholder="0" aria-label={`Pieces to give: ${l.name || "new design"}`} value={l.plan || ""} onFocus={(e) => e.currentTarget.select()} onInput={(e) => set({ plan: num(e.currentTarget.value) })} /></label>}
          <span class="t-meta num whitespace-nowrap">{details ? `${l.was} on shelf` : l.was ? `was ${l.was}${sold ? ` · sold ${sold}` : ""}` : "new here"}</span>
          {drop && <button type="button" class="ml-auto shrink-0 text-c3 text-[13px] underline cursor-pointer" onClick={drop}>Remove</button>}
          {hide && <button type="button" aria-label={`Hide ${l.name} from the library`} class="ml-auto shrink-0 text-c3 text-[13px] underline cursor-pointer" onClick={hide}>Hide</button>}
        </div>
      </div>
    </div>
    {details ? null : l.was ? <div class="grid grid-cols-4 gap-2 flex-1">{n("1. Broken", "dmg")}{n("2. Taken back", "back")}{n("3. On shelf", "left", true)}{n("4. + New", "add")}</div>
      : <div class="grid grid-cols-4 gap-2 flex-1">{n("Put on shelf", "add")}<span class="col-span-3 self-center t-meta">Pieces you leave in the shop now.</span></div>}
    {err && <p class="text-red text-[12px] sm:basis-full">{err}</p>}
  </div>;
}

type NumKey = "left" | "dmg" | "back" | "add";
function NumIn({ l, k, label, set, zero, w }: { l: Line; k: NumKey; label: string; set: (x: Partial<Line>) => void; zero?: boolean; w?: boolean }) {
  return <label class={`flex flex-col gap-1 ${w ? "w-[76px] shrink-0" : "min-w-0"}`}>
    <span class={`text-[11px] font-medium text-c3 leading-tight ${w ? "text-center" : ""}`}>{label}</span>
    <input class={inputCls + " !h-10 !px-1 text-center !text-[16px] num"} inputMode="numeric" placeholder="0" aria-label={`${label}: ${l.name || "new product"}`}
      value={zero || l[k] ? l[k] : ""} onFocus={(e) => e.currentTarget.select()} onInput={(e) => set({ [k]: num(e.currentTarget.value) })} /></label>;
}

/** A visit, in the order it is done at the shop: take out broken and taken-back pieces, count the good ones left, put new ones on, check and save. */
const STEPS: [string, string][] = [
  ["Remove", "Take out the broken pieces, and any you are taking back."],
  ["Count", "Count the good pieces left on the shelf, design by design."],
  ["Add", "Put new pieces on the shelf. New designs are added here too."],
  ["Check", "Check the visit, then save it."],
];
function VisitSteps({ lines, shown, live, changed, bad, q, setQ, set, addLine, save, tried, setTried, totalsBar, drop, edit, sold, soldRs, broken, back, added }: {
  lines: Line[]; shown: Line[]; live: Line[]; changed: Line[]; bad: Line[]; q: string; setQ: (v: string) => void; set: (p: string, x: Partial<Line>) => void;
  addLine: () => void; save: () => void; tried: boolean; setTried: (v: boolean) => void; totalsBar: preact.JSX.Element; drop: (p: string) => void; edit: boolean;
  sold: number; soldRs: number; broken: number; back: number; added: number;
}) {
  const [step, go] = useState(() => (lines.some((l) => l.was) ? 0 : 2));
  const top = useRef<HTMLDivElement>(null);
  const to = (i: number) => { go(i); top.current?.scrollIntoView({ block: "start" }); };
  const over = (l: Line) => l.left + l.dmg + l.back > l.was;
  const fresh = live.filter((l) => l.fresh);
  const next = () => {
    if (step < 2 && live.some(over)) return;
    if (step === 2 && fresh.some(lineErr)) return setTried(true);
    to(step + 1);
  };
  const held = shown.filter((l) => l.was > 0);
  const err = (l: Line) => (over(l) ? `Only ${l.was} were on the shelf` : "");
  return <div ref={top} class="flex flex-col gap-3 scroll-mt-4">
    <ol class="grid grid-cols-4 gap-1" aria-label="Visit steps">{STEPS.map(([t], i) => <li key={t}>
      <button type="button" aria-current={i === step ? "step" : undefined} onClick={() => to(i)} class="w-full !min-h-0 py-1 flex flex-col items-center gap-1 cursor-pointer">
        <span class={`w-8 h-8 rounded-full grid place-items-center text-[14px] font-semibold ${i === step ? "bg-c4 text-c0" : i < step ? "bg-acc text-on-acc" : "bg-c1 text-c3"}`}>{i < step ? "✓" : i + 1}</span>
        <span class={`text-[12px] ${i === step ? "font-semibold text-c4" : "text-c3"}`}>{t}</span></button></li>)}</ol>
    <p class="text-[16px] font-semibold leading-snug">{STEPS[step][1]}</p>
    {step < 3 && lines.length > 6 && <input type="search" class={inputCls + " !h-10 !text-[15px]"} placeholder="Search product" value={q} onInput={(e) => setQ(e.currentTarget.value)} />}

    {step === 0 && (held.length ? held.map((l) => <Row key={l.p} l={l} set={(x) => set(l.p, x)} meta={`${l.was} on the shelf`} err={err(l)}>
      <NumIn w l={l} k="dmg" label="Broken" set={(x) => set(l.p, x)} /><NumIn w l={l} k="back" label="Taken back" set={(x) => set(l.p, x)} /></Row>)
      : <Empty title="Nothing on the shelf yet" />)}
    {step === 1 && (held.length ? held.map((l) => <Row key={l.p} l={l} set={(x) => set(l.p, x)} err={err(l)}
      meta={`${l.was} − ${l.dmg + l.back} removed · sold ${Math.max(0, soldOf(l))}`}>
      <NumIn w zero l={l} k="left" label="Good on shelf" set={(x) => set(l.p, x)} /></Row>)
      : <Empty title="Nothing on the shelf yet" />)}
    {step === 2 && <>
      <button type="button" onClick={addLine} class="h-12 rounded-xl border-2 border-dashed border-line text-c4 font-semibold cursor-pointer">+ Add a new design</button>
      {shown.filter((l) => l.fresh).map((l) => <LineRow key={l.p} l={l} set={(x) => set(l.p, x)} err={tried ? lineErr(l) : ""} drop={() => drop(l.p)} />)}
      {([["On the shelf", shown.filter((l) => !l.fresh && l.was > 0)], ["From this shop's library", shown.filter((l) => !l.fresh && !l.was)]] as const).map(([h, ls]) => ls.length > 0 && <Fragment key={h}>
        <h3 class="t-section px-1 mt-1">{h}</h3>
        {ls.map((l) => <Row key={l.p} l={l} set={(x) => set(l.p, x)} meta={`${l.was ? `${l.left} on the shelf` : "not in the shop yet"} · ${inr(l.mrp)}`}>
          {l.plan && !l.add ? <button type="button" onClick={() => set(l.p, { add: l.plan })} class="self-end h-10 px-3 rounded-lg bg-c1 text-[14px] font-semibold cursor-pointer whitespace-nowrap">Give {l.plan}</button> : null}
          <NumIn w l={l} k="add" label={l.was ? "+ New" : "Put on shelf"} set={(x) => set(l.p, x)} /></Row>)}
      </Fragment>)}
    </>}
    {step === 3 && <>
      <div class="listbox grid grid-cols-3 !gap-0 [&>*+*]:!border-t-0 [&>*+*]:border-l [&>*+*]:border-line">
        <Tile label="Sold" value={String(sold)} sub={inr(soldRs)} /><Tile label="Broken / back" value={`${broken} / ${back}`} /><Tile label="New" value={String(added)} />
      </div>
      {changed.length ? <div class="listbox flex flex-col">{changed.map((l) => <div key={l.p} class="flex items-center gap-3 px-3 py-2">
        <Thumb src={l.photo} name={l.name} size={36} />
        <span class="flex-1 min-w-0"><b class="block truncate">{l.name || "New design"}</b>
          <span class="t-meta num block">{[soldOf(l) > 0 && `sold ${soldOf(l)}`, l.dmg && `broken ${l.dmg}`, l.back && `back ${l.back}`, l.add && `new ${l.add}`].filter(Boolean).join(" · ") || "details changed"} · now {l.left + l.add}</span>
          {lineErr(l) && <span class="block text-red text-[12px]">{lineErr(l)}</span>}</span></div>)}</div>
        : <Empty title={edit ? "Nothing changed" : "Nothing typed yet"} />}
    </>}

    <div class="sticky bottom-0 z-10 -mx-1 px-3 py-2 rounded-xl border border-line bg-c0/95 backdrop-blur flex items-center gap-2">
      {step > 0 && <Button variant="outline" class="!h-11" onClick={() => to(step - 1)}>Back</Button>}
      {totalsBar}
      {step < 3 ? <Button class="!h-11 !px-6" onClick={next}>Next</Button>
        : <Button class="!h-11 !px-5" disabled={!edit && !changed.length} onClick={() => { if (bad.length) setTried(true); save(); }}>{edit ? "Save correction" : "Save visit"}</Button>}
    </div>
  </div>;
}

/** Compact product row for one visit step: photo, name, what matters now, then the number boxes. */
function Row({ l, meta, err, set, children }: { l: Line; meta: string; err?: string; set: (x: Partial<Line>) => void; children: ComponentChildren }) {
  const noPrice = !(l.mrp > 0), noName = !l.name.trim();
  const [ed, setEd] = useState(noPrice || noName);
  return <div class="flex flex-col gap-2 p-2.5 rounded-2xl bg-c0 shadow-sm">
    <div class="flex items-center gap-3">
      <Thumb src={l.photo} name={l.name} size={44} />
      <span class="flex-1 min-w-0"><b class={`block truncate text-[15px] ${noName ? "text-red" : ""}`}>{l.name || "No name yet"}</b>
        <span class="t-meta num block">{meta}{noPrice && <b class="text-red"> · no price</b>}{!l.photo && " · no photo"}</span>
        <button type="button" aria-expanded={ed} onClick={() => setEd(!ed)} class="!min-h-0 h-8 -my-1 block text-left whitespace-nowrap text-[13px] font-medium text-c3 underline cursor-pointer">{ed ? "Done editing" : "Edit details"}</button>
        {err && <span class="block text-red text-[12px]">{err}</span>}</span>
      <div class="flex gap-2 shrink-0">{children}</div>
    </div>
    {ed && <div class="flex items-start gap-3 pt-2 border-t border-line">
      <PhotoSlot src={l.photo} name={l.name} on={(photo) => set({ photo })} />
      <div class="flex-1 min-w-0 flex flex-col gap-1.5">
        <input class={inputCls + " !h-10 !text-[15px] font-semibold"} placeholder="Product name" value={l.name} onInput={(e) => set({ name: e.currentTarget.value })} />
        <label class="flex items-center gap-1 text-c3 text-[13px]">MRP ₹<input class={inputCls + " !h-10 !w-28 num !text-[15px]"} inputMode="decimal" placeholder="0" value={l.mrp || ""} onFocus={(e) => e.currentTarget.select()} onInput={(e) => set({ mrp: Math.max(0, Number(e.currentTarget.value) || 0) })} /></label>
      </div>
    </div>}
  </div>;
}

/** Image box: tap to choose (or take a photo), drop a file on it, or paste (Ctrl/⌘+V, or the Paste button on phones). */
/** Phones and tablets (touch screens) get camera-first photo picking. */
const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

function PhotoSlot({ src, name, on }: { src?: string; name: string; on: (data: string) => void }) {
  const [over, setOver] = useState(false), [note, setNote] = useState("");
  const take = async (f?: File | null) => { if (f?.type.startsWith("image/")) { setNote(""); on(await shrinkImage(f, 256, 0.8)); } };
  const fromClip = async () => {
    try {
      for (const it of await navigator.clipboard.read()) { const t = it.types.find((x) => x.startsWith("image/")); if (t) return take(new File([await it.getType(t)], "paste", { type: t })); }
      setNote("No picture copied");
    } catch { setNote("Paste not allowed here"); }
  };
  const pick = (e: Event) => { const i = e.currentTarget as HTMLInputElement; take(i.files?.[0]); i.value = ""; };
  return <div class="flex flex-col items-center gap-0.5 shrink-0 w-16">
    <label tabIndex={0} title={touch ? "Tap to take a photo" : "Tap to choose, drop or paste a photo"} aria-label={`Photo of ${name || "new product"}`}
      class={`w-16 h-16 rounded-xl overflow-hidden grid place-items-center cursor-pointer border-2 ${over ? "border-acc" : src ? "border-transparent" : "border-dashed border-line"} bg-c1 focus:border-c4 outline-none`}
      onPaste={(e) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); take(f); } }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer?.files?.[0]); }}>
      {src ? <img src={src} alt="" class="w-full h-full object-cover" /> : <span class="text-[11px] text-c3 text-center leading-tight px-1">{touch ? "📷 Photo" : "+ Photo"}</span>}
      {/* phone/tablet: the tile opens the back camera; "Gallery" below picks a saved picture */}
      <input type="file" accept="image/*" capture={touch ? "environment" : undefined} class="hidden" onChange={pick} />
    </label>
    {touch
      ? <label class="h-6 grid place-items-center text-[12px] text-c3 underline cursor-pointer">Gallery<input type="file" accept="image/*" class="hidden" onChange={pick} /></label>
      : <button type="button" class="!min-h-0 h-6 text-[12px] text-c3 underline cursor-pointer" onClick={fromClip}>Paste</button>}
    {note && <span class="text-[10px] text-red text-center leading-tight">{note}</span>}
  </div>;
}

function VisitCard({ s, v, write, latest, onEdit, onReport }: { s: RtShop; v: RtVisit; write: boolean; latest: boolean; onEdit: () => void; onReport: () => void }) {
  const set = (p: Partial<RtVisit>) => putShop({ ...s, visits: s.visits.map((x) => (x.id === v.id ? { ...x, ...p } : x)) });
  // the shop's own answer from its login; a later OK after a problem counts
  const said = rtLogSig.value.filter((l) => l.shop === s.id && l.visit === v.id && l.ev !== "opened").sort((a, b) => b.at.localeCompare(a.at))[0];
  const st = v.st === 0 && said?.ev === "ok" ? 1 : v.st;
  return (
    <details class="listbox p-3" open={latest}>
      <summary class="flex items-center gap-2 cursor-pointer"><b class="flex-1">{shortDate(v.d)}</b><span class="t-meta">{ST[st]}</span><span class="num font-semibold">{inr(soldValue(v))}</span></summary>
      <div class="mt-2 flex flex-col">
        {[...v.rows].sort((a, b) => byName(a.p, b.p)).map((r) => (
          <div key={r.p} class="py-2 border-t border-line text-[13px]">
            <div class="flex items-center gap-2"><Thumb src={rtProduct(r.p)?.photo} name={rtProduct(r.p)?.name ?? "?"} size={32} /><span class="min-w-0"><b>{rtProduct(r.p)?.name ?? "Removed design"}</b> <span class="t-meta">{inr(r.mrp)}</span>
            <span class="t-meta num block">{[r.was ? `was ${r.was}` : "new here", soldOf(r) > 0 && `sold ${soldOf(r)}`, r.dmg > 0 && `broken ${r.dmg}`, r.back > 0 && `taken back ${r.back}`, r.add > 0 && `new ${r.add}`].filter(Boolean).join(" · ")} · <b>now {r.left + r.add}</b></span></span></div>
          </div>))}
        <KV label="Sold value" value={inr(soldValue(v))} /><KV label="New stock value" value={inr(addValue(v))} />
        {v.note && <p class="t-meta">Shop's note: {v.note}</p>}
        {said && <p class="t-meta">{said.at} · shop login: {said.ev === "ok" ? "count is OK" : `problem — ${said.note ?? ""}`}</p>}
        <div class="flex flex-wrap gap-2 mt-2">
          <Button variant="outline" onClick={onReport}>View visit report</Button>
          {addValue(v) > 0 && <Button variant="outline" onClick={() => challan(s, v)}>Delivery slip PDF</Button>}
          {write && latest && <Button variant="outline" onClick={onEdit}>Correct numbers</Button>}
          {write && st === 0 && <Button variant="outline" onClick={async () => { if (await ask("Has the shop checked the count and agreed?", { ok: "Shop said OK" })) set({ st: 1 }); }}>Shop said OK</Button>}
          {write && st === 1 && <Button onClick={async () => { const who = await askText("Who signed for the shop?", { ok: "Slip signed" }); if (who?.trim()) set({ st: 2, signedBy: who.trim() }); }}>Slip signed</Button>}
          {write && st < 2 && <Button variant="ghost" onClick={async () => { const n = await askText("What does the shop say is wrong?", { ok: "Save", value: v.note ?? "" }); if (n !== null) set({ note: n, st: 0 }); }}>Shop flagged a problem</Button>}
        </div>
        {v.signedBy && <p class="t-meta mt-1">Signed by {v.signedBy}</p>}
      </div>
    </details>
  );
}

/** What the shop did in its own login. */
function ShopLog({ s }: { s: RtShop }) {
  const l = rtLogSig.value.filter((x) => x.shop === s.id).sort((a, b) => b.at.localeCompare(a.at));
  const what = (x: (typeof l)[number]) => x.ev === "opened" ? "Opened their page" : x.ev === "ok" ? "Said the count is OK" : `Flagged a problem: ${x.note ?? ""}`;
  return l.length ? <div class="listbox p-3">{l.slice(0, 100).map((x) => <KV key={x.id} label={what(x)} value={<span class="t-meta">{x.at}</span>} />)}</div> : <Empty title="The shop has not used its login yet" hint="Create one in Settings → Team & users → Logins, role Shop." />;
}

function Money({ s, write, onPay }: { s: RtShop; write: boolean; onPay: () => void }) {
  const ours = s.visits.reduce((t, v) => t + ourShare(s, v), 0), paid = s.pays.reduce((t, p) => t + p.a, 0);
  return <>
    <div class="listbox p-3">
      <KV label="Sold, all visits" value={inr(s.visits.reduce((t, v) => t + soldValue(v), 0))} />
      <KV label={`Shop keeps ${s.margin}%`} value={inr(s.visits.reduce((t, v) => t + soldValue(v), 0) - ours)} />
      <KV label="Our amount" value={inr(ours)} /><KV label="Received" value={inr(paid)} />
      <KV label="To collect" value={inr(ours - paid)} strong />
    </div>
    <div class="flex flex-wrap gap-2">{write && <Button onClick={onPay}>Payment received</Button>}<Button variant="outline" onClick={() => settlePdf(s)}>Account statement PDF</Button></div>
    <Section title="Payments" note={String(s.pays.length)}>
      {s.pays.length ? <div class="listbox p-3">{s.pays.map((p) => <KV key={p.id} label={`${shortDate(p.d)} · ${p.m}`} value={inr(p.a)} />)}</div> : <p class="t-meta px-1">None yet</p>}
    </Section>
  </>;
}

function PaySheet({ s, close }: { s: RtShop; close: () => void }) {
  const due = Math.max(0, Math.round(toCollect(s)));
  const [a, setA] = useState(due ? String(due) : ""), [m, setM] = useState("UPI"), [d, setD] = useState(today());
  const ok = num(a) > 0;
  return <Sheet onClose={close} title="Payment received" footer={<Button disabled={!ok} onClick={() => { putShop({ ...s, pays: [{ id: uid(), d, a: num(a), m }, ...s.pays] }); close(); }}>Save</Button>}>
    <div class="flex flex-col gap-3">
      <Field label="Amount (₹)"><input class={inputCls} inputMode="numeric" value={a} onInput={(e) => setA(e.currentTarget.value)} /></Field>
      <Field label="How"><select class={inputCls} value={m} onChange={(e) => setM(e.currentTarget.value)}>{["UPI", "Cash", "Bank", "Cheque"].map((x) => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Date"><input type="date" class={inputCls} value={d} onInput={(e) => setD(e.currentTarget.value)} /></Field>
    </div>
  </Sheet>;
}

const STATES: [string, string][] = [["24", "Gujarat"], ["27", "Maharashtra"], ["08", "Rajasthan"], ["23", "Madhya Pradesh"], ["07", "Delhi"], ["29", "Karnataka"], ["33", "Tamil Nadu"], ["36", "Telangana"], ["09", "Uttar Pradesh"], ["19", "West Bengal"], ["30", "Goa"], ["06", "Haryana"], ["03", "Punjab"], ["32", "Kerala"]];
function ProfileSheet({ s, close }: { s: RtShop; close: (saved?: RtShop) => void }) {
  const [f, setF] = useState(s);
  const up = (p: Partial<RtShop>) => setF({ ...f, ...p });
  const g = (f.gst ?? "").toUpperCase();
  const err = !f.name.trim() ? "Enter the shop name" : f.margin < 0 || f.margin >= 100 ? "Margin must be 0–99%" : f.reg !== "Unregistered" && g && !gstinOk(g) ? "This GSTIN is not valid" : f.reg !== "Unregistered" && g && g.slice(0, 2) !== f.stc ? "GSTIN state does not match the state chosen" : "";
  const inp = (k: keyof RtShop, label: string, extra = {}) => <Field label={label}><input class={inputCls + " h-10"} value={(f[k] as string) ?? ""} onInput={(e) => up({ [k]: e.currentTarget.value })} {...extra} /></Field>;
  return <Sheet full onClose={() => close()} title={s.name ? "Shop profile" : "Add shop"} footer={<div class="flex gap-2 items-center w-full"><span class="text-red text-[12px] flex-1">{err}</span><Button disabled={!!err} onClick={() => { const x = { ...f, name: f.name.trim(), gst: f.reg === "Unregistered" ? "" : g }; putShop(x); close(x); }}>Save</Button></div>}>
    <div class="flex flex-col gap-3">
      <div class="flex items-center gap-3"><Thumb src={f.logo} name={f.name || "?"} size={56} />
        <label class="underline cursor-pointer text-[13px]">Change logo<input type="file" accept="image/*" class="hidden" onChange={async (e) => { const file = e.currentTarget.files?.[0]; if (file) up({ logo: await shrinkImage(file, 256, 0.8) }); }} /></label></div>
      {inp("name", "Shop name")}{inp("area", "Area / city")}
      <Field label="Shop keeps (margin %)"><input class={inputCls + " h-10"} inputMode="numeric" value={f.margin} onInput={(e) => up({ margin: Number(e.currentTarget.value) || 0 })} /></Field>
      {inp("owner", "Owner name")}{inp("phone", "Phone", { inputMode: "tel" })}{inp("email", "Email", { type: "email" })}{inp("addr", "Address")}
      <Field label="GST registration"><select class={inputCls + " h-10"} value={f.reg} onChange={(e) => up({ reg: e.currentTarget.value as RtReg })}>{["Regular", "Composition", "Unregistered"].map((x) => <option key={x}>{x}</option>)}</select></Field>
      {f.reg !== "Unregistered" && <><Field label="GSTIN"><input class={inputCls + " h-10 uppercase"} maxLength={15} value={f.gst ?? ""} onInput={(e) => up({ gst: e.currentTarget.value.toUpperCase() })} /></Field>{inp("legal", "Legal name (as on GST)")}</>}
      <Field label="State"><select class={inputCls + " h-10"} value={f.stc} onChange={(e) => up({ stc: e.currentTarget.value })}>{STATES.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</select></Field>
      <p class="t-meta">Tax: {f.stc === OUR_STATE ? "CGST + SGST (same state)" : "IGST (other state)"}</p>
      <Field label="Notes"><textarea class={inputCls + " h-20 py-2"} value={f.notes ?? ""} onInput={(e) => up({ notes: e.currentTarget.value })} /></Field>
    </div>
  </Sheet>;
}

/** Delivery challan (CGST Rule 55): only the new pieces, with signature lines. Not an invoice. */
export async function challan(s: RtShop, v: RtVisit, prod: (id: string) => { name: string; hsn?: string } | undefined = rtProduct, b: { name: string; gstin?: string; address?: string } = bizSig.value) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4" }), rs = (n: number) => "Rs. " + Math.round(n).toLocaleString("en-IN");
  let y = 16; const T = (t: string, x: number, al: "left" | "right" = "left") => pdf.text(t, x, y, { align: al });
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(16); T("DELIVERY CHALLAN", 14); pdf.setFontSize(9); T(`No. DC-${v.d.replaceAll("-", "")}-${s.id.slice(0, 4).toUpperCase()}`, 196, "right");
  y += 6; pdf.setFont("helvetica", "normal"); T(`${b.name}${b.gstin ? " · GSTIN " + b.gstin : ""}`, 14); T(`Date ${v.d}`, 196, "right");
  y += 5; T(b.address ?? "", 14); y += 8;
  pdf.setFont("helvetica", "bold"); T("To", 14); pdf.setFont("helvetica", "normal"); y += 5; T(s.legal || s.name, 14); y += 5;
  for (const t of [s.addr, s.gst ? "GSTIN " + s.gst : "", "Reason: goods sent for sale on approval (sale or return), not a sale"].filter(Boolean) as string[]) { T(t, 14); y += 5; }
  y += 3; pdf.setFont("helvetica", "bold"); T("Design", 14); T("HSN", 120); T("Pieces", 145, "right"); T("Price", 170, "right"); T("Value", 196, "right"); pdf.line(14, y + 2, 196, y + 2); y += 7; pdf.setFont("helvetica", "normal");
  const lines = v.rows.filter((r) => r.add).sort((a, c) => (prod(a.p)?.name ?? "").localeCompare(prod(c.p)?.name ?? ""));
  for (const r of lines) { if (y > 260) { pdf.addPage(); y = 16; } const p = prod(r.p); T((p?.name ?? "").slice(0, 60), 14); T(p?.hsn ?? "", 120); T(String(r.add), 145, "right"); T(rs(r.mrp), 170, "right"); T(rs(r.add * r.mrp), 196, "right"); y += 6; }
  pdf.line(14, y - 2, 196, y - 2); y += 3; pdf.setFont("helvetica", "bold"); T(`${lines.reduce((t, r) => t + r.add, 0)} pieces`, 145, "right"); T(rs(addValue(v)), 196, "right");
  y += 30; pdf.setFont("helvetica", "normal"); pdf.line(14, y, 80, y); pdf.line(130, y, 196, y); y += 5; T(`For ${b.name}`, 14); T("Received by (shop sign & stamp)", 130);
  pdf.save(`Challan ${s.name} ${v.d}.pdf`);
}

/** Product photo → small square JPEG for the PDF (jsPDF takes JPEG/PNG only; stored photos can be WebP). */
const jpeg = (src?: string) => new Promise<string | null>((done) => {
  if (!src) return done(null);
  const i = new Image(); i.onerror = () => done(null);
  i.onload = () => { const c = document.createElement("canvas"); c.width = c.height = 160; const g = c.getContext("2d")!, k = Math.max(160 / i.width, 160 / i.height);
    g.fillStyle = "white"; g.fillRect(0, 0, 160, 160); g.drawImage(i, (160 - i.width * k) / 2, (160 - i.height * k) / 2, i.width * k, i.height * k); done(c.toDataURL("image/jpeg", 0.8)); };
  i.src = src;
});
const rs = (n: number) => "Rs. " + Math.round(n).toLocaleString("en-IN");

/** A4 page with our name, the shop and the title; returns the pdf and a cursor. */
async function doc(title: string, s: RtShop, d: string) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4" }), b = bizSig.value;
  const c = { y: 16, T: (t: string, x: number, al: "left" | "right" = "left") => pdf.text(t, x, c.y, { align: al }) };
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(15); c.T(title, 14); pdf.setFontSize(9); c.T(`Date ${d}`, 196, "right");
  c.y += 6; pdf.setFont("helvetica", "normal"); c.T(`${b.name}${b.gstin ? " · GSTIN " + b.gstin : ""}`, 14); c.y += 5; if (b.address) { c.T(b.address, 14); c.y += 5; }
  c.y += 2; pdf.setFont("helvetica", "bold"); c.T(`Shop: ${s.legal || s.name}`, 14); pdf.setFont("helvetica", "normal"); c.y += 5;
  if (s.addr) { c.T(s.addr, 14); c.y += 5; }
  c.y += 3; return { pdf, c };
}
const signs = (pdf: import("jspdf").jsPDF, c: { y: number; T: (t: string, x: number, al?: "left" | "right") => unknown }, s: RtShop) => {
  if (c.y > 255) { pdf.addPage(); c.y = 20; }
  c.y += 22; pdf.line(14, c.y, 80, c.y); pdf.line(130, c.y, 196, c.y); c.y += 5; c.T(`For ${bizSig.value.name}`, 14); c.T(`For ${s.name} (sign & stamp)`, 130);
};

/** The drawing calls the report uses: met by jsPDF (the file) and by `pageImages` (the on-screen preview), so both look the same. */
type RGB = [number, number?, number?];
type Doc = {
  setFont(f: string, st?: string): unknown; setFontSize(n: number): unknown; setLineWidth(w: number): unknown;
  setTextColor(...c: RGB): unknown; setFillColor(...c: RGB): unknown; setDrawColor(...c: RGB): unknown;
  text(t: string | string[], x: number, y: number, o?: { align?: "left" | "center" | "right" }): unknown;
  rect(x: number, y: number, w: number, h: number, st?: string): unknown; roundedRect(x: number, y: number, w: number, h: number, rx: number, ry: number, st?: string): unknown;
  line(x1: number, y1: number, x2: number, y2: number): unknown; addImage(d: string, f: string, x: number, y: number, w: number, h: number): unknown;
  splitTextToSize(t: string, w: number): string[]; addPage(): unknown; getNumberOfPages(): number; setPage(n: number): unknown;
};
const reportRows = (v: RtVisit) => [...v.rows].sort((x, y) => byName(x.p, y.p));
/** Canvas pages (A4 portrait, k px per mm) that take the same calls as jsPDF. */
async function pageImages(pics: (string | null)[], k = 5) {
  const imgs = new Map<string, HTMLImageElement>();
  await Promise.all(pics.filter((x): x is string => !!x).map((d) => new Promise<void>((ok) => { const i = new Image(); i.onload = i.onerror = () => ok(); i.src = d; imgs.set(d, i); })));
  const pages: HTMLCanvasElement[] = []; let c!: CanvasRenderingContext2D, size = 16, bold = false, fill = "#000", stroke = "#000", ink = "#000", lw = 0.2;
  const col = (r: number, g?: number, b?: number) => `rgb(${r},${g ?? r},${b ?? r})`;
  const font = () => { c.font = `${bold ? "bold " : ""}${size * 0.3528 * k}px Helvetica, Arial, sans-serif`; };
  const page = () => { const cv = document.createElement("canvas"); cv.width = 210 * k; cv.height = 297 * k; pages.push(cv); c = cv.getContext("2d")!; c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height); };
  page();
  const d: Doc = {
    setFont: (_f, st) => { bold = st === "bold"; }, setFontSize: (n) => { size = n; }, setLineWidth: (w) => { lw = w; },
    setTextColor: (...x) => { ink = col(...x); }, setFillColor: (...x) => { fill = col(...x); }, setDrawColor: (...x) => { stroke = col(...x); },
    text: (t, x, y, o) => { font(); c.fillStyle = ink; c.textAlign = o?.align ?? "left"; c.textBaseline = "alphabetic"; (Array.isArray(t) ? t : [t]).forEach((l, i) => c.fillText(l, x * k, (y + i * size * 0.3528 * 1.15) * k)); },
    rect: (x, y, w, h, st) => { if (st === "S") { c.strokeStyle = stroke; c.lineWidth = lw * k; c.strokeRect(x * k, y * k, w * k, h * k); } else { c.fillStyle = fill; c.fillRect(x * k, y * k, w * k, h * k); } },
    roundedRect: (x, y, w, h, r) => { c.fillStyle = fill; c.beginPath(); c.roundRect(x * k, y * k, w * k, h * k, r * k); c.fill(); },
    line: (x1, y1, x2, y2) => { c.strokeStyle = stroke; c.lineWidth = lw * k; c.beginPath(); c.moveTo(x1 * k, y1 * k); c.lineTo(x2 * k, y2 * k); c.stroke(); },
    addImage: (src, _f, x, y, w, h) => { const i = imgs.get(src); if (i?.naturalWidth) c.drawImage(i, x * k, y * k, w * k, h * k); },
    splitTextToSize: (t, w) => { font(); const out: string[] = []; let cur = ""; for (const word of t.split(" ")) { const n = cur ? `${cur} ${word}` : word; if (cur && c.measureText(n).width > w * k) { out.push(cur); cur = word; } else cur = n; } return cur ? [...out, cur] : out; },
    addPage: () => page(), getNumberOfPages: () => pages.length, setPage: (n) => { c = pages[n - 1].getContext("2d")!; },
  };
  return { d, pages };
}
/** The visit report as a PDF file (A4 portrait) plus page pictures to show before saving or sharing. */
export async function visitReport(s: RtShop, v: RtVisit) {
  const pics = await Promise.all(reportRows(v).map((r) => jpeg(rtProduct(r.p)?.photo)));
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  drawReport(pdf as unknown as Doc, s, v, pics);
  const view = await pageImages(pics); drawReport(view.d, s, v, pics);
  return { blob: pdf.output("blob"), name: `Visit report ${s.name} ${v.d}.pdf`.replace(/[\\/:*?"<>|]/g, ""), pages: view.pages.map((c) => c.toDataURL("image/jpeg", 0.85)) };
}

/** Visit report, handed to the shop after every visit so both sides keep the same record: A4 portrait, one table row
    per design (photo, name, price, what was there, broken, taken back, sold, counted, new, quantity as of this date, value). */
function drawReport(pdf: Doc, s: RtShop, v: RtVisit, pics: (string | null)[]) {
  const b = bizSig.value;
  const W = 210, L = 12, R = W - 12, date = new Date(v.d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const rows = reportRows(v);
  const cols: [string, number, "l" | "c" | "r"][] = [["#", 6, "c"], ["Image", 15, "c"], ["Design", 41, "l"], ["Price", 17, "r"], ["Was\n(last)", 12, "r"], ["Broken", 13, "r"],
    ["Taken\nback", 13, "r"], ["Sold", 11, "r"], ["Counted\non shelf", 15, "r"], ["New\ngiven", 11, "r"], ["Qty as\nof date", 13, "r"], ["Value", 19, "r"]];
  const xs = cols.reduce<number[]>((a, [, w]) => [...a, a[a.length - 1] + w], [L]);
  const cell = (t: string, i: number, y: number) => { const [, w, al] = cols[i]; pdf.text(t, al === "l" ? xs[i] + 2 : al === "c" ? xs[i] + w / 2 : xs[i] + w - 2, y, { align: al === "l" ? "left" : al === "c" ? "center" : "right" }); };
  let y = 14;
  const top = () => {
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(15); pdf.text(s.legal || s.name, L, y + 4); pdf.text(b.name || "Studio Nexify", R, y + 4, { align: "right" });
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(90);
    pdf.text(pdf.splitTextToSize([s.addr || s.area, s.phone, s.gst && `GSTIN ${s.gst}`].filter(Boolean).join(" · ") || " ", 86).slice(0, 2), L, y + 9.5);
    pdf.text(pdf.splitTextToSize([b.address, b.phone, b.gstin && `GSTIN ${b.gstin}`].filter(Boolean).join(" · "), 86).slice(0, 2), R, y + 9.5, { align: "right" }); pdf.setTextColor(0);
    pdf.setFillColor(30, 30, 30); pdf.rect(L, y + 17, R - L, 9, "F"); pdf.setTextColor(255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(10);
    pdf.text("VISIT REPORT · STOCK WITH THE SHOP", L + 3, y + 22.8); pdf.text(`Date of visit: ${date}`, R - 3, y + 22.8, { align: "right" }); pdf.setTextColor(0);
    y += 30;
  };
  const head = () => {
    pdf.setFillColor(232, 232, 228); pdf.rect(L, y, R - L, 11, "F"); pdf.setFont("helvetica", "bold"); pdf.setFontSize(7.5);
    cols.forEach(([t], i) => { const ls = t.split("\n"); ls.forEach((l, k) => cell(l, i, y + (ls.length > 1 ? 4.6 + k * 3.2 : 6.5))); });
    y += 11; pdf.setFont("helvetica", "normal");
  };
  top(); head();
  const H = 15, t = { was: 0, dmg: 0, back: 0, sold: 0, left: 0, add: 0, now: 0, val: 0 };
  rows.forEach((r, i) => {
    if (y + H > 272) { pdf.addPage(); y = 14; top(); head(); }
    const now = r.left + r.add, name = rtProduct(r.p)?.name ?? "Removed design", mid = y + H / 2 + 1.3;
    Object.assign(t, { was: t.was + r.was, dmg: t.dmg + r.dmg, back: t.back + r.back, sold: t.sold + soldOf(r), left: t.left + r.left, add: t.add + r.add, now: t.now + now, val: t.val + now * r.mrp });
    if (i % 2) { pdf.setFillColor(247, 247, 245); pdf.rect(L, y, R - L, H, "F"); }
    pdf.setFontSize(8.5); cell(String(i + 1), 0, mid);
    if (pics[i]) pdf.addImage(pics[i]!, "JPEG", xs[1] + 1.5, y + 1.5, 12, 12);
    else { pdf.setFillColor(225, 225, 220); pdf.roundedRect(xs[1] + 1.5, y + 1.5, 12, 12, 2, 2, "F"); pdf.setFont("helvetica", "bold"); pdf.setTextColor(120); cell(name.slice(0, 1).toUpperCase(), 1, mid); pdf.setTextColor(0); pdf.setFont("helvetica", "normal"); }
    pdf.setFont("helvetica", "bold"); const nl = pdf.splitTextToSize(name, cols[2][1] - 4).slice(0, 2) as string[]; pdf.text(nl, xs[2] + 2, nl.length > 1 ? mid - 1.7 : mid); pdf.setFont("helvetica", "normal");
    cell(rs(r.mrp), 3, mid);
    [r.was, r.dmg, r.back, soldOf(r), r.left, r.add].forEach((n, k) => cell(n ? String(n) : "–", 4 + k, mid));
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(10); cell(String(now), 10, mid); pdf.setFontSize(8.5); cell(rs(now * r.mrp), 11, mid); pdf.setFont("helvetica", "normal");
    pdf.setDrawColor(215); pdf.line(L, y + H, R, y + H); pdf.setDrawColor(0); y += H;
  });
  if (y + 10 > 276) { pdf.addPage(); y = 14; top(); }
  pdf.setFillColor(232, 232, 228); pdf.rect(L, y, R - L, 10, "F"); pdf.setFont("helvetica", "bold"); pdf.setFontSize(9);
  cell("Total", 2, y + 6.5); [t.was, t.dmg, t.back, t.sold, t.left, t.add, t.now].forEach((n, k) => cell(String(n), 4 + k, y + 6.5)); cell(rs(t.val), 11, y + 6.5);
  pdf.setLineWidth(0.4); pdf.line(L, y, R, y); pdf.setLineWidth(0.2); y += 17;
  if (y > 172) { pdf.addPage(); y = 20; }
  pdf.setFontSize(10);
  const facts: [string, string][] = [["Sold since last visit", `${t.sold} pcs · ${rs(soldValue(v))}`], ["Broken (back to us)", `${t.dmg} pcs`], ["Taken back by us", `${t.back} pcs`], ["New pieces given", `${t.add} pcs · ${rs(addValue(v))}`], ["With the shop as of this date", `${t.now} pcs · ${rs(t.val)}`]];
  facts.forEach(([k, val], i) => { pdf.setFont("helvetica", i === facts.length - 1 ? "bold" : "normal"); pdf.text(k, L, y); pdf.text(val, L + 100, y, { align: "right" }); y += 6; });
  y += 2; const nh = 40; pdf.setDrawColor(150); pdf.setLineWidth(0.3); pdf.rect(L, y, R - L, nh, "S");
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(9); pdf.text("Notes from the shop", L + 3, y + 6); pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(110);
  pdf.text("Damaged or missing pieces, designs wanted, price questions, anything else", L + 38, y + 6); pdf.setTextColor(0);
  pdf.setDrawColor(210); pdf.setLineWidth(0.2); for (let ly = y + 15; ly < y + nh - 2; ly += 8) pdf.line(L + 3, ly, R - 3, ly); pdf.setDrawColor(0);
  if (v.note) { pdf.setFontSize(9); pdf.text(pdf.splitTextToSize(v.note, R - L - 8).slice(0, 1), L + 4, y + 14); }
  y += nh + 6; pdf.setFontSize(8); pdf.setTextColor(90); pdf.text("Shop: by signing, you confirm the counts above and that the new pieces were received in good condition.", L, y); pdf.setTextColor(0);
  const sy = y + 18; pdf.line(L, sy, L + 70, sy); pdf.line(R - 70, sy, R, sy); pdf.setFont("helvetica", "normal"); pdf.setFontSize(9);
  pdf.text(`For ${b.name || "Studio Nexify"}`, L, sy + 5); pdf.text(`For ${s.name} (sign & stamp)`, R - 70, sy + 5);
  const n = pdf.getNumberOfPages();
  for (let i = 1; i <= n; i++) { pdf.setPage(i); pdf.setFontSize(8); pdf.setTextColor(110);
    pdf.text(pdf.splitTextToSize("Goods on sale or return. Was = on the shelf after our last visit. Qty as of date = counted good pieces + new pieces given. Prices are the shop's selling price.", 150), L, 285);
    pdf.text(`Page ${i} of ${n}`, R, 285, { align: "right" }); pdf.setTextColor(0); }
}

/** What the shop owes: every visit's sales, the shop's margin, payments, balance. */
export async function settlePdf(s: RtShop) {
  const { pdf, c } = await doc("ACCOUNT STATEMENT", s, today());
  const row = (cells: [string, number, ("left" | "right")?][], bold = false) => { if (c.y > 275) { pdf.addPage(); c.y = 16; } pdf.setFont("helvetica", bold ? "bold" : "normal"); cells.forEach(([t, x, al]) => c.T(t, x, al ?? "right")); c.y += 5; };
  pdf.setFontSize(9); row([["Visit", 14, "left"], ["Design", 36, "left"], ["Sold", 140], ["Price", 166], ["Value", 196]], true); pdf.line(14, c.y - 3, 196, c.y - 3);
  for (const v of [...s.visits].reverse()) {
    const sold = v.rows.filter((r) => soldOf(r) > 0).sort((a, b) => byName(a.p, b.p)); if (!sold.length) continue;
    sold.forEach((r, i) => row([[i ? "" : v.d, 14, "left"], [(rtProduct(r.p)?.name ?? "Removed design").slice(0, 55), 36, "left"], [String(soldOf(r)), 140], [rs(r.mrp), 166], [rs(soldOf(r) * r.mrp), 196]]));
    row([["", 14, "left"], [`Our amount for this visit (after ${s.margin}% shop margin)`, 36, "left"], [rs(ourShare(s, v)), 196]], true); c.y += 1;
  }
  const sold = s.visits.reduce((t, v) => t + soldValue(v), 0), ours = s.visits.reduce((t, v) => t + ourShare(s, v), 0), paid = s.pays.reduce((t, p) => t + p.a, 0);
  c.y += 3; pdf.line(14, c.y - 3, 196, c.y - 3);
  row([["Total sold", 14, "left"], [rs(sold), 196]]); row([[`Shop margin ${s.margin}%`, 14, "left"], ["- " + rs(sold - ours), 196]]); row([["Our amount", 14, "left"], [rs(ours), 196]], true);
  if (s.pays.length) { c.y += 2; row([["Payments received", 14, "left"]], true); s.pays.forEach((p) => row([[`${p.d} · ${p.m}`, 20, "left"], ["- " + rs(p.a), 196]])); }
  c.y += 2; pdf.setFontSize(12); row([[ours - paid >= 0 ? "Balance to pay" : "Paid in advance", 14, "left"], [rs(Math.abs(ours - paid)), 196]], true);
  pdf.setFontSize(9); signs(pdf, c, s); pdf.save(`Account ${s.name} ${today()}.pdf`);
}
