// Combo card builder v2 (M-716, D-957): names instead of raw addresses, only live games as chips, a plain "Live now"
// line, Quick card fills the 3 most likely picks and never sends. Static checks on the page as written.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const APP = process.env.APP || ".";
const html = fs.readFileSync(path.resolve(APP, "web/combo.html"), "utf8");
const js = fs.readFileSync(path.resolve(APP, "web/combo.js"), "utf8");

test("builder v2: names.js loads before combo.js, and producers show KNames.of names (redrawn when names arrive)", () => {
  const n = html.indexOf('<script src="names.js"></script>'), c = html.indexOf('<script type="module" src="combo.js"></script>');
  assert.ok(n > 0 && n < c, "names.js before combo.js");
  assert.match(js, /window\.KNames\.of\(a\)/);
  assert.match(js, /window\.KNames\.onChange\(\(\) => \{ try \{ render\(\); \}/);
});

test("builder v2: chips only for live games, one plain Live now line, no 'soon' chips", () => {
  assert.match(html, /id="live-now">Live now: Producer Race and Block X\. More games join the card later\.<\/p>/);
  assert.doesNotMatch(js, /\bSOON\b|text: "soon"/);
  assert.match(js, /b\("all", "All"\), b\("race", "🏇 Races", openRaces\(\)\.length\), b\("block", "🎯 Block X", openTargets\(\)\.length\)\);/);
});

test("builder v2: Quick card takes the most likely picks (no random shuffle) and only fills the card", () => {
  const q = js.slice(js.indexOf("function quickCard()"), js.indexOf("// ── the board ──"));
  assert.match(q, /ok\.sort\(\(a, b\) => C\.priceLeg\(card, b\)\.chance - C\.priceLeg\(card, a\)\.chance\);/);
  assert.doesNotMatch(q, /Math\.random|sendCard|send\(/);
  assert.match(q, /Quick card: 3 picks filled in\. Swap any you don't like\./);
});

test("builder v2: tap targets at least 48 px; no betting words in the visible page", () => {
  assert.match(html, /\.price \{[^}]*min-height: 48px;/);
  const visible = html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, "");
  assert.doesNotMatch(visible, /\b(parlay|odds|bet|wager|payout|chance)\b|×\d/i);
});
