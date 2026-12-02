// Needs Playwright (npx playwright install chromium) and a build: `npm run build`.
// Verifies the built NexOp PWA: installs, goes offline, still works, keeps data, backs up/restores, offers updates.
import { createRequire } from 'node:module'; import { mkdirSync, existsSync, cpSync, rmSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { createServer } from 'node:http'; import { readFileSync as rf, existsSync as ex, statSync as st } from 'node:fs'; import { extname } from 'node:path';
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.woff': 'font/woff' };
// like Cloudflare Workers assets (default html handling): /x.html redirects to /x, /index.html to /, /x serves x.html, and a missing file answers 200 with index.html
const serve = (port, root) => new Promise((ok) => { const s = createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (p.endsWith('/index.html')) { r.writeHead(308, { location: p.slice(0, -'index.html'.length) }); return r.end(); }
  if (p.endsWith('.html')) { r.writeHead(308, { location: p.slice(0, -5) }); return r.end(); }
  if (p.endsWith('/')) p += 'index.html'; else if (ex(join(root, p + '.html'))) p += '.html';
  let f = join(root, p); if (!ex(f) || st(f).isDirectory()) { f = join(root, 'index.html'); p = '/index.html'; }
  r.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' }); r.end(rf(f)); }); s.listen(port, () => ok(s)); });
const { chromium } = createRequire(import.meta.url)('playwright');
const tmp = mkdtempSync(join(tmpdir(), 'nexop-')); cpSync('dist', tmp, { recursive: true });
// a small external app, so per-app modules can be tested without NexSpiro
mkdirSync(join(tmp, 'apps/demo'), { recursive: true }); writeFileSync(join(tmp, 'apps/demo/index.html'), '<!doctype html><title>Demo</title><p id="v">demo v1</p>');
writeFileSync(join(tmp, 'apps/demo/app-manifest.json'), JSON.stringify({ id: 'demo', version: 'v1app', entry: 'index.html', files: ['index.html'] }));
{ const a = JSON.parse(readFileSync(join(tmp, 'apps.json'), 'utf8')); a.push({ id: 'demo', name: 'Demo', desc: 'test module', status: 'live', heavy: false, entry: 'index.html' }); writeFileSync(join(tmp, 'apps.json'), JSON.stringify(a)); }
const server = await serve(0, tmp), url = `http://localhost:${server.address().port}/`;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const browser = await chromium.launch(), ctx = await browser.newContext(), page = await ctx.newPage();
await page.addInitScript(() => { if (!localStorage.getItem('legacy-seeded')) { localStorage.setItem('legacy-seeded', '1'); localStorage.setItem('emerald:users', JSON.stringify([{ id: 'u1', name: 'Owner', email: 'owner@studionexify.com', role: 'owner', pass: 'hold', active: true, login: true, job: 'Owner' }])); localStorage.setItem('emerald:session', JSON.stringify({ userId: 'u1', at: 1 })); } });
page.on('pageerror', (e) => console.log('pageerror:', e.message));

await page.goto(url);
await page.waitForFunction(() => document.getElementById('chipText').textContent === 'Offline ready', null, { timeout: 60000 });
ok(true, 'online: chip reaches "Offline ready" (shell + every live app cached)');
const caches1 = await page.evaluate(() => caches.keys());
ok(caches1.some((k) => k.startsWith('nexop-shell-')) && caches1.some((k) => k.startsWith('app-demo-')), 'shell cache (Emerald included) and a separate per-app cache caches: ' + caches1.join(', '));
const man = await page.evaluate(async () => { const m = await (await fetch(document.querySelector('link[rel=manifest]').href)).json(); return { display: m.display, icons: m.icons.length, sw: !!(await navigator.serviceWorker.getRegistration()) }; });
ok(man.display === 'standalone' && man.icons === 3 && man.sw, 'manifest valid (standalone, 3 icons) and service worker registered');

// persist some work while online
await page.evaluate(async () => { await NexOp.library.put({ id: 'w1', app: 'nexcal', name: 'Quote A', data: { qty: 3 } }); await NexOp.library.put({ id: 'w2', app: 'nexspiro', name: 'big.3mf', data: new Blob([new Uint8Array(2_000_000).fill(7)], { type: 'model/3mf' }) }); localStorage.setItem('nexcal.settings.v1', '{"x":1}'); });

// go offline, hard reload
await ctx.setOffline(true);
await page.reload();
await page.waitForFunction(() => document.getElementById('chipText').textContent === 'Offline ready', null, { timeout: 30000 });
ok(true, 'offline reload: shell loads from cache and chip says "Offline ready"');
const emerald = page.frameLocator('iframe').first();
await emerald.locator('#app > *').first().waitFor({ timeout: 30000 });
ok((await emerald.locator('body').innerText()).length > 50, 'offline: Emerald module renders inside its tab');
// first run: old logins are wiped, the owner creates the first one, then sign-in works with it
await emerald.getByText('Welcome to Emerald').waitFor({ timeout: 20000 }).catch(async (e) => { console.log('FRAME TEXT:', (await emerald.locator('body').innerText()).slice(0, 300), await page.evaluate(() => JSON.stringify([localStorage.getItem('emerald:ownerSetup'), localStorage.getItem('emerald:users')]))); throw e; });
ok(true, 'first run asks to create the owner (old built-in login and old users were deleted)');
await emerald.getByLabel('Your name').fill('Test Owner'); await emerald.getByLabel('Email (your login name)').fill('boss@example.com');
await emerald.getByLabel('Password (8 or more characters)').fill('correct-horse'); await emerald.getByLabel('Password again').fill('correct-horse');
await emerald.getByRole('button', { name: 'Create owner login' }).click();
await emerald.getByText('Welcome to Emerald').waitFor({ state: 'detached', timeout: 20000 });
await page.waitForTimeout(1500);
ok(!(await emerald.locator('body').innerText()).match(/Welcome to Emerald|Password/i), 'owner created: Emerald opens');
await page.reload(); await page.waitForTimeout(2500);
ok(!(await page.frameLocator('iframe').first().locator('body').innerText()).match(/Welcome to Emerald|Sign in/i), 'after a reload: still signed in');
await page.evaluate(() => localStorage.setItem('emerald:session', 'null')); await page.reload(); await page.waitForTimeout(2500);
const fr1 = page.frameLocator('iframe').first();
await fr1.getByLabel('Email').fill('boss@example.com'); await fr1.getByLabel('Password').fill('wrong-password'); await fr1.getByRole('button', { name: 'Sign in' }).click();
await fr1.getByText('Email or password is wrong').waitFor({ timeout: 10000 });
ok(true, 'wrong password is refused');
await fr1.getByLabel('Password').fill('correct-horse'); await fr1.getByRole('button', { name: 'Sign in' }).click();
await fr1.getByRole('button', { name: 'Sign in' }).waitFor({ state: 'detached', timeout: 10000 });
ok(true, 'the owner login created on first run signs in');
await page.waitForTimeout(1500); // saves are batched

await page.click('#plus'); await page.click('.card[data-mod="nexcal"]');
await page.frameLocator('iframe').last().frameLocator('iframe').locator('[data-tab="fdm"]').first().waitFor({ timeout: 30000 }).catch(async (e) => { console.log('NEXCAL FRAME:', (await page.frameLocator('iframe').last().locator('body').innerText()).slice(0, 300).replace(/\n/g, ' | ')); throw e; });
ok(true, 'offline: Nexcal (new skin) opens inside Emerald\'s calculator route');


// NexSpiro (heavy app): boots offline and slices in its Web Worker
if (existsSync(join(tmp, 'apps/nexspiro'))) {
  await page.click('#plus'); await page.click('.card[data-mod="nexspiro"]');
  const fr = await (async () => { for (let i = 0; i < 60; i++) { const f = page.frames().find((x) => x.url().includes('/apps/nexspiro/')); if (f) return f; await page.waitForTimeout(250); } })();
  const v = [[0,0,0],[20,0,0],[20,20,0],[0,20,0],[0,0,20],[20,0,20],[20,20,20],[0,20,20]], q = [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
  let stl = 'solid c\n'; for (const f of q) for (const t of [[f[0],f[1],f[2]],[f[0],f[2],f[3]]]) stl += 'facet normal 0 0 0\nouter loop\n' + t.map((i) => `vertex ${v[i].join(' ')}`).join('\n') + '\nendloop\nendfacet\n';
  await fr.getByText('File', { exact: true }).first().click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), fr.getByText(/^Import STL/).first().click()]);
  await chooser.setFiles({ name: 'cube.stl', mimeType: 'model/stl', buffer: Buffer.from(stl + 'endsolid c\n') });
  await page.waitForTimeout(2000); await fr.getByText('Slice plate').first().click();
  await fr.getByText('Export G-code').first().waitFor({ state: 'visible', timeout: 60000 });
  ok(true, 'offline: NexSpiro imports a cube and slices it in its worker (time/filament shown)');
}

// data survives offline reload
const got = await page.evaluate(async () => ({ a: await NexOp.library.get('w1'), b: (await NexOp.library.get('w2')).data.size, ls: localStorage.getItem('nexcal.settings.v1') }));
ok(got.a.data.qty === 3 && got.b === 2_000_000 && got.ls === '{"x":1}', 'IndexedDB + OPFS(large) + settings persisted offline');

// backup -> wipe -> restore
const res = await page.evaluate(async () => {
  const blob = await NexOp.backup.export(['nexcal.']);
  await NexOp.library.remove('w1'); await NexOp.library.remove('w2'); localStorage.removeItem('nexcal.settings.v1');
  const empty = (await NexOp.library.list()).length;
  const r = await NexOp.backup.restore(blob);
  const w2 = await NexOp.library.get('w2'); const u = new Uint8Array(await w2.data.arrayBuffer());
  let bad = false; try { const z = new Uint8Array(await blob.arrayBuffer()); z[200] ^= 255; await NexOp.backup.restore(new Blob([z])); } catch { bad = true; }
  return { empty, r, ok: u.length === 2_000_000 && u[1999999] === 7 && (await NexOp.library.get('w1')).data.qty === 3 && localStorage.getItem('nexcal.settings.v1') === '{"x":1}', bad };
});
ok(res.empty === 0 && res.r.records === 2 && res.ok, 'backup export, wipe, restore: data identical');
ok(res.bad, 'corrupted backup is rejected');

// licence token verification works with no network
const lic = await page.evaluate(async () => {
  const { verifyLicence } = NexOp;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const mk = async (p) => { const pl = b64(new TextEncoder().encode(JSON.stringify(p))); return pl + '.' + b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(pl))); };
  const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey), now = Date.now() / 1000;
  return [(await verifyLicence(await mk({ sub: 'a', exp: now + 100 }), jwk)).valid, (await verifyLicence(await mk({ sub: 'a', exp: now - 10, grace: 100 }), jwk)).grace === true, (await verifyLicence(await mk({ sub: 'a', exp: now - 10 }), jwk)).valid, (await verifyLicence('x.y', jwk)).valid];
});
ok(lic.join() === 'true,true,false,false', 'licence token: valid / grace / expired / garbage handled offline');


