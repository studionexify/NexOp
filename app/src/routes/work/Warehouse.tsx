/** Warehouse: finished pieces on the shelf. Every good print of a Client or Bulk order lands here; pieces leave by a move to another order, a write-off, or when their own order ships. */
import { useState } from "preact/hooks";
import { ask, Button, Pick, Section, Sheet } from "../../ui";
import { Thumb } from "../../ui/media";
import { lineProgress, log, me, ordersSig, vOrders, patchOrder, shortDate, TYPE_LABEL, uid, warehouse, whMovesSig, type Order, type WhLine } from "../../data";
import { WorkShell } from "./shared";

const chip = "inline-flex items-center rounded-full px-2 h-5 text-[11px] font-semibold whitespace-nowrap";
const OFF = "__off", NEW = "__new";
type View = "All" | "Free" | "Reserved";
const split = (l: WhLine) => <span class="inline-flex gap-1">{l.reserved > 0 && <span class={`${chip} bg-c1 text-c3`}>{l.reserved} reserved</span>}{l.free > 0 && <span class={`${chip} bg-grn-bg text-grn`}>{l.free} free</span>}</span>;

export const stockNow = () => warehouse(vOrders(), (o, i) => lineProgress(o, i).printed);

function MoveSheet({ l, onClose }: { l: WhLine; onClose: () => void }) {
  const [qty, setQty] = useState(l.free || l.onHand), [to, setTo] = useState(""), [line, setLine] = useState(""), [note, setNote] = useState("");
  const targets = vOrders().filter((o) => o.stage !== "archived" && o.no !== l.orderNo);
  const t = targets.find((o) => o.no === to), off = to === OFF, n = Math.floor(Number(qty) || 0);
  const ok = n > 0 && n <= l.onHand && (off ? !!note.trim() : !!t && !!line);
  const save = () => {
    let item = line;
    if (t && line === NEW) {
      const src = ordersSig.value.find((o) => o.no === l.orderNo)?.items.find((i) => i.name === l.item);
      item = t.items.some((i) => i.name === l.item) ? `${l.item} (stock)` : l.item;
      // the new line needs exactly what is moved in, so it prints nothing; in-house work is free
      patchOrder(t, { items: [...t.items, { name: item, material: l.material, colour: src?.colour ?? l.colour, colours: src?.colours, thumb: src?.thumb, img: src?.img, designId: src?.designId, sku: src?.sku, qty: n, price: t.type === "inhouse" ? 0 : src?.price ?? 0, cost: src?.cost ?? 0 }] });
    }
    whMovesSig.value = [{ id: uid(), at: new Date().toISOString(), by: me.value?.name, fromNo: l.orderNo, fromItem: l.item, qty: n, ...(t ? { toNo: t.no, toItem: item } : {}), ...(note.trim() ? { note: note.trim() } : {}) }, ...whMovesSig.value];
    log(off ? "Wrote off stock" : "Moved stock", `${n} × ${l.item} from ${l.orderNo} → ${t ? `${t.no} · ${item}` : `written off: ${note.trim()}`}`, "stock");
    onClose();
  };
  const inp = "h-10 w-full px-2.5 rounded-lg border border-line bg-c0 text-[14px]";
  return <Sheet onClose={onClose} title={`Move ${l.item}`} footer={<div class="flex gap-2 justify-end"><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!ok} onClick={save}>{off ? "Write off" : "Move"}</Button></div>}>
    <div class="grid gap-3 text-[13px]">
      <p class="t-meta">From {l.orderNo} · {l.customer || TYPE_LABEL[l.type]} · {l.onHand} on hand ({l.reserved} reserved for its order, {l.free} free)</p>
      <label class="grid gap-1">Pieces<input type="number" min={1} max={l.onHand} value={qty} onInput={(e) => setQty(Number((e.target as HTMLInputElement).value))} class={inp} /></label>
      {n > l.free && to && <p class="text-amb text-[12px]">{n - l.free} of these are reserved for {l.orderNo}; it will need them printed again (they show as pending on its Floor sheet).</p>}
      <label class="grid gap-1">To<select value={to} onChange={(e) => { setTo((e.target as HTMLSelectElement).value); setLine(""); }} class={inp}>
        <option value="">Choose an order…</option>
        <option value={OFF}>Write off (R&D, sample, gift, lost)</option>
        {targets.map((o) => <option key={o.id} value={o.no}>{o.no} · {o.customer || "—"} · {TYPE_LABEL[o.type]}</option>)}</select></label>
      {t && <label class="grid gap-1">Line<select value={line} onChange={(e) => setLine((e.target as HTMLSelectElement).value)} class={inp}>
        <option value="">Choose a line…</option>
        <option value={NEW}>+ Add as a new line ({n} pcs)</option>
        {t.items.map((i) => <option key={i.name} value={i.name}>{i.name} · needs {Math.max(0, i.qty - lineProgress(t, i).printed)}</option>)}</select></label>}
      {to && <label class="grid gap-1">{off ? "Reason" : "Note (optional)"}<input value={note} onInput={(e) => setNote((e.target as HTMLInputElement).value)} class={inp} /></label>}
    </div>
  </Sheet>;
}

