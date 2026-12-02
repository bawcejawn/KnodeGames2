// UI Hub (M-889 item 6): a branded 404. GitHub Pages serves web/404.html for any missing address, at any depth.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const h = fs.readFileSync(new URL("../../web/404.html", import.meta.url), "utf8");

test("404: resolves every link and file from the site root (base href), and isn't indexed", () => {
  assert.match(h, /<base href="\/">/);
  assert.ok(h.indexOf('<base href="/">') < h.indexOf('<link rel="stylesheet"'), "base comes before the first stylesheet");
  assert.match(h, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(h, /seo:start|rel="canonical"/, "no canonical link to a page that doesn't exist");
  assert.match(h, /<title>Page not found · Knode Games<\/title>/);
});

test("404: the page box, one big button home, links to every game and how it works, plain words", () => {
  assert.match(h, /<main[^>]*>\s*<aside class="page-box" data-game="site"><p>This page doesn't exist\. The link may be old, or the address has a typo\.<\/p><\/aside>/);
  assert.equal((h.match(/class="btn btn-primary/g) || []).length, 1, "one big button");
  assert.match(h, /<a class="btn btn-primary nf-go" href="\.\/">Go to Knode Games<\/a>/);
  assert.match(h, /href="games\.html">See every game<\/a>/);
  assert.match(h, /href="learn\.html">How it works<\/a>/);
  assert.doesNotMatch(h, /aria-current/, "no menu item marked as this page");
  const main = h.slice(h.indexOf("<main"), h.indexOf("</main>")).replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(main, /\b(error code|HTTP|server|not found on this server)\b/i, "no tech words in what the player reads");
});
