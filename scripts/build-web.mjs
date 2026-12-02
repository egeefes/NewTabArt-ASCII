// Builds the two standalone web pages, each one self-contained HTML file (code, styles, fonts and
// favicon inlined):
//   dist-web/index.html  — the animals, the picker and Tweaks
//   dist-web/search.html — the same, plus the greeting and a Google search box with suggestions
import { build } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { copyFileSync } from "node:fs";
import { noLogo } from "./no-logo.mjs";

for (const [page, first] of [["index.html", true], ["search.html", false]]) {
  await build({
    root: "web",
    base: "./",
    publicDir: false,
    logLevel: "warn",
    build: {
      outDir: "../dist-web",
      emptyOutDir: first,
      assetsInlineLimit: Infinity,
      rollupOptions: { input: `web/${page}` },
    },
    // No Dia logo on the web pages.
    plugins: [
      noLogo(),
      viteSingleFile(),
    ],
  });
}
copyFileSync("LICENSE", "dist-web/LICENSE");
console.log("Built dist-web/index.html and dist-web/search.html");
