# NexOp on top of Emerald

One commit for `studionexify/emerald-2.0` (based on `e86b844`), made as a patch because this session could not push to that repo.

```powershell
cd emerald-2.0
git checkout -b nexop
git am --3way path\to\0001-NexOp-shell-around-Emerald-*.patch
cd app
npm ci
$env:NEXOP_SRC_NEXSPIRO = "C:\path\to\nexspiro\dist"   # optional; without it NexSpiro is listed as planned
npm run build                                          # tsc, vite, nexop packaging, size check
node scripts/nexop-test.mjs                            # offline tests (needs Playwright)
```
Cloudflare keeps building `emerald-2-0` from the repo as today (same Worker, `/nexder-dl`, Supabase build variables). Push the branch first: Cloudflare builds a preview, then merge to `Main` to go live.
