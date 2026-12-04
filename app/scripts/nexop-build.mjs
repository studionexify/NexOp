// Runs after `vite build`: packages optional external apps as their own modules and stamps the service worker.
// External apps come from NEXOP_SRC_<ID> (a built folder). Missing source = the app is listed as "planned"; STRICT=1 fails instead.
import { cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";

const out = "dist", hash = (bufs) => { const h = createHash("sha256"); bufs.forEach((b) => h.update(b)); return h.digest("hex").slice(0, 12); };
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

const apps = JSON.parse(readFileSync(join(out, "apps.json"), "utf8"));
for (const a of apps) {
  if (a.status !== "live" || a.core) continue;
  const from = process.env["NEXOP_SRC_" + a.id.toUpperCase()] || (existsSync(join("modules", a.id)) ? join("modules", a.id) : "");
  if (!from || !existsSync(from)) {
    if (process.env.STRICT) throw new Error(`App "${a.id}" source missing (set NEXOP_SRC_${a.id.toUpperCase()})`);
    console.warn(`note: "${a.id}" not packaged (set NEXOP_SRC_${a.id.toUpperCase()}=<built folder>); listed as planned`);
    a.status = "planned"; continue;
  }
  const dir = join(out, "apps", a.id); mkdirSync(dir, { recursive: true }); cpSync(from, dir, { recursive: true });
  const files = walk(dir).map((f) => relative(dir, f).split("\\").join("/")).filter((f) => f !== "app-manifest.json");
  const version = hash(files.map((f) => readFileSync(join(dir, f))));
  writeFileSync(join(dir, "app-manifest.json"), JSON.stringify({ id: a.id, version, entry: a.entry, files }));
}
writeFileSync(join(out, "apps.json"), JSON.stringify(apps, null, 1));

// shell precache = the whole Emerald/NexOp build except external app modules and the worker itself
const shellFiles = walk(out).map((f) => relative(out, f).split("\\").join("/")).filter((f) => !f.startsWith("apps/") && f !== "sw.js" && f !== "_headers").sort();
const version = hash(shellFiles.map((f) => readFileSync(join(out, f))));
const sw = readFileSync(join(out, "sw.js"), "utf8").replace(/\/\*VER\*\/.*?\/\*END\*\//, `'${version}'`).replace(/\/\*FILES\*\/.*?\/\*END\*\//, JSON.stringify(["./", ...shellFiles]));
writeFileSync(join(out, "sw.js"), sw);
console.log(`nexop: shell ${version}, ${shellFiles.length} files precached; external apps: ${apps.filter((a) => a.status === "live" && !a.core).map((a) => a.id).join(", ") || "none"}`);
