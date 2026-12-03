/* Nexder · Shop products (owner only): what we keep in shops, with a price per shop, cost, HSN and GST. */
import { useState } from "preact/hooks";
import { navigate } from "../router";
import { inr, me, shrinkImage, uid } from "../data";
import { putProduct, rtCatsSig, rtProductsSig, rtShopsSig, type RtProduct } from "../data/retail";
import { Button, Empty, Field, inputCls, Page, Sheet } from "../ui";

export default function RetailProducts() {
  const [q, setQ] = useState(""), [cat, setCat] = useState(""), [ed, setEd] = useState<RtProduct | null>(null);
  if (me.value?.role !== "owner") return <Page narrow title="Shop products"><Empty title="Only the owner can open this page" /></Page>;
  const list = rtProductsSig.value.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) && (!cat || p.cat === cat)).sort((a, b) => a.name.localeCompare(b.name));
  const blank = (): RtProduct => ({ id: uid(), name: "", mrp: 0, cat: cat || undefined });
  return (
    <Page narrow title="Shop products" sub="Designs we keep in shops. A shop price applies to all its pieces, old ones too." actions={<><Button variant="ghost" onClick={() => navigate("/nexder")}>Nexder</Button><Button onClick={() => setEd(blank())}>Add product</Button></>}>
      <div class="flex gap-2">
        <input class={inputCls + " h-10 flex-1"} placeholder="Search" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        <select class={inputCls + " h-10 !w-40"} value={cat} onChange={(e) => setCat(e.currentTarget.value)}><option value="">All categories</option>{rtCatsSig.value.map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      {!list.length ? <Empty title="No products" /> : <div class="listbox flex flex-col">{list.map((p) => (
        <button key={p.id} class="flex items-center gap-3 p-3 text-left border-t border-line first:border-0 cursor-pointer" onClick={() => setEd(p)}>
          {p.photo ? <img src={p.photo} alt="" class="w-10 h-10 rounded-lg object-cover" /> : <span class="w-10 h-10 rounded-lg bg-c1" />}
          <span class="flex-1 min-w-0"><b class="block truncate">{p.name}</b><span class="t-meta">{p.cat ?? "No category"}{p.off ? " · stopped" : ""}</span></span>
          <span class="num">{inr(p.mrp)}</span>
        </button>))}</div>}
      {ed && <Editor p={ed} close={() => setEd(null)} />}
    </Page>
  );
}

function Editor({ p, close }: { p: RtProduct; close: () => void }) {
  const [f, setF] = useState(p);
  const up = (x: Partial<RtProduct>) => setF({ ...f, ...x });
  const n = (v: string) => (v === "" ? undefined : Math.max(0, Number(v) || 0));
  const err = !f.name.trim() ? "Enter a name" : !(f.mrp > 0) ? "Enter the price" : "";
  return <Sheet full onClose={close} title={p.name ? "Edit product" : "Add product"} footer={<div class="flex gap-2 items-center w-full"><span class="text-red text-[12px] flex-1">{err}</span><Button disabled={!!err} onClick={() => { putProduct({ ...f, name: f.name.trim() }); close(); }}>Save</Button></div>}>
    <div class="flex flex-col gap-3">
      <label tabIndex={0} title="Click to choose, or paste a picture (Ctrl/⌘+V)" class="flex items-center gap-3 cursor-pointer text-[13px] rounded-lg focus:outline focus:outline-2 focus:outline-accent"
        onPaste={async (e) => { const file = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/")); if (file) { e.preventDefault(); e.stopPropagation(); up({ photo: await shrinkImage(file, 256, 0.8) }); } }}>
        {f.photo ? <img src={f.photo} alt="" class="w-16 h-16 rounded-lg object-cover" /> : <span class="w-16 h-16 rounded-lg bg-c1 grid place-items-center text-c3 text-[10px] text-center">Paste or tap</span>}
        <span class="underline">{f.photo ? "Change photo" : "Add photo"}</span><span class="t-meta">or paste</span>
        <input type="file" accept="image/*" class="hidden" onChange={async (e) => { const file = e.currentTarget.files?.[0]; if (file) up({ photo: await shrinkImage(file, 256, 0.8) }); }} /></label>
      <Field label="Name"><input class={inputCls + " h-10"} value={f.name} onInput={(e) => up({ name: e.currentTarget.value })} /></Field>
      <Field label="Category"><input class={inputCls + " h-10"} list="rt-cats" value={f.cat ?? ""} onInput={(e) => up({ cat: e.currentTarget.value || undefined })} onBlur={() => { const c = f.cat?.trim(); if (c && !rtCatsSig.value.includes(c)) rtCatsSig.value = [...rtCatsSig.value, c].sort(); }} />
        <datalist id="rt-cats">{rtCatsSig.value.map((c) => <option key={c} value={c} />)}</datalist></Field>
      <div class="grid grid-cols-2 gap-2">
        <Field label="Price (MRP ₹)"><input class={inputCls + " h-10"} inputMode="numeric" value={f.mrp || ""} onInput={(e) => up({ mrp: n(e.currentTarget.value) ?? 0 })} /></Field>
        <Field label="Our cost (₹)"><input class={inputCls + " h-10"} inputMode="numeric" value={f.cost ?? ""} onInput={(e) => up({ cost: n(e.currentTarget.value) })} /></Field>
        <Field label="HSN"><input class={inputCls + " h-10"} value={f.hsn ?? ""} onInput={(e) => up({ hsn: e.currentTarget.value })} /></Field>
        <Field label="GST %"><select class={inputCls + " h-10"} value={f.gst ?? ""} onChange={(e) => up({ gst: n(e.currentTarget.value) })}><option value="">—</option>{[0, 5, 12, 18, 28].map((g) => <option key={g} value={g}>{g}%</option>)}</select></Field>
      </div>
      {rtShopsSig.value.length > 0 && <fieldset class="flex flex-col gap-2"><legend class="text-[11px] font-medium text-c3 mb-1">Price in each shop (blank = {inr(f.mrp)})</legend>
        {rtShopsSig.value.map((s) => <label key={s.id} class="flex items-center gap-2 text-[13px]"><span class="flex-1 truncate">{s.name}</span>
          <input class={inputCls + " h-10 !w-28"} inputMode="numeric" value={f.px?.[s.id] ?? ""} onInput={(e) => { const v = n(e.currentTarget.value), px = { ...f.px }; if (v) px[s.id] = v; else delete px[s.id]; up({ px }); }} /></label>)}</fieldset>}
      <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={!!f.off} onChange={(e) => up({ off: e.currentTarget.checked })} />Stopped (not added to shops any more)</label>
      <Field label="Notes"><textarea class={inputCls + " h-20 py-2"} value={f.note ?? ""} onInput={(e) => up({ note: e.currentTarget.value })} /></Field>
    </div>
  </Sheet>;
}
