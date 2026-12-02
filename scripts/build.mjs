// Builds the extension for one browser: `node scripts/build.mjs chrome` (Dia, Chrome, Edge, Arc…)
// or `node scripts/build.mjs firefox`. Output goes to dist-<target>/.
import { build } from "vite";
import { copyFileSync, rmSync } from "node:fs";
import { noLogo } from "./no-logo.mjs";

const target = process.argv[2] ?? "chrome";
if (!["chrome", "firefox"].includes(target)) throw new Error(`Unknown target "${target}" (use chrome or firefox)`);
const out = `dist-${target}`;

await build({
  base: "./",
  logLevel: "warn",
  build: { outDir: out, emptyOutDir: true },
  // Only the Chromium version shows the Dia logo.
  plugins: target === "firefox" ? [noLogo()] : [],
});
for (const f of ["LICENSE", "README.md"]) copyFileSync(f, `${out}/${f}`);

if (target === "firefox") {
  // Firefox lets extensions replace the new tab directly, so it gets its own background script instead
  // of Dia's redirect: one that moves the cursor from the address bar into the page.
  copyFileSync("firefox/manifest.json", `${out}/manifest.json`);
  copyFileSync("firefox/background.js", `${out}/background.js`);
  // The Firefox version has no icons, README or logo.
  rmSync(`${out}/icons`, { recursive: true, force: true });
  rmSync(`${out}/README.md`, { force: true });
  rmSync(`${out}/dia-logo.png`, { force: true });
}
console.log(`Built ${out}/`);
