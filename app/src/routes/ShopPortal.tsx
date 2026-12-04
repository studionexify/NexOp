/* What a shop owner sees with their own login: their shelf, visits, delivery slips, money to pay. Read-only, apart from "count is OK / something is wrong". */
import { useEffect, useState } from "preact/hooks";
import { inr, shortDate } from "../data";
import { addValue, ourShare, soldOf, soldValue, toCollect, type RtLog, type RtShop } from "../data/retail";
import { cloudSignOut, shopRpc } from "../data/sync";
import { Button, Empty, KV, Page, SubTabs } from "../ui";
import { challan } from "./Retail";

type P = { id: string; name: string; photo?: string; hsn?: string; mrp: number };
type Data = { shop: RtShop; biz: { name: string; gstin?: string; address?: string }; products: P[]; log: RtLog[] } | null;

export default function ShopPortal() {
  const [d, setD] = useState<Data | undefined>(undefined), [err, setErr] = useState(""), [tab, setTab] = useState<"shelf" | "visits" | "money">("shelf");
  const load = () => shopRpc<Data>("shop_portal").then(setD, (e) => setErr(e.message));
  useEffect(() => { load(); shopRpc("shop_log", { ev: "opened" }).catch(() => {}); }, []);
  const answer = async (visit: string, ok: boolean) => {
    const note = ok ? null : prompt("What is wrong with the count?");
    if (!ok && !note) return;
    try { await shopRpc("shop_log", { ev: ok ? "ok" : "problem", visit, note }); await load(); } catch (e) { alert((e as Error).message); }
  };
  const out = <Button variant="outline" onClick={() => cloudSignOut()}>Sign out</Button>;
  if (err) return <Page narrow title="Your shop" actions={out}><Empty title={`Could not load: ${err}`} action={<Button onClick={() => { setErr(""); load(); }}>Try again</Button>} /></Page>;
  if (d === undefined) return <Page narrow title="Your shop"><p class="t-meta">Loading…</p></Page>;
  if (!d) return <Page narrow title="Your shop" actions={out}><Empty title="Your shop is not set up yet. Please ask Studio Nexify." /></Page>;
  const s = d.shop, prod = (id: string) => d.products.find((p) => p.id === id), price = (id: string) => prod(id)?.mrp ?? 0;
  const ids = Object.keys(s.shelf).sort((a, b) => (prod(a)?.name ?? "").localeCompare(prod(b)?.name ?? ""));
  const said = (visit: string) => d.log.find((l) => l.visit === visit && l.ev !== "opened");
  return (
    <Page narrow title={s.name} sub="Studio Nexify products in your shop" actions={out}>
      <div class="grid grid-cols-2 gap-2">
        <KV label="On shelf" value={`${ids.reduce((t, id) => t + s.shelf[id], 0)} pcs`} />
        <KV label="Shelf value" value={inr(ids.reduce((t, id) => t + s.shelf[id] * price(id), 0))} strong />
      </div>
      <SubTabs value={tab} onChange={setTab} items={[["shelf", "On shelf"], ["visits", "Visits"], ["money", "Money"]]} />
      {tab === "shelf" && (ids.length ? <div class="listbox flex flex-col">{ids.map((id) => { const p = prod(id); return (
        <div key={id} class="flex items-center gap-3 p-3 border-t border-line first:border-0">
          {p?.photo ? <img src={p.photo} alt="" class="w-10 h-10 rounded-lg object-cover" /> : <span class="w-10 h-10 rounded-lg bg-c1" />}
          <span class="flex-1 min-w-0"><b class="block truncate">{p?.name}</b><span class="t-meta">{inr(price(id))} each</span></span>
          <b class="num">{s.shelf[id]}</b></div>); })}</div> : <Empty title="Nothing on the shelf" />)}
      {tab === "visits" && (s.visits.length ? s.visits.map((v) => { const a = said(v.id); return (
        <details key={v.id} class="listbox p-3">
          <summary class="flex gap-2 cursor-pointer"><b class="flex-1">{shortDate(v.d)}</b><span class="num">{inr(soldValue(v))}</span></summary>
          {v.rows.map((r) => <div key={r.p} class="py-2 border-t border-line text-[13px]"><b>{prod(r.p)?.name}</b> <span class="t-meta">{inr(r.mrp)}</span>
            <div class="t-meta num">Was {r.was} · left {r.left} · sold {soldOf(r)}{r.dmg ? ` · damaged ${r.dmg}` : ""}{r.back ? ` · taken back ${r.back}` : ""}{r.add ? ` · new ${r.add}` : ""}</div></div>)}
          <KV label="Sold value" value={inr(soldValue(v))} /><KV label="New stock value" value={inr(addValue(v))} />
          {a && <p class="t-meta mt-1">You said: {a.ev === "ok" ? "count is OK" : `problem — ${a.note ?? ""}`} ({a.at})</p>}
          <div class="flex flex-wrap gap-2 mt-2">
            {addValue(v) > 0 && <Button variant="outline" onClick={() => challan(s, v, prod, d.biz)}>Delivery slip PDF</Button>}
            {v.st < 2 && <><Button onClick={() => answer(v.id, true)}>Count is OK</Button><Button variant="ghost" onClick={() => answer(v.id, false)}>Something is wrong</Button></>}
          </div>
        </details>); }) : <Empty title="No visits yet" />)}
      {tab === "money" && <div class="listbox p-3">
        <KV label="Sold, all visits" value={inr(s.visits.reduce((t, v) => t + soldValue(v), 0))} />
        <KV label={`You keep ${s.margin}%`} value={inr(s.visits.reduce((t, v) => t + soldValue(v) - ourShare(s, v), 0))} />
        <KV label="Paid" value={inr(s.pays.reduce((t, p) => t + p.a, 0))} />
        <KV label="To pay Studio Nexify" value={inr(toCollect(s))} strong />
      </div>}
    </Page>
  );
}
