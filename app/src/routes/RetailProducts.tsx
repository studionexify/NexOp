/* Nexder · Shop products (owner only): what we keep in shops, with a price per shop, cost, HSN and GST. */
import { useEffect, useState } from "preact/hooks";
import { inr, me, shrinkImage, uid } from "../data";
import { hsnSig } from "../data/invoicing";
import { addCategory, nexderCatsSig } from "../data/nexder";
import { putProduct, rtCatsSig, rtProductsSig, rtShopsSig, type RtProduct } from "../data/retail";
import { Button, Empty, Field, inputCls, Page, Sheet } from "../ui";

const TABS = [{ href: "/nexder", label: "Designs" }, { href: "/nexder/shops", label: "Shop products" }];
const GST = [0, 5, 12, 18, 28];
const n = (v: string) => (v === "" ? undefined : Math.max(0, Number(v) || 0));
/* One category list for all of Nexder: shop products use the Nexder categories (by name); a new one typed here is made in Nexder. */
const addCat = (c?: string) => { if (c?.trim()) addCategory(c); };
const catNames = () => nexderCatsSig.value.filter((c) => !c.archived).map((c) => c.name).sort((a, b) => a.localeCompare(b));

export default function RetailProducts() {
  const [q, setQ] = useState(""), [cat, setCat] = useState(""), [ed, setEd] = useState<RtProduct | null>(null);
  const [sel, setSel] = useState<string[] | null>(null), [bulk, setBulk] = useState(false);
  // once: categories made here before they were shared with Nexder
  useEffect(() => { if (me.value?.role === "owner") [...rtCatsSig.value, ...rtProductsSig.value.map((p) => p.cat)].forEach((c) => addCat(c)); }, []);
  if (me.value?.role !== "owner") return <Page narrow title="Shop products"><Empty title="Only the owner can open this page" /></Page>;
  const list = rtProductsSig.value.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) && (!cat || (cat === "__none" ? !p.cat : p.cat === cat))).sort((a, b) => a.name.localeCompare(b.name));
  const blank = (): RtProduct => ({ id: uid(), name: "", mrp: 0, gst: 18, hsn: hsnSig.value[0]?.code, cat: cat && cat !== "__none" ? cat : undefined });
  const toggle = (id: string) => sel && setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  return (
    <Page narrow title="Nexder" tabs={TABS} sub="Designs we keep in shops. A shop price applies to all its pieces, old ones too."
      actions={sel ? <><Button variant="outline" onClick={() => setSel(null)}>Cancel</Button><Button disabled={!sel.length} onClick={() => setBulk(true)}>Edit {sel.length || ""} selected</Button></>
        : <><Button variant="outline" onClick={() => setSel([])}>Select</Button><Button icon="plus" onClick={() => setEd(blank())}>Add product</Button></>}>
      <div class="flex gap-2">
        <input type="search" class={inputCls + " h-10 flex-1"} placeholder="Search" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        <select class={inputCls + " h-10 !w-44"} value={cat} onChange={(e) => setCat(e.currentTarget.value)}><option value="">All categories</option><option value="__none">No category</option>{catNames().map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      {sel && list.length > 0 && <label class="flex items-center gap-2 text-[13px] px-3"><input type="checkbox" checked={list.every((p) => sel.includes(p.id))} onChange={(e) => setSel(e.currentTarget.checked ? list.map((p) => p.id) : [])} />Select all {list.length} shown · {sel.length} selected</label>}
      {!list.length ? <Empty title="No products" /> : <div class="listbox flex flex-col">{list.map((p) => (
        <button key={p.id} class="flex items-center gap-3 p-3 text-left border-t border-line first:border-0 cursor-pointer" onClick={() => (sel ? toggle(p.id) : setEd(p))}>
          {sel && <input type="checkbox" tabIndex={-1} checked={sel.includes(p.id)} class="pointer-events-none" />}
          {p.photo ? <img src={p.photo} alt="" class="w-10 h-10 rounded-lg object-cover" /> : <span class="w-10 h-10 rounded-lg bg-c1" />}
          <span class="flex-1 min-w-0"><b class="block truncate">{p.name}</b><span class="t-meta">{p.cat ?? "No category"}{p.gst != null ? ` · GST ${p.gst}%` : ""}{p.off ? " · stopped" : ""}</span></span>
          <span class="num">{inr(p.mrp)}</span>
        </button>))}</div>}
      {ed && <Editor p={ed} close={() => setEd(null)} />}
      {bulk && sel && <Bulk ids={sel} close={(done) => { setBulk(false); if (done) setSel(null); }} />}
    </Page>
  );
}

