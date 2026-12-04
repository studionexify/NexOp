import { byAbc } from "../mock/types";
/** Identity & roles. Fixed studio accounts, no self sign-up. Phase 2 moves hashes and sessions to the server. */
import { computed } from "@preact/signals";
import { persisted } from "./store";

export type Role = "owner" | "partner" | "manager" | "operator" | "accountant" | "ca" | "shop";
export type Module = "dashboard" | "work" | "workshop" | "calculator" | "nexder" | "mauny" | "books" | "gst" | "todo" | "logs" | "bin" | "settings" | "alerts" | "reports" | "retail";
export type Level = "full" | "view" | "none";
export type User = { id: string; name: string; email: string; role: Role; pass: string; active: boolean; login: boolean; job: string; contact?: string; cloud?: boolean };

export const MATRIX: Record<Role, Partial<Record<Module, Level>>> = {
  owner: { retail: "full", dashboard: "full", work: "full", workshop: "full", calculator: "full", nexder: "full", mauny: "full", books: "full", gst: "full", todo: "full", logs: "full", bin: "full", settings: "full", alerts: "full", reports: "full" },
  partner: { retail: "full", dashboard: "full", work: "full", workshop: "full", calculator: "full", nexder: "full", mauny: "full", books: "full", gst: "full", todo: "full", logs: "full", bin: "full", settings: "full", alerts: "full", reports: "full" },
  manager: { retail: "full", dashboard: "full", work: "full", workshop: "full", calculator: "full", nexder: "full", mauny: "none", books: "none", gst: "none", todo: "full", logs: "view", bin: "full", settings: "none", alerts: "full" },
  operator: { dashboard: "view", work: "full", workshop: "full", calculator: "view", nexder: "view", mauny: "none", books: "none", gst: "none", todo: "full", logs: "none", bin: "full", settings: "none", alerts: "view" },
  accountant: { dashboard: "view", work: "view", workshop: "view", calculator: "view", nexder: "view", mauny: "full", books: "full", gst: "full", todo: "full", logs: "view", bin: "full", settings: "none", alerts: "view", reports: "full" },
  ca: { gst: "full", bin: "none" },
  /** a shop owner: sees only their own shop, in the shop portal */
  shop: {},
};
export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", partner: "Partner", manager: "Manager", operator: "Operator", accountant: "Accountant", ca: "CA (GST desk only)", shop: "Shop (own shop only)" };

const hash = (s: string) => { let h = 5381; for (const c of s) h = ((h << 5) + h + c.charCodeAt(0)) | 0; return "h" + (h >>> 0).toString(36); };
export const usersSig = persisted<User[]>("users", []);
if (usersSig.value.some((u) => u.login === undefined)) usersSig.value = usersSig.value.map((u) => ({ ...u, login: u.login ?? true, job: u.job ?? "" }));
/** The floor roster: everyone active except external roles — fills every "who did this?" picker. */
export const teamNames = () => usersSig.value.filter((u) => u.active && u.role !== "ca").map((u) => u.name).sort(byAbc);
export const sessionSig = persisted<{ userId: string; at: number } | null>("session", null);
const attempts = persisted<{ n: number; until: number }>("loginAttempts", { n: 0, until: 0 });
/** First run on this computer: any logins left over from earlier versions (the built-in owner, old users, old session) are deleted once, then the owner creates the first account. */
export const ownerSetupSig = persisted<boolean>("ownerSetup", false);
/** With the cloud configured, logins live in Supabase and the saved copy here is only a cache: never wipe it, or every start would sign the person out. */
export const cloudConfigured = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
if (!cloudConfigured && !ownerSetupSig.value) { usersSig.value = []; sessionSig.value = null; attempts.value = { n: 0, until: 0 }; }
export function createOwner(name: string, email: string, password: string, again: string): string | null {
  const n = name.trim(), e = email.trim().toLowerCase();
  if (n.length < 2) return "Enter your name";
  if (!/^\S+@\S+\.\S+$/.test(e)) return "Enter an email address (it is your login name)";
  if (password.length < 8) return "Use at least 8 characters for the password";
  if (password !== again) return "The two passwords are not the same";
  const owner: User = { id: crypto.randomUUID(), name: n, email: e, role: "owner", pass: hash(password), active: true, login: true, job: "Owner" };
  usersSig.value = [owner]; ownerSetupSig.value = true; sessionSig.value = { userId: owner.id, at: Date.now() }; return null;
}
export const me = computed(() => usersSig.value.find((u) => u.id === sessionSig.value?.userId && u.active) ?? null);

export function login(email: string, pass: string): string | null {
  if (Date.now() < attempts.value.until) return `Too many attempts — try again in ${Math.ceil((attempts.value.until - Date.now()) / 1000)} s`;
  const u = usersSig.value.find((x) => x.email.toLowerCase() === email.trim().toLowerCase() && x.active && x.login);
  if (!u || u.pass !== hash(pass)) { const n = attempts.value.n + 1; attempts.value = { n, until: n >= 5 ? Date.now() + 60000 : 0 }; return "Email or password is wrong"; }
  attempts.value = { n: 0, until: 0 }; sessionSig.value = { userId: u.id, at: Date.now() }; return null;
}
export const logout = () => (sessionSig.value = null);
export function changePassword(cur: string, next: string): string | null {
  const u = me.value; if (!u) return "Not signed in"; if (u.pass !== hash(cur)) return "Current password is wrong"; if (next.length < 8) return "Use at least 8 characters";
  usersSig.value = usersSig.value.map((x) => (x.id === u.id ? { ...x, pass: hash(next) } : x)); return null;
}
export const resetPassword = (id: string) => (usersSig.value = usersSig.value.map((x) => (x.id === id ? { ...x, pass: hash("emerald") } : x)));
/** There must always be one active owner, otherwise nobody can manage the team or open Settings. */
export const isLastOwner = (u: User) => u.role === "owner" && u.active && usersSig.value.filter((x) => x.role === "owner" && x.active).length <= 1;
export function saveUser(u: User): boolean {
  const prev = usersSig.value.find((x) => x.id === u.id);
  if (prev && isLastOwner(prev) && (!u.active || u.role !== "owner")) return false;
  usersSig.value = prev ? usersSig.value.map((x) => (x.id === u.id ? u : x)) : [...usersSig.value, { ...u, pass: hash("emerald") }];
  return true;
}

export const level = (m: Module): Level => (me.value ? MATRIX[me.value.role][m] ?? "none" : "none");
export const can = (m: Module, need: Level = "view") => { const l = level(m); return need === "view" ? l !== "none" : l === "full"; };
export const isExternal = () => me.value?.role === "ca";
export function moduleOf(path: string): Module {
  if (path === "/" || path === "/more") return "dashboard";
  if (path.startsWith("/mauny/books")) return "books";
  // Reports carry margin and order value: finance roles only (blueprint 14).
  if (path.startsWith("/mauny/reports")) return "reports";
  if (path.startsWith("/mauny/gst") || path.startsWith("/gst")) return "gst";
  const seg = path.split("/")[1]; return (["work", "workshop", "calculator", "nexder", "mauny", "todo", "logs", "bin", "settings", "alerts", "retail"].includes(seg) ? seg : "dashboard") as Module;
}
