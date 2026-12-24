import { lazy, navigate, path } from "./router";
import { can, isExternal, me, mediaUnsaved, moduleOf, sessionSig, usersSig } from "./data";
import { Frame } from "./frame/Frame";
import { Empty, Page } from "./ui";
import { cloudEnabled, cloudUser, rejectedWrites, staleTaken, syncState } from "./data/sync";
import { signal } from "@preact/signals";
import { storageFailed } from "./data/store";

/* Never leave a blank screen: if the cloud check hangs (bad network), show sign-in after 5 s. */
const slowCheck = signal(false);
if (cloudEnabled) setTimeout(() => (slowCheck.value = true), 5000);
import { SignIn } from "./frame/SignIn";
import { OwnerSetup } from "./frame/OwnerSetup";
import { LocalSignIn } from "./frame/LocalSignIn";

const L = <T extends Record<string, any>>(load: () => Promise<T>, name: keyof T) => lazy(() => load().then((m) => m[name]));
const D = (load: () => Promise<{ default: any }>) => lazy(() => load().then((m) => m.default));
const work = () => import("./routes/work/Stages");
const ws = () => import("./routes/Workshop");
const calc = () => import("./routes/Calculator");
const mauny = () => import("./routes/Mauny");
const rec = () => import("./routes/work/Records");
const invp = () => import("./routes/work/InvoicePage");
const g = () => import("./routes/Global");

const routes: [string, any][] = [
  ["/", D(() => import("./routes/Dashboard"))],
  ["/more", D(() => import("./routes/More"))],
  ["/work", D(() => import("./routes/work/Overview"))],
  ["/work/b2b", L(() => import("./routes/work/Overview"), "BulkB2B")],
  ["/work/inhouse", L(() => import("./routes/work/Overview"), "InHouse")],
  ["/work/orders", D(() => import("./routes/work/Orders"))],
  ["/work/production", L(work, "Production")],
  ["/work/qc", L(work, "QC")],
  ["/work/packing", L(work, "Packing")],
  ["/work/shipping", L(rec, "Shipping")],
  ["/work/archive", L(work, "Archive")],
  ["/work/invoice", L(invp, "Invoice")],
  ["/work/clients", L(rec, "Clients")],
  ["/quotation", L(() => import("./routes/Quotation"), "Quotation")],
  ["/work/quotes", L(() => import("./routes/Quotation"), "Quotation")], // old link
  ["/work/documents", L(rec, "Documents")],
  ["/workshop/parts", L(ws, "Parts")],
  ["/workshop/movements", L(ws, "Movements")],
  ["/workshop/audit", L(() => import("./routes/Audit"), "StockAudit")],
  ["/workshop/consumption", L(ws, "ConsumptionLog")],
  ["/workshop/prices", L(ws, "Prices")],
  ["/calculator/settings", L(calc, "PricingSettings")],
  ["/settings/integrations", L(g, "SettingsPage")],
  ["/settings/rates", L(g, "SettingsPage")],
  ["/alerts", L(g, "Alerts")],
  ["/work/bulk", D(() => import("./routes/work/Bulk"))],
  ["/work/failures", D(() => import("./routes/work/Failures"))],
  ["/work/warehouse", D(() => import("./routes/work/Warehouse"))],
  ["/workshop", L(ws, "Filament")],
  ["/workshop/printers", L(ws, "Printers")],
  ["/workshop/filament", L(ws, "Filament")], // old link
  ["/workshop/packing", L(ws, "PackStock")],
  ["/nexder", D(() => import("./routes/Nexder"))],
  ["/retail", D(() => import("./routes/Retail"))],
  ["/calculator", L(() => import("./routes/NexcalSkin"), "NexcalFdm")],
  ["/calculator/nexres", L(() => import("./routes/NexcalSkin"), "NexcalResin")],
  ["/mauny", L(() => import("./routes/MaunyHome"), "MaunyHome")],
  ["/mauny/daybook", L(mauny, "DayBook")],
  ["/mauny/purchases", L(mauny, "Purchases")],
  ["/mauny/finance", L(mauny, "Finance")],
  ["/mauny/goals", L(mauny, "Goals")],
  ["/mauny/accounts", L(mauny, "Accounts")],
  ["/mauny/books", L(mauny, "Books")],
  ["/mauny/gst", L(mauny, "Gst")],
  ["/mauny/reports", L(mauny, "Reports")],
  ["/todo", L(() => import("./routes/Todo"), "Todo")],
  ["/logs", L(g, "Logs")],
  ["/bin", L(g, "Bin")],
  ["/settings", L(g, "SettingsPage")],
  ["/settings/users", L(g, "SettingsPage")],
  ["/settings/business", L(g, "SettingsPage")],
];