/** Category box: on focus a list of every category (shop + Nexder), A→Z, filtered as you type; a new name can be typed and added. */
function CatPick({ v, on }: { v: string; on: (v: string) => void }) {
  const [open, setOpen] = useState(false), [typed, setTyped] = useState(false);
  const all = catNames();
  // full list on open; filter only once the user types
  const t = typed ? v.trim().toLowerCase() : "", shown = all.filter((c) => c.toLowerCase().includes(t)), isNew = t && !all.some((c) => c.toLowerCase() === t);
  const pick = (c: string) => { on(c); setOpen(false); setTyped(false); };
  const show = () => { setOpen(true); setTyped(false); };
  return <div class="relative">
    <input class={inputCls + " h-10"} value={v} placeholder="Choose or type a new one" onFocus={show} onClick={show} onBlur={() => setTimeout(() => setOpen(false), 150)}
      onInput={(e) => { on(e.currentTarget.value); setOpen(true); setTyped(true); }} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); if (e.key === "Enter") { e.preventDefault(); if (shown.length === 1 && !isNew) pick(shown[0]); else setOpen(false); } }} />
    {open && (shown.length > 0 || isNew) && <div class="absolute z-10 left-0 right-0 top-full mt-1 max-h-60 overflow-auto rounded-lg border border-line bg-c0 shadow-lg py-1">
      {shown.map((c) => <button type="button" key={c} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)} class={`block w-full text-left px-3 py-2 text-[13px] hover:bg-c1 cursor-pointer ${c === v ? "font-semibold" : ""}`}>{c}</button>)}
      {isNew && <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(v.trim())} class="block w-full text-left px-3 py-2 text-[13px] hover:bg-c1 cursor-pointer border-t border-line">+ Add new category “{v.trim()}”</button>}
    </div>}
  </div>;
}

function HsnPick({ v, on }: { v?: string; on: (v: string) => void }) {
  const codes = hsnSig.value;
  return <select class={inputCls + " h-10"} value={v ?? ""} onChange={(e) => on(e.currentTarget.value)}>
    <option value="">—</option>{v && !codes.some((h) => h.code === v) && <option value={v}>{v}</option>}
    {codes.map((h) => <option key={h.id} value={h.code}>{h.code} · {h.desc.slice(0, 40)}</option>)}</select>;
}

