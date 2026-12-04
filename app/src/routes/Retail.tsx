/* Shop Retail: shops that hold our products on sale-or-return. Count what is left, the rest is worked out. Plain words for shop staff. */
import { useState } from "preact/hooks";
import { navigate } from "../router";
import { bizSig } from "../data/biz";
import { can, inr, me, shortDate, shrinkImage, today, uid } from "../data";
import {
  gstinOk, newShop, rtLogSig, ourShare, OUR_STATE, priceIn, putShop, rtProduct, rtProductsSig, rtShopsSig, saveVisit, shelfPieces, shelfValue, soldOf, soldValue, addValue, toCollect, totals,
  type RtReg, type RtRow, type RtShop, type RtVisit,
} from "../data/retail";
import { ask, Button, Empty, Field, inputCls, KV, Page, Section, Sheet, SubTabs } from "../ui";

const ST = ["Shop to check", "Shop said OK", "Slip signed"];
const byName = (a: string, b: string) => (rtProduct(a)?.name ?? "").localeCompare(rtProduct(b)?.name ?? "");
const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));

function Thumb({ src, name, size = 40 }: { src?: string; name: string; size?: number }) {
  return src ? <img src={src} alt="" width={size} height={size} class="rounded-lg object-cover shrink-0" style={{ width: size, height: size }} />
    : <span aria-hidden="true" class="rounded-lg bg-c1 grid place-items-center text-c3 font-semibold shrink-0" style={{ width: size, height: size }}>{name.slice(0, 1).toUpperCase()}</span>;
}

