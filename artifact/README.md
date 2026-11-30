# NexOp artifact: Emerald + Nexcal

- `nexop.html`: browser-style shell (tabs, "+" tool cards). Loads `emerald.html` and `nexcal.html` into iframes.
- `emerald.html`: Emerald artifact build (demo data) with the new Nexcal skin in its Nexcal tab. Built from emerald-2.0 `e86b844` plus `emerald-patch/`.
- `nexcal.html`: new standalone Nexcal skin (from nexcal `main`, `app/nexcal.html` at `4a68be4`) with a doctype added.
- `emerald-patch/`: the only changes to Emerald, copy into `app/src/routes/`; `app.tsx.diff` points `/calculator` and `/calculator/nexres` at the skin. `NexcalSkin.tsx` binds the skin's settings to Emerald's `nexcalSig` / `nexresSig`.

The Emerald repo itself is unchanged.