const ShopPortal = D(() => import("./routes/ShopPortal"));

function NotFound() {
  return <Page title="Not found"><Empty title="This page doesn't exist" action={<a class="underline" href="/">Go home</a>} /></Page>;
}

const table = new Map(routes);

const SearchPage = L(g, "Search");
function NoAccess() {
  return <Page title="No access"><Empty title="Your role can't open this page" hint="Ask the owner to change your role in Settings → Users & roles." /></Page>;
}
export function App() {
  if (!cloudEnabled) {
    if (!usersSig.value.length) return <OwnerSetup />;
    if (!me.value) return <LocalSignIn />;
  }
  if (cloudEnabled) {
    const st = syncState.value;
    // A device that was signed in opens straight away from its local copy; the cloud check finishes in the background.
    if (cloudUser.value?.role === "shop") return <ShopPortal />;
    if (!me.value) return st === "signed-out" || st === "error" || slowCheck.value ? <SignIn /> : null;
  }
  if (!me.value) { const o = usersSig.value.find((u) => u.role === "owner"); if (o) sessionSig.value = { userId: o.id, at: Date.now() }; return null; }
  if (isExternal() && !path.value.startsWith("/mauny/gst") && path.value !== "/settings") { navigate("/mauny/gst"); return null; }
  const C = path.value === "/search" ? SearchPage : table.get(path.value) ?? NotFound;
  const ok = path.value === "/search" || path.value === "/settings" || can(moduleOf(path.value));
  return <Frame>{staleTaken.value.length > 0 && <div role="alert" class="bg-amb-bg text-amb text-sm px-3 py-2 flex items-center gap-3"><span class="min-w-0 flex-1">Someone changed the same record on another device first, so this device took the newer copy ({staleTaken.value.join(", ")}). Your attempted change is kept in the history — check it still says what you meant.</span><button type="button" class="underline cursor-pointer !min-h-0" onClick={() => (staleTaken.value = [])}>Dismiss</button></div>}{rejectedWrites.value.length > 0 && <div role="alert" class="bg-amb-bg text-amb text-sm px-3 py-2">The server refused some changes your role is not allowed to make ({rejectedWrites.value.join(", ")}). They exist only on this device — ask the owner.</div>}{(storageFailed.value || mediaUnsaved.value) && <div role="alert" class="bg-red-bg text-red text-sm px-3 py-2 flex items-center gap-3"><span class="min-w-0 flex-1">This browser could not save your latest changes (storage full or blocked). Do not close this tab — export a backup, free space, or sign in so the cloud keeps them.</span><button type="button" class="underline cursor-pointer !min-h-0" onClick={() => import("./data/backup").then((b) => b.exportBackup())}>Export backup</button></div>}{ok ? <C key={path.value} /> : <NoAccess />}</Frame>;
}

/* Fetch a page's code the moment a finger/pointer lands on its link, ahead of the click. */
const warm = (e: Event) => { const a = (e.target as Element)?.closest?.("a[href^='/']"); if (a) (table.get(a.getAttribute("href")!.split("?")[0]) as any)?.preload?.(); };
document.addEventListener("pointerdown", warm, { passive: true });
document.addEventListener("pointerover", warm, { passive: true });

/* Warm the main sections once the browser is idle, so the first tap on a tab is instant. Skipped on data saver. */
const conn = (navigator as any).connection;
if (!conn?.saveData && !/2g/.test(conn?.effectiveType ?? "")) {
  const idle = (cb: () => void) => ((window as any).requestIdleCallback ? (window as any).requestIdleCallback(cb, { timeout: 4000 }) : setTimeout(cb, 2500));
  const queue = [() => import("./routes/Dashboard"), work, () => import("./routes/work/Orders"), mauny, calc, ws, g, rec];
  const next = () => { const f = queue.shift(); if (f) f().finally(() => idle(next)); };
  addEventListener("load", () => idle(next), { once: true });
}