export default function Retail() {
  const [tab, setTab] = useState<"shops" | "designs">("shops");
  const [openId, setOpenId] = useState<string | null>(null);
  const [edit, setEdit] = useState<RtShop | null>(null);
  const [q, setQ] = useState("");
  const write = can("retail", "full");
  const shops = rtShopsSig.value.filter((s) => (s.name + " " + s.area).toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  const open = rtShopsSig.value.find((s) => s.id === openId);
  if (open) return <ShopPage s={open} back={() => setOpenId(null)} onEdit={() => setEdit(open)} write={write} editing={edit} closeEdit={() => setEdit(null)} />;
  return (
    <Page narrow title="Shop Retail" sub="Our products kept in shops. At each visit, count what is left; sold and money are worked out."
      actions={write && <>{me.value?.role === "owner" && <Button variant="outline" onClick={() => navigate("/nexder/shops")}>Products</Button>}<Button onClick={() => setEdit(newShop())}>Add shop</Button></>}>
      <SubTabs value={tab} onChange={setTab} items={[["shops", "Shops"], ["designs", "Where designs are"]]} />
      {tab === "shops" ? <>
        <input class={inputCls + " h-10"} placeholder="Search shops" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        {!shops.length ? <Empty title="No shops yet" action={write && <Button onClick={() => setEdit(newShop())}>Add shop</Button>} /> :
          <div class="listbox flex flex-col">
            {shops.map((s) => { const due = toCollect(s); return (
              <button key={s.id} class="flex items-center gap-3 p-3 text-left border-t border-line first:border-0 cursor-pointer" onClick={() => setOpenId(s.id)}>
                <Thumb src={s.logo} name={s.name} />
                <span class="min-w-0 flex-1"><b class="block truncate">{s.name}</b><span class="t-meta">{s.area} · {shelfPieces(s)} pieces · {inr(shelfValue(s))}</span></span>
                {due > 0.5 && <span class="text-[12px] font-semibold num">{inr(due)}</span>}
              </button>); })}
          </div>}
      </> : <Where />}
      {edit && <ProfileSheet s={edit} close={() => setEdit(null)} />}
    </Page>
  );
}

/** Owner view: which shop holds which design, to plan rotation. */
function Where() {
  const shops = rtShopsSig.value;
  const ids = [...new Set(shops.flatMap((s) => Object.keys(s.shelf)))].sort(byName);
  if (!ids.length) return <Empty title="No pieces in any shop yet" />;
  return <div class="listbox flex flex-col">{ids.map((id) => { const p = rtProduct(id); const at = shops.filter((s) => s.shelf[id]); return (
    <details key={id} class="border-t border-line first:border-0">
      <summary class="flex items-center gap-3 p-3 cursor-pointer"><Thumb src={p?.photo} name={p?.name ?? "?"} size={32} /><span class="flex-1 min-w-0 truncate">{p?.name ?? "Removed design"}</span><span class="t-meta num">{at.reduce((t, s) => t + s.shelf[id], 0)} in {at.length} shop{at.length > 1 ? "s" : ""}</span></summary>
      <div class="px-3 pb-3">{at.map((s) => <KV key={s.id} label={s.name} value={`${s.shelf[id]} pcs`} />)}</div>
    </details>); })}</div>;
}

function ShopPage({ s, back, onEdit, write, editing, closeEdit }: { s: RtShop; back: () => void; onEdit: () => void; write: boolean; editing: RtShop | null; closeEdit: () => void }) {
  const [tab, setTab] = useState<"shelf" | "visits" | "money" | "log">("shelf");
  const [visit, setVisit] = useState(false);
  const [pay, setPay] = useState(false);
  const t = totals(s), ids = Object.keys(s.shelf).sort(byName);
  return (
    <Page narrow title={s.name} sub={`${s.area} · shop keeps ${s.margin}%`}
      actions={<><Button variant="ghost" onClick={back}>All shops</Button>{write && <><Button variant="outline" onClick={onEdit}>Profile</Button><Button onClick={() => setVisit(true)}>New visit</Button></>}</>}>
      <div class="grid grid-cols-2 gap-2">
        <KV label="On shelf" value={`${shelfPieces(s)} pcs`} /><KV label="Shelf value" value={inr(shelfValue(s))} strong />
        <KV label="Sold" value={`${t.sold} pcs`} /><KV label="Damaged" value={`${t.dmg} pcs`} />
      </div>
      <SubTabs value={tab} onChange={setTab} items={[["shelf", "On shelf"], ["visits", "Visits"], ["money", "Money"], ["log", "Shop activity"]]} />
      {tab === "shelf" && (ids.length ? <div class="listbox flex flex-col">{ids.map((id) => { const p = rtProduct(id); return (
        <div key={id} class="flex items-center gap-3 p-3 border-t border-line first:border-0"><Thumb src={p?.photo} name={p?.name ?? "?"} />
          <span class="flex-1 min-w-0"><b class="block truncate">{p?.name ?? "Removed design"}</b><span class="t-meta">{inr(priceIn(s, id))} each</span></span>
          <span class="num text-right"><b>{s.shelf[id]}</b><span class="t-meta block">{inr(s.shelf[id] * priceIn(s, id))}</span></span></div>); })}</div>
        : <Empty title="Nothing on the shelf yet" action={write && <Button onClick={() => setVisit(true)}>First visit</Button>} />)}
      {tab === "visits" && (s.visits.length ? s.visits.map((v) => <VisitCard key={v.id} s={s} v={v} write={write} />) : <Empty title="No visits yet" />)}
      {tab === "money" && <Money s={s} write={write} onPay={() => setPay(true)} />}
      {tab === "log" && <ShopLog s={s} />}
      {visit && <VisitSheet s={s} close={() => setVisit(false)} />}
      {pay && <PaySheet s={s} close={() => setPay(false)} />}
      {editing && <ProfileSheet s={editing} close={closeEdit} />}
    </Page>
  );
}

function VisitCard({ s, v, write }: { s: RtShop; v: RtVisit; write: boolean }) {
  const set = (p: Partial<RtVisit>) => putShop({ ...s, visits: s.visits.map((x) => (x.id === v.id ? { ...x, ...p } : x)) });
  // the shop's own answer from its login; a later OK after a problem counts
  const said = rtLogSig.value.filter((l) => l.shop === s.id && l.visit === v.id && l.ev !== "opened").sort((a, b) => b.at.localeCompare(a.at))[0];
  const st = v.st === 0 && said?.ev === "ok" ? 1 : v.st;
  return (
    <details class="listbox p-3">
      <summary class="flex items-center gap-2 cursor-pointer"><b class="flex-1">{shortDate(v.d)}</b><span class="t-meta">{ST[st]}</span><span class="num font-semibold">{inr(soldValue(v))}</span></summary>
      <div class="mt-2 flex flex-col">
        {[...v.rows].sort((a, b) => byName(a.p, b.p)).map((r) => (
          <div key={r.p} class="py-2 border-t border-line text-[13px]">
            <b>{rtProduct(r.p)?.name ?? "Removed design"}</b> <span class="t-meta">{inr(r.mrp)}</span>
            <div class="t-meta num">Was {r.was} · left {r.left} · sold {soldOf(r)}{r.dmg ? ` · damaged ${r.dmg}` : ""}{r.back ? ` · taken back ${r.back}` : ""}{r.add ? ` · new ${r.add}` : ""}</div>
          </div>))}
        <KV label="Sold value" value={inr(soldValue(v))} /><KV label="New stock value" value={inr(addValue(v))} />
        {v.note && <p class="t-meta">Shop's note: {v.note}</p>}
        {said && <p class="t-meta">{said.at} · shop login: {said.ev === "ok" ? "count is OK" : `problem — ${said.note ?? ""}`}</p>}
        <div class="flex flex-wrap gap-2 mt-2">
          {addValue(v) > 0 && <Button variant="outline" onClick={() => challan(s, v)}>Delivery slip PDF</Button>}
          {write && st === 0 && <Button variant="outline" onClick={async () => { if (await ask("Has the shop checked the count and agreed?", { ok: "Shop said OK" })) set({ st: 1 }); }}>Shop said OK</Button>}
          {write && st === 1 && <Button onClick={() => { const who = prompt("Who signed for the shop?"); if (who) set({ st: 2, signedBy: who }); }}>Slip signed</Button>}
          {write && st < 2 && <Button variant="ghost" onClick={() => { const n = prompt("What does the shop say is wrong?", v.note ?? ""); if (n !== null) set({ note: n, st: 0 }); }}>Shop flagged a problem</Button>}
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
    {write && <Button onClick={onPay}>Payment received</Button>}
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

type Row = Omit<RtRow, "mrp">;
/** Three steps: count what is left → add pieces → check and save. */
function VisitSheet({ s, close }: { s: RtShop; close: () => void }) {
  const [step, setStep] = useState(0), [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>(() => Object.keys(s.shelf).sort(byName).map((p) => ({ p, was: s.shelf[p], left: s.shelf[p], dmg: 0, back: 0, add: 0 })));
  const set = (p: string, k: keyof Row, v: number) => setRows((rs) => rs.some((r) => r.p === p) ? rs.map((r) => (r.p === p ? { ...r, [k]: v } : r)) : [...rs, { p, was: 0, left: 0, dmg: 0, back: 0, add: 0, [k]: v }]);
  const bad = rows.find((r) => r.left + r.dmg + r.back > r.was);
  const match = (id: string) => (rtProduct(id)?.name ?? "").toLowerCase().includes(q.toLowerCase());
  const cell = (r: Row, k: keyof Row, label: string) => <Field label={label}><input class={inputCls + " h-10 text-center"} inputMode="numeric" value={r[k] as number} onFocus={(e) => e.currentTarget.select()} onInput={(e) => set(r.p, k, num(e.currentTarget.value))} /></Field>;
  const priced = rows.map((r) => ({ ...r, mrp: priceIn(s, r.p) }));
  const sum = { id: "", d: today(), st: 0 as const, rows: priced };
  const foot = <div class="flex gap-2 w-full">{step > 0 && <Button variant="outline" onClick={() => setStep(step - 1)}>Back</Button>}<span class="flex-1" />
    {step < 2 ? <Button disabled={!!bad} onClick={() => { setQ(""); setStep(step + 1); }}>Next</Button> : <Button onClick={() => { saveVisit(s, rows); close(); }}>Save visit</Button>}</div>;
  return (
    <Sheet full onClose={close} title={["1. Count what is left", "2. Add pieces", "3. Check and save"][step]} footer={foot}>
      {step < 2 && <input class={inputCls + " h-10 mb-3"} placeholder="Search design" value={q} onInput={(e) => setQ(e.currentTarget.value)} />}
      {step === 0 && (rows.filter((r) => r.was).length ? rows.filter((r) => r.was && match(r.p)).map((r) => (
        <div key={r.p} class="py-3 border-t border-line">
          <div class="flex items-center gap-2"><Thumb src={rtProduct(r.p)?.photo} name={rtProduct(r.p)?.name ?? "?"} size={32} /><b class="flex-1 truncate">{rtProduct(r.p)?.name}</b><span class="t-meta">was {r.was}</span></div>
          <div class="grid grid-cols-3 gap-2 mt-2">{cell(r, "left", "Left on shelf")}{cell(r, "dmg", "Damaged")}{cell(r, "back", "Taking back")}</div>
          {r.left + r.dmg + r.back > r.was ? <p class="text-red text-[12px] mt-1">More than was there ({r.was})</p> : <p class="t-meta mt-1">Sold {soldOf({ ...r, mrp: 0 })}</p>}
        </div>)) : <p class="t-meta">New shop: nothing to count. Go to the next step to add pieces.</p>)}
      {step === 1 && rtProductsSig.value.filter((p) => !p.off && match(p.id)).sort((a, b) => a.name.localeCompare(b.name)).map((p) => { const r = rows.find((x) => x.p === p.id); return (
        <div key={p.id} class="flex items-center gap-3 py-2 border-t border-line"><Thumb src={p.photo} name={p.name} size={32} />
          <span class="flex-1 min-w-0"><b class="block truncate">{p.name}</b><span class="t-meta">{inr(priceIn(s, p.id))}{r?.was ? ` · ${r.left} left` : ""}</span></span>
          <input aria-label={`New pieces of ${p.name}`} class={inputCls + " h-10 w-20 text-center"} inputMode="numeric" placeholder="0" value={r?.add || ""} onInput={(e) => set(p.id, "add", num(e.currentTarget.value))} /></div>); })}
      {step === 2 && <div class="flex flex-col">
        <KV label="Sold" value={`${priced.reduce((t, r) => t + soldOf(r), 0)} pcs`} /><KV label="Sold value" value={inr(soldValue(sum))} strong />
        <KV label="Damaged (back to office)" value={`${rows.reduce((t, r) => t + r.dmg, 0)} pcs`} /><KV label="Taken back" value={`${rows.reduce((t, r) => t + r.back, 0)} pcs`} />
        <KV label="New pieces" value={`${rows.reduce((t, r) => t + r.add, 0)} pcs`} /><KV label="New stock value" value={inr(addValue(sum))} />
        <KV label="On shelf after" value={`${rows.reduce((t, r) => t + r.left + r.add, 0)} pcs`} />
        <p class="t-meta mt-2">Then ask the shop to check the count. The slip can be signed once they say OK.</p>
      </div>}
    </Sheet>
  );
}

const STATES: [string, string][] = [["24", "Gujarat"], ["27", "Maharashtra"], ["08", "Rajasthan"], ["23", "Madhya Pradesh"], ["07", "Delhi"], ["29", "Karnataka"], ["33", "Tamil Nadu"], ["36", "Telangana"], ["09", "Uttar Pradesh"], ["19", "West Bengal"], ["30", "Goa"], ["06", "Haryana"], ["03", "Punjab"], ["32", "Kerala"]];
function ProfileSheet({ s, close }: { s: RtShop; close: () => void }) {
  const [f, setF] = useState(s);
  const up = (p: Partial<RtShop>) => setF({ ...f, ...p });
  const g = (f.gst ?? "").toUpperCase();
  const err = !f.name.trim() ? "Enter the shop name" : f.margin < 0 || f.margin >= 100 ? "Margin must be 0–99%" : f.reg !== "Unregistered" && g && !gstinOk(g) ? "This GSTIN is not valid" : f.reg !== "Unregistered" && g && g.slice(0, 2) !== f.stc ? "GSTIN state does not match the state chosen" : "";
  const inp = (k: keyof RtShop, label: string, extra = {}) => <Field label={label}><input class={inputCls + " h-10"} value={(f[k] as string) ?? ""} onInput={(e) => up({ [k]: e.currentTarget.value })} {...extra} /></Field>;
  return <Sheet full onClose={close} title={s.name ? "Shop profile" : "Add shop"} footer={<div class="flex gap-2 items-center w-full"><span class="text-red text-[12px] flex-1">{err}</span><Button disabled={!!err} onClick={() => { putShop({ ...f, name: f.name.trim(), gst: f.reg === "Unregistered" ? "" : g }); close(); }}>Save</Button></div>}>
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
