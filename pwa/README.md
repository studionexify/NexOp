# NexOp PWA

Installable, offline-capable shell. Static files only, hosted on Cloudflare (Workers static assets).

## Windows: build, test, deploy (PowerShell)
```powershell
npm install
npx playwright install chromium        # once, for the tests
$env:NEXOP_SRC_NEXSPIRO = "C:\path\to\nexspiro\dist"   # NexSpiro web build (npx vite build in the nexspiro repo)
npm test                                # builds, then runs the offline tests in Chromium
npx wrangler login                      # once
npm run deploy                          # builds and publishes dist/ to Cloudflare
```
`npm run deploy:dry` checks the upload without publishing. `wrangler.jsonc` keeps `not_found_handling: "none"` on purpose (a missing app file must be a real 404, never `index.html`).
If an app source is missing at build time the app is shipped as "planned"; set `STRICT=1` to fail instead.

## How users get changes (no downloading or uploading files)
- Every deploy is picked up by the installed app on its own: at launch, hourly, when the machine comes back online and when the window is shown again.
- Shell and each app update separately, in the background. Applying happens at launch, after the window has been hidden for 60 s, or when the user clicks "Restart now". Work is never interrupted mid-session.
- Each app module keeps its previous version cached for tabs that are still running it.

## Performance on Windows
- An installed PWA still runs in Chrome's engine (GPU process + renderer + workers). It cannot use more of the machine than Chrome allows; for fully native performance the same `dist/` can be wrapped in Electron (NexSpiro already ships one).
- Heavy work belongs in Web Workers inside each app. The Library tab shows cores, memory and the graphics adapter, and warns when Chrome is on software rendering.
- Make sure Chrome → Settings → System → "Use graphics acceleration when available" is on, and on hybrid-GPU laptops set Chrome to "High performance" in Windows Settings → System → Display → Graphics.

## Add an app
1. Add an entry to `src/apps.json` (`status: "live"`, `src` = built file or folder, `entry`, `storagePrefixes` = localStorage prefixes included in backups).
2. `npm run build`. The app gets `apps/<id>/`, its own `app-manifest.json` version and its own cache `app-<id>-<version>`.
3. Apps are same-origin iframes and can use `parent.NexOp.library` (IndexedDB/OPFS) and `parent.NexOp.backup`.

## Layers
- Offline core: `index.html`, `shell.js`, `storage.js`, service worker. Never needs the network after install.
- Optional online layer: `online.js` (licence + sync). Enabled only if `online.config.json` is deployed; failure never blocks the shell.
