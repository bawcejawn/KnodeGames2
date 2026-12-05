// VS "Arena" look (owner-approved mock, 5 Dec): a dark hero with chips, a bigger matchup card, Back / Skip. Page-only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const rd = (f) => fs.readFileSync(new URL(`../../web/${f}`, import.meta.url), "utf8");
const h = rd("vs.html"), js = rd("vs.js"), css = rd("vs.css");

test("VS Arena: the hero holds the h1, the lede and the chips line, below the page box", () => {
  const main = h.slice(h.indexOf("<main"), h.indexOf("</main>"));
  assert.ok(main.indexOf('class="page-box"') < main.indexOf('class="vs-hero"'));
  assert.match(main, /<header class="vs-hero">\s*<h1>Knode Games VS<\/h1>[\s\S]*id="vs-chips"[\s\S]*<\/header>/);
});

test("VS Arena: Skip moves on without calling the matchup (D-1122/D-1125: on a version-2 day it is no pick, not a Knode Games win)", () => {
  assert.match(js, /"Skip \(no pick: no point, no loss\)"/);
  assert.match(js, /const skip = \(a\) => \{ if \(!v1\) \{ const m = new Map\(draft\.get\(d\) \|\| \[\]\); m\.delete\(a\);/);
  assert.match(js, /steps\.set\(d, step \+ 1\); render\(\); \};/);
});

test("VS Arena: the chip shows the lock time in ET; the shared who-pays line stays readable on the dark hero; no new words about money", () => {
  assert.match(js, /Locks \$\{t\} ET/);
  assert.match(css, /\.vs-hero \.wp \{[^}]*background: var\(--surface\)/);
  assert.match(css, /\.vs-hero \{/);
  assert.doesNotMatch(`Locks ${css}`, /\b(earn|returns|guarantee|odds|bet)\b/i);
});

test("VS Arena: nothing new is under 14 px", () => {
  const block = css.slice(css.indexOf("/* Arena look"));
  for (const m of block.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) assert.ok(Number(m[1]) >= 14, m[0]);
});
