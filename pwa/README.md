# NexOp PWA

Installable, offline-capable shell. Static files only.

- `npm run build` → `dist/` (deploy it to any static host over HTTPS; Cloudflare Workers static assets / Pages read `_headers`).
- `npm test` → builds, then runs `tests/offline.test.mjs` in Chromium (needs Playwright; `NODE_PATH=$(npm root -g)`).
- `npm run serve` → serves `dist/` on http://localhost:4173.

## Add an app
1. Add an entry to `src/apps.json` (`status: "live"`, `src` = built file or folder, `entry`, `storagePrefixes` = localStorage prefixes to include in backups).
2. `npm run build`. The app gets `apps/<id>/`, its own `app-manifest.json` version, and its own cache `app-<id>-<version>`. It is downloaded the first time the shell is online and updates without touching other apps.
3. Heavy work belongs in Web Workers inside the app. Apps are same-origin iframes and can use `parent.NexOp.library` (IndexedDB/OPFS) and `parent.NexOp.backup`.

## Layers
- Offline core: `index.html`, `shell.js`, `storage.js`, service worker. Never needs the network after install.
- Optional online layer: `online.js` (licence + sync). Enabled only if `online.config.json` is deployed; failure never blocks the shell.
