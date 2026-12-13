// Copies the Paragami generator from studionexify/Para_gami `main` (dist/generator/index.html) into modules/paragami,
// pointing its CDN scripts at local copies in modules/paragami/vendor so the installed app works offline.
// Run from app/: `node scripts/sync-paragami.mjs`. Run by .github/workflows/sync-paragami.yml; writes nothing when already in sync.
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const REPO = "studionexify/Para_gami", DIR = "modules/paragami", VENDOR = join(DIR, "vendor");
const auth = process.env.GITHUB_TOKEN && { authorization: "Bearer " + process.env.GITHUB_TOKEN }; // only sent to api.github.com
const get = async (url, as = "text") => { const r = await fetch(url, { headers: { "user-agent": "nexop-sync", ...(url.startsWith("https://api.github.com/") && auth) } }); if (!r.ok) throw new Error(`${r.status} ${url}`); return r[as](); };

const sha = process.env.PARAGAMI_SHA || (await get(`https://api.github.com/repos/${REPO}/commits/main`, "json")).sha; // PARAGAMI_SHA: pin a commit (or test offline from the API)
let html = await get(`https://raw.githubusercontent.com/${REPO}/${sha}/dist/generator/index.html`);
if (!/<html/i.test(html) || html.length < 100000) throw new Error("Paragami build looks wrong (" + html.length + " bytes)");

const used = new Set();
for (const [, spec] of [...html.matchAll(/src="https:\/\/cdn\.jsdelivr\.net\/npm\/([^"]+)"/g)]) {
  const file = join(VENDOR, spec); used.add(file);
  if (!existsSync(file)) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, Buffer.from(await get(`https://cdn.jsdelivr.net/npm/${spec}`, "arrayBuffer"))); }
  html = html.split(`https://cdn.jsdelivr.net/npm/${spec}`).join(relative(DIR, file).split("\\").join("/"));
}
if (/src="https?:\/\//.test(html)) throw new Error("Paragami loads a script from another host; add it to sync-paragami.mjs: " + html.match(/src="(https?:\/\/[^"]+)"/)[1]);

// drop vendor files the new build no longer uses
const walk = (d) => (existsSync(d) ? readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)])) : []);
for (const f of walk(VENDOR)) if (!used.has(f)) rmSync(f);

const out = join(DIR, "index.html"), old = existsSync(out) ? readFileSync(out, "utf8") : "";
if (old !== html) writeFileSync(out, html);
console.log(`paragami ${sha.slice(0, 7)} ${old === html ? "already in sync" : "updated"}`);