export default function Warehouse() {
  const [view, setView] = useState<View>("All"), [q, setQ] = useState(""), [mv, setMv] = useState<WhLine | null>(null);
  const all = stockNow(), f = q.trim().toLowerCase();
  const rows = all.filter((l) => (view === "All" || (view === "Free" ? l.free > 0 : l.reserved > 0)) && (!f || `${l.item} ${l.orderNo} ${l.customer} ${l.colour} ${l.material}`.toLowerCase().includes(f)));
  const sum = (k: "onHand" | "reserved" | "free") => all.reduce((a, l) => a + l[k], 0);
  const moves = whMovesSig.value.slice(0, 50), byNo = (no?: string) => ordersSig.value.find((o: Order) => o.no === no);
  const undo = async (id: string) => { const m = whMovesSig.value.find((x) => x.id === id); if (!m || !(await ask(`Undo moving ${m.qty} × ${m.fromItem}? The pieces go back to ${m.fromNo}.`, { ok: "Undo move" }))) return;
    whMovesSig.value = whMovesSig.value.filter((x) => x.id !== id); log("Undid stock move", `${m.qty} × ${m.fromItem} back to ${m.fromNo}`, "stock"); };
  const kpi = (l: string, v: number, c = "") => <div><div class="text-[11px] text-c2">{l}</div><div class={`num text-[22px] font-semibold leading-tight ${c}`}>{v}</div></div>;
  return <WorkShell title="Warehouse" sub="Printed pieces on the shelf. Everything printed lands here and moves out from here.">
    <div class="flex flex-wrap gap-x-5 gap-y-2 mb-3">{kpi("Pieces on hand", sum("onHand"))}{kpi("Reserved for their order", sum("reserved"))}{kpi("Free to move", sum("free"), "text-grn")}</div>
    <div class="flex flex-wrap items-center gap-2 mb-3"><Pick value={view} on={setView} items={["All", "Free", "Reserved"] as View[]} />
      <input type="search" value={q} placeholder="Find item, order, colour" aria-label="Find stock" onInput={(e) => setQ((e.target as HTMLInputElement).value)} class="h-9 w-[18rem] max-w-full px-3 rounded-lg border border-line bg-c0 text-[13px]" /></div>
    <Section title="Stock" note={String(rows.length)}>
      {!rows.length ? <p class="t-meta px-1">{all.length ? "Nothing matches." : "The warehouse is empty. Good pieces appear here as runs come off the printers."}</p>
        : <div class="overflow-x-auto"><table class="w-auto border-collapse text-[13px]">
          <thead><tr class="text-[11px] text-c2 uppercase text-left"><th class="px-1.5 py-1" /><th class="px-1.5">Item</th><th class="px-1.5 text-right max-md:hidden">On hand</th><th class="px-1.5 max-md:hidden">Reserved · free</th><th class="px-1.5 max-md:hidden" /></tr></thead>
          <tbody>{rows.map((l) => <tr key={`${l.orderNo}:${l.item}`} class="border-t border-line align-middle">
            <td class="px-1.5 py-1"><Thumb thumb={l.thumb} alt={l.item} /></td>
            <td class="px-1.5 max-w-[22rem]"><b class="block break-words">{l.item}</b><span class="t-meta block break-words">{l.orderNo} · {l.customer || "—"} · {TYPE_LABEL[l.type]} · {[l.material, l.colour].filter(Boolean).join(" · ")}</span>
              {/* phone: counts and Move sit under the item instead of in their own columns */}
              <span class="md:hidden mt-1 flex flex-wrap items-center gap-1.5"><b class="num">{l.onHand} on hand</b>{split(l)}<Button variant="outline" onClick={() => setMv(l)}>Move</Button></span></td>
            <td class="px-1.5 num font-semibold text-right max-md:hidden">{l.onHand}</td>
            <td class="px-1.5 max-md:hidden">{split(l)}</td>
            <td class="px-1.5 max-md:hidden"><Button variant="outline" onClick={() => setMv(l)}>Move</Button></td></tr>)}</tbody></table></div>}
    </Section>
    <Section title="Recent moves" note={String(whMovesSig.value.length)}>
      {!moves.length ? <p class="t-meta px-1">No moves yet.</p> : <div class="grid gap-1 justify-items-start">{moves.map((m) => <div key={m.id} class="rounded-lg border border-line px-2.5 py-1.5 flex flex-wrap items-center gap-x-2 text-[12.5px] max-w-full">
        <span class="num t-meta">{shortDate(m.at.slice(0, 10))}</span><b class="num">{m.qty} ×</b><span class="font-medium">{m.fromItem}</span>
        <span class="t-meta">{m.fromNo} → {m.toNo ? [m.toNo, byNo(m.toNo)?.customer || (byNo(m.toNo) && TYPE_LABEL[byNo(m.toNo)!.type]), m.toItem].filter(Boolean).join(" · ") : "written off"}{m.note ? ` · ${m.note}` : ""}{m.by ? ` · ${m.by}` : ""}</span>
        <button type="button" onClick={() => undo(m.id)} class="underline text-c3 cursor-pointer !min-h-0">Undo</button></div>)}</div>}
    </Section>
    {mv && <MoveSheet l={mv} onClose={() => setMv(null)} />}
  </WorkShell>;
}