function Editor({ p, close }: { p: RtProduct; close: () => void }) {
  const [f, setF] = useState<RtProduct>({ ...p, gst: p.gst ?? 18, hsn: p.hsn || hsnSig.value[0]?.code });
  const up = (x: Partial<RtProduct>) => setF({ ...f, ...x });
  const photo = async (file?: File) => { if (file?.type.startsWith("image/")) up({ photo: await shrinkImage(file, 256, 0.8) }); };
  const err = !f.name.trim() ? "Enter a name" : !(f.mrp > 0) ? "Enter the price" : "";
  return <Sheet wide onClose={close} title={p.name ? "Edit product" : "Add product"} footer={<div class="flex gap-2 items-center w-full"><span class="text-red text-[12px] flex-1">{err}</span><Button disabled={!!err} onClick={() => { addCat(f.cat); putProduct({ ...f, name: f.name.trim() }); close(); }}>Save</Button></div>}>
    <div class="grid md:grid-cols-[160px_1fr] gap-4">
      <label tabIndex={0} title="Click to choose, or paste a picture (Ctrl/⌘+V)" class="flex md:flex-col items-center gap-2 cursor-pointer text-[13px] rounded-lg self-start"
        onPaste={(e) => { const file = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/")); if (file) { e.preventDefault(); e.stopPropagation(); photo(file); } }}>
        {f.photo ? <img src={f.photo} alt="" class="w-24 h-24 md:w-40 md:h-40 rounded-xl object-cover" /> : <span class="w-24 h-24 md:w-40 md:h-40 rounded-xl bg-c1 grid place-items-center text-c3 text-[11px] text-center p-2">Tap to choose or paste a photo</span>}
        <span class="underline">{f.photo ? "Change photo" : "Add photo"}</span>
        <input type="file" accept="image/*" class="hidden" onChange={(e) => photo(e.currentTarget.files?.[0])} /></label>
      <div class="flex flex-col gap-3 min-w-0">
        <div class="grid grid-cols-2 gap-2">
          <Field label="Name"><input class={inputCls + " h-10"} value={f.name} onInput={(e) => up({ name: e.currentTarget.value })} /></Field>
          <Field label="Category"><CatPick v={f.cat ?? ""} on={(c) => up({ cat: c || undefined })} /></Field>
          <Field label="Price (MRP ₹)"><input class={inputCls + " h-10"} inputMode="numeric" value={f.mrp || ""} onInput={(e) => up({ mrp: n(e.currentTarget.value) ?? 0 })} /></Field>
          <Field label="Our cost (₹)"><input class={inputCls + " h-10"} inputMode="numeric" value={f.cost ?? ""} onInput={(e) => up({ cost: n(e.currentTarget.value) })} /></Field>
          <Field label="HSN"><HsnPick v={f.hsn} on={(v) => up({ hsn: v || undefined })} /></Field>
          <Field label="GST %"><select class={inputCls + " h-10"} value={f.gst ?? ""} onChange={(e) => up({ gst: n(e.currentTarget.value) })}>{GST.map((g) => <option key={g} value={g}>{g}%</option>)}</select></Field>
        </div>
        {rtShopsSig.value.length > 0 && <fieldset class="flex flex-col gap-2"><legend class="text-[11px] font-medium text-c3 mb-1">Price in each shop (same as MRP unless you change it)</legend>
          {rtShopsSig.value.map((s) => <label key={s.id} class="flex items-center gap-2 text-[13px]"><span class="flex-1 truncate">{s.name}</span>
            <input class={inputCls + " h-10 !w-28"} inputMode="numeric" value={f.px?.[s.id] ?? (f.mrp || "")} onInput={(e) => { const v = n(e.currentTarget.value), px = { ...f.px }; if (v && v !== f.mrp) px[s.id] = v; else delete px[s.id]; up({ px }); }} /></label>)}</fieldset>}
        <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={!!f.off} onChange={(e) => up({ off: e.currentTarget.checked })} />Stopped (not added to shops any more)</label>
        <Field label="Notes"><textarea class={inputCls + " h-16 py-2"} value={f.note ?? ""} onInput={(e) => up({ note: e.currentTarget.value })} /></Field>
      </div>
    </div>
  </Sheet>;
}

/** Bulk edit: only the fields filled in are changed on every selected product. */
const CLEAR: [string, string][] = [["cat", "Category"], ["hsn", "HSN"], ["cost", "Our cost"], ["px", "Shop prices (back to MRP)"], ["photo", "Photo"], ["note", "Notes"]];

function Bulk({ ids, close }: { ids: string[]; close: (done: boolean) => void }) {
  const [c, setC] = useState(""), [mrp, setMrp] = useState(""), [gst, setGst] = useState(""), [hsn, setHsn] = useState(""), [off, setOff] = useState(""), [px, setPx] = useState<Record<string, string>>({}), [clr, setClr] = useState<string[]>([]);
  const save = () => {
    addCat(c);
    rtProductsSig.value = rtProductsSig.value.map((p) => {
      if (!ids.includes(p.id)) return p;
      const x: RtProduct = { ...p, px: { ...p.px } };
      if (c.trim()) x.cat = c.trim();
      if (n(mrp)) x.mrp = n(mrp)!;
      if (gst !== "") x.gst = Number(gst);
      if (hsn) x.hsn = hsn;
      if (off) x.off = off === "1";
      for (const k of clr) if (k === "px") x.px = {}; else delete (x as any)[k];
      for (const [s, v] of Object.entries(px)) { const k = n(v); if (k === 0 || v === "-") delete x.px![s]; else if (k) x.px![s] = k; }
      return x;
    });
    close(true);
  };
  return <Sheet wide onClose={() => close(false)} title={`Edit ${ids.length} products`} footer={<div class="flex gap-2 items-center w-full"><span class="t-meta flex-1">Blank fields stay as they are.</span><Button onClick={save}>Apply to {ids.length}</Button></div>}>
    <div class="grid grid-cols-2 gap-2">
      <Field label="Category"><CatPick v={c} on={setC} /></Field>
      <Field label="Price (MRP ₹)"><input class={inputCls + " h-10"} inputMode="numeric" value={mrp} onInput={(e) => setMrp(e.currentTarget.value)} /></Field>
      <Field label="HSN"><HsnPick v={hsn} on={setHsn} /></Field>
      <Field label="GST %"><select class={inputCls + " h-10"} value={gst} onChange={(e) => setGst(e.currentTarget.value)}><option value="">No change</option>{GST.map((g) => <option key={g} value={g}>{g}%</option>)}</select></Field>
      <Field label="Status"><select class={inputCls + " h-10"} value={off} onChange={(e) => setOff(e.currentTarget.value)}><option value="">No change</option><option value="0">In use</option><option value="1">Stopped</option></select></Field>
    </div>
    {rtShopsSig.value.length > 0 && <fieldset class="flex flex-col gap-2 mt-3"><legend class="text-[11px] font-medium text-c3 mb-1">Price in each shop (0 = back to MRP)</legend>
      {rtShopsSig.value.map((s) => <label key={s.id} class="flex items-center gap-2 text-[13px]"><span class="flex-1 truncate">{s.name}</span>
        <input class={inputCls + " h-10 !w-28"} inputMode="numeric" placeholder="No change" value={px[s.id] ?? ""} onInput={(e) => setPx({ ...px, [s.id]: e.currentTarget.value })} /></label>)}</fieldset>}
    <fieldset class="flex flex-wrap gap-x-4 gap-y-2 mt-3"><legend class="text-[11px] font-medium text-c3 mb-1">Remove from the selected products</legend>
      {CLEAR.map(([k, l]) => <label key={k} class="flex items-center gap-2 text-[13px] cursor-pointer"><input type="checkbox" checked={clr.includes(k)} onChange={() => setClr(clr.includes(k) ? clr.filter((x) => x !== k) : [...clr, k])} />{l}</label>)}</fieldset>
  </Sheet>;
}
