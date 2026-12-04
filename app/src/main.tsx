import { render } from "preact";
import { App } from "./app";
import "./styles.css";
import "./ui/paste";
import "./ui/inputs";

/* iOS home-screen app: 100% / innerHeight can come up short by the status-bar inset, leaving a dead band under the dock.
   Size the app to the whole screen there instead (the dock already pads for the home indicator). */
if ((navigator as { standalone?: boolean }).standalone) {
  const fit = () => {
    const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height);
    const [w, h] = innerWidth > innerHeight ? [long, short] : [short, long];
    // only when the window fills the screen (not iPad split view), and never taller than the gap it fixes
    const full = Math.abs(innerWidth - w) < 2 && h - innerHeight < 80 ? h : innerHeight;
    document.documentElement.style.setProperty("--app-h", `${Math.max(innerHeight, full)}px`);
  };
  fit();
  addEventListener("resize", fit);
  addEventListener("orientationchange", () => setTimeout(fit, 300));
}
/* loaded right after first paint: keeps the entry chunk inside its size budget */
addEventListener("DOMContentLoaded", () => void import("./ui/zoom-lock"), { once: true });

if (import.meta.env.MODE === "artifact") await import("./data/demo");

render(<App />, document.getElementById("app")!);

if (import.meta.env.PROD && import.meta.env.MODE !== "artifact" && "serviceWorker" in navigator && location.protocol !== "file:")
{
  // Opened on its own (phone): this page runs updates. Inside the NexOp shell (computer/tablet) the shell does it.
  if (window.top === window) addEventListener("load", async () => {
    const r = await navigator.serviceWorker.register("./sw.js").catch(() => null); if (!r) return;
    const had = !!navigator.serviceWorker.controller;
    // a new version switches in as soon as nobody is mid-task (no window/form open, not typing), so every device matches within minutes
    const busy = () => !!document.querySelector("[aria-modal]") || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");
    let t = 0;
    const take = () => { const w = r.waiting; if (!w || !had) return; clearInterval(t); const go = () => { if (!busy()) { clearInterval(t); w.postMessage("SKIP_WAITING"); } }; go(); t = setInterval(go, 10000) as any; };
    r.addEventListener("updatefound", () => r.installing?.addEventListener("statechange", take));
    take();
    let done = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !done) { done = true; location.reload(); } });
    setInterval(() => r.update().catch(() => {}), 2 * 60 * 1000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); });
  });
}

/* Cloud sync loads after first paint and only when configured. */
if (import.meta.env.VITE_SUPABASE_URL && import.meta.env.MODE !== "artifact")
  addEventListener("load", () => import("./data/sync").then((m) => m.initSync()), { once: true });
