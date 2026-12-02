// UI Hub (M-889 item 6): every page links the web app manifest, so "Add to Home Screen" works from any page.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const dir = new URL("../../web/", import.meta.url);

test("every page links manifest.webmanifest once, next to its icons", () => {
  const pages = fs.readdirSync(dir).filter((f) => f.endsWith(".html"));
  assert.ok(pages.length >= 30);
  for (const f of pages) {
    const h = fs.readFileSync(new URL(f, dir), "utf8");
    assert.equal((h.match(/<link rel="manifest" href="manifest\.webmanifest">/g) || []).length, 1, f);
    assert.ok(h.indexOf('rel="manifest"') < h.indexOf("</head>"), `${f}: in <head>`);
  }
  const m = JSON.parse(fs.readFileSync(new URL("manifest.webmanifest", dir), "utf8"));
  assert.ok(m.name && Array.isArray(m.icons) && m.icons.length, "the manifest itself has a name and icons");
});
