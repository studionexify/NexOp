// Static build, no dependencies: copies the shell, packages each app as its own module, stamps the service worker.
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), src = join(root, 'src'), out = join(root, 'dist');
const hash = (bufs) => { const h = createHash('sha256'); bufs.forEach((b) => h.update(b)); return h.digest('hex').slice(0, 12); };
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
cpSync(src, out, { recursive: true });
rmSync(join(out, 'sw.template.js'));

// each app = own folder + own manifest + own version (hash of its files)
const apps = JSON.parse(readFileSync(join(src, 'apps.json'), 'utf8')), pub = [];
for (const a of apps) {
  const { src: appSrc, ...rest } = a;
  if (a.status === 'live') {
    const from = resolve(src, process.env['NEXOP_SRC_' + a.id.toUpperCase()] || appSrc);
    if (!existsSync(from)) { // source not built on this machine: ship the shell with the slot marked planned
      if (process.env.STRICT) throw new Error(`App "${a.id}" source missing: ${from}`);
      console.warn(`warning: "${a.id}" source missing (${from}); marked planned. Set NEXOP_SRC_${a.id.toUpperCase()}=<path> or STRICT=1 to fail.`);
      rest.status = 'planned'; pub.push(rest); continue;
    }
    const dir = join(out, 'apps', a.id); mkdirSync(dir, { recursive: true });
    if (statSync(from).isDirectory()) cpSync(from, dir, { recursive: true }); else cpSync(from, join(dir, a.entry));
    const files = statSync(from).isDirectory() ? walk(from).map((f) => relative(from, f)) : [a.entry];
    const version = hash(files.map((f) => readFileSync(join(dir, statSync(from).isDirectory() ? f : a.entry))));
    writeFileSync(join(dir, 'app-manifest.json'), JSON.stringify({ id: a.id, version, entry: a.entry, files }));
  }
  pub.push(rest);
}
writeFileSync(join(out, 'apps.json'), JSON.stringify(pub, null, 1));

// shell precache = everything outside apps/ (and sw.js itself)
const shellFiles = walk(out).map((f) => relative(out, f).split('\\').join('/')).filter((f) => !f.startsWith('apps/') && f !== 'sw.js');
const version = hash(shellFiles.sort().map((f) => readFileSync(join(out, f))));
const sw = readFileSync(join(src, 'sw.template.js'), 'utf8').replace('__SHELL_VERSION__', version).replace('__SHELL_FILES__', JSON.stringify(['./', ...shellFiles]));
writeFileSync(join(out, 'sw.js'), sw);
console.log(`built dist/: shell ${version} (${shellFiles.length} files), apps: ${apps.filter((a) => a.status === 'live').map((a) => a.id).join(', ')}`);
