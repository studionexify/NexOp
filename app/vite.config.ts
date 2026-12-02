import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";

// `vite build --mode artifact` emits one JS + one CSS file, which scripts/artifact.mjs inlines into a single page.
export default defineConfig(({ mode }) => ({
  plugins: [preact(), tailwindcss()],
  build: mode === "artifact"
    ? { outDir: "dist-artifact", cssCodeSplit: false, modulePreload: false, rolldownOptions: { input: "emerald.html", output: { inlineDynamicImports: true } }, rollupOptions: { input: "emerald.html", output: { inlineDynamicImports: true } } }
    // NexOp: index.html is the shell, emerald.html is the Emerald app it opens in a tab. Emerald's entry keeps the name "index" for size-check.
    : { rollupOptions: { input: { nexop: "index.html", index: "emerald.html" } }, rolldownOptions: { input: { nexop: "index.html", index: "emerald.html" } } },
}));
