// Owner, 14 Nov 2026: one easy-to-read font everywhere: Inter (was Atkinson Hyperlegible, Bricolage Grotesque, Archivo).
// Run: node --test tests/audit/site.font-inter.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const APP = fileURLToPath(new URL("../..", import.meta.url));
const read = (f) => {
  const direct = path.join(APP, f);
  const nested = path.join(APP, "web", f);
  return fs.readFileSync(fs.existsSync(direct) ? direct : nested, "utf8");
};
const pages = fs.readdirSync(path.join(APP, "web")).filter((f) => f.endsWith(".html"));
// Speed (D-1008, Mon 30 Nov): Inter is served from this site (web/fonts/), not Google Fonts. Google's stylesheet held up the
// first paint on phones (render-blocking, two other servers); self-hosted, the mobile score went ~80 -> ~93 in Lighthouse.
const INTER_CSS = '<link rel="stylesheet" href="fonts/inter.css">';
const INTER_PRELOAD = '<link rel="preload" href="fonts/inter-latin-wght.woff2" as="font" type="font/woff2" crossorigin>';

test("every page that uses the site styles loads Inter, and nothing names the old fonts", () => {
  for (const f of pages) {
    const h = read(f);
    if (h.includes('href="styles.css"')) {
      assert.ok(h.includes(INTER_CSS), `${f}: Inter stylesheet`);
      assert.ok(h.includes(INTER_PRELOAD), `${f}: Inter preload`);
      assert.ok(h.indexOf(INTER_CSS) < h.indexOf('href="styles.css"'), `${f}: Inter before the site styles`);
    }
    assert.doesNotMatch(h, /fonts\.googleapis\.com|fonts\.gstatic\.com/, `${f}: no Google Fonts (CSP, links, preconnects)`);
    assert.doesNotMatch(h, /Atkinson|Bricolage|Archivo/, f);
  }
  for (const f of ["styles.css", "fantasy.css", "extras.js"]) assert.doesNotMatch(read(f), /Atkinson|Bricolage|Archivo/, f);
});

test("the three font settings are Inter first", () => {
  const css = read("web/styles.css");
  for (const v of ["--display", "--body", "--num"]) assert.match(css, new RegExp(`${v}: "Inter", `), v);
});

test("the self-hosted Inter: two variable files (Latin, Latin-extended), weights 100-900, swap, licence shipped", () => {
  const css = read("web/fonts/inter.css");
  for (const f of ["inter-latin-wght.woff2", "inter-latin-ext-wght.woff2"]) {
    assert.ok(css.includes(`url(${f})`), `inter.css names ${f}`);
    const size = fs.statSync(path.join(APP, "web/fonts", f)).size;
    assert.ok(size > 20000 && size < 100000, `${f}: ${size} bytes`);
    assert.equal(fs.readFileSync(path.join(APP, "web/fonts", f)).subarray(0, 4).toString("latin1"), "wOF2", `${f} is a woff2 file`);
  }
  assert.equal((css.match(/@font-face/g) || []).length, 2);
  assert.equal((css.match(/font-weight: 100 900;/g) || []).length, 2);
  assert.equal((css.match(/font-display: swap;/g) || []).length, 2);
  assert.equal((css.match(/unicode-range:/g) || []).length, 2, "each file only for its letters");
  assert.doesNotMatch(css, /https?:/, "no outside server");
  assert.match(read("web/fonts/OFL.txt"), /SIL OPEN FONT LICENSE Version 1\.1/);
});

test("every page's CSP allows fonts from this site only and styles without Google", () => {
  for (const f of pages) {
    const csp = (read(f).match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1];
    if (!csp) continue;
    assert.match(csp, /font-src 'self'(;|$)/, `${f}: font-src 'self'`);
    assert.match(csp, /style-src 'self' 'unsafe-inline'(;|$)/, `${f}: style-src without Google`);
  }
});

test("Home: the Blocky picture (the largest paint on a phone) is fetched first", () => {
  assert.match(read("web/index.html"), /<img class="stage-blocky" src="media\/blocky-happy\.svg" fetchpriority="high"/);
});