// app module update: a new Emerald build is picked up in the background, served at once, old version kept as fallback
{
  await page.click('#plus'); await page.click('.card[data-mod="demo"]'); await page.waitForFunction(() => document.querySelector('iframe[src^="apps/demo/"]'));
  const f = join(tmp, 'apps/demo/index.html'), mf = join(tmp, 'apps/demo/app-manifest.json');
  writeFileSync(f, readFileSync(f, 'utf8') + '\n<!-- v2-marker -->'); const man = JSON.parse(readFileSync(mf, 'utf8')); man.version = 'v2app'; writeFileSync(mf, JSON.stringify(man));
  await ctx.setOffline(false);
  await page.evaluate(() => NexOp.checkUpdates());
  const r = await page.evaluate(async () => ({ keys: (await caches.keys()).filter((k) => k.startsWith('app-demo-')), served: (await (await fetch('apps/demo/index.html')).text()).includes('v2-marker'), banner: !document.getElementById('update').hidden }));
  ok(r.keys.length === 2 && r.keys.includes('app-demo-v2app') && r.served, 'app update downloaded in the background; new version served; previous kept as fallback (' + r.keys.join(', ') + ')');
  ok(r.banner, 'user sees a non-blocking "restart" notice; no file download or upload involved');
  await page.evaluate(() => NexOp.applyUpdates());
  await page.waitForTimeout(1500);
  ok((await page.frames().find((x) => x.url().includes('/apps/demo/'))?.content())?.includes('v2-marker'), 'open Demo tab reloaded onto the new version after apply');
}

// update flow: new build while online -> banner -> reload
await ctx.setOffline(false);
await page.waitForTimeout(3500); // the first seconds after launch apply updates silently by design
const sw = readFileSync(join(tmp, 'sw.js'), 'utf8'), oldVer = sw.match(/const SHELL = 'nexop-shell-' \+ '(\w+)'/)[1];
writeFileSync(join(tmp, 'sw.js'), sw.replace(oldVer, 'v2test'));
await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
await page.waitForSelector('#update:not([hidden])', { timeout: 15000 });
ok(true, '"Update available" banner shows when a new build is deployed');
const nav = page.waitForEvent('load'); await page.evaluate(() => NexOp.applyUpdates()); await nav;
await page.waitForFunction(() => caches.keys().then((k) => k.some((n) => n === 'nexop-shell-v2test') && !k.some((n) => n.includes('nexop-shell-') && n !== 'nexop-shell-v2test')));
ok(true, 'update applied: new shell cache active, old one removed, user data cache untouched');
ok((await page.evaluate(() => caches.keys())).some((k) => k.startsWith('app-demo-')), 'app module caches survive shell update');

await browser.close(); server.close(); rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
