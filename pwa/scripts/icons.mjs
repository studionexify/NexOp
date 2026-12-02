// One-off: render icons/icon.svg to PNGs with Playwright (committed output; not part of the build).
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const svg = readFileSync('src/icons/icon.svg', 'utf8'), b = await chromium.launch(), p = await b.newPage();
for (const [n, s, pad] of [['icon-192', 192, 0], ['icon-512', 512, 0], ['maskable-512', 512, 0.18]]) {
  await p.setViewportSize({ width: s, height: s });
  const inner = pad ? `<div style="position:fixed;inset:0;background:#0e1110"><img style="position:absolute;inset:${pad * 100}%;width:${(1 - 2 * pad) * 100}%" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"></div>` : `<img style="width:100%;display:block" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">`;
  await p.setContent(`<body style="margin:0;background:transparent">${inner}`); writeFileSync(`src/icons/${n}.png`, await p.screenshot({ omitBackground: true }));
}
await b.close();
