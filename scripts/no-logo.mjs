// A Vite plugin that leaves out the Dia logo: its markup and its styles, so the logo image isn't
// packed either. Used by the Firefox extension and the web pages; only the Chromium extension shows it.
export function noLogo() {
  return {
    name: "no-logo",
    // Before Vite collects the images the styles point at, so the logo image is left out too.
    enforce: "pre",
    transform(code, id) {
      if (!id.endsWith("/page.css")) return;
      const start = code.indexOf("/*\n * Dia's dome as glass");
      const end = code.indexOf("/* end logo */");
      if (start < 0 || end < 0) throw new Error("no-logo: logo styles not found in page.css");
      return code.slice(0, start) + code.slice(end + "/* end logo */".length);
    },
    transformIndexHtml(html) {
      return html.replace(/\s*<div class="logo"[^>]*><\/div>/, "");
    },
  };
}
