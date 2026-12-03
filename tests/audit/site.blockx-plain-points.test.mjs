// Block X: plain points words (owner rule D-957, Block X M-919 / M-930). Nothing a player can read on the Block X page says
// "×", "multiplier", "cap" or "payout": a right pick's worth is "N points". Scoring is unchanged (blockx-math.js is not touched).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../../web/blockx.html", import.meta.url), "utf8");
const js = fs.readFileSync(new URL("../../web/blockx.js", import.meta.url), "utf8");
const BAD = /×|&times;|multiplier|\bcap(ped)?\b|payout/i;

/** What a reader sees in the page: <main> text without tags, attributes, comments, scripts or styles. */
function visibleText(h) {
  const main = h.slice(h.indexOf("<main"), h.indexOf("</main>"));
  return main.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]*>/g, " ");
}
/** The script with comments removed and its two code names for the math (X.multiplier(…), the "cap" settings key) blanked.
 *  Whatever is left that matches BAD can only be words a player reads. (A simple scan: nested template strings make a
 *  literal-by-literal parse fragile, and the script has no other use of these words.) */
function codeWords(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1")
    .replace(/X\.multiplier\(/g, "X.m(").replace(/\bcap: String\(/g, "k: String(");
}

test("the page's own words: no ×, multiplier, cap or payout", () => {
  const t = visibleText(html), hit = t.match(new RegExp(`.{0,40}(${BAD.source}).{0,40}`, "i"));
  assert.equal(hit, null, hit && hit[0]);
});

test("the script's words: no ×, multiplier, cap or payout anywhere it could show them", () => {
  const hit = codeWords(js).match(new RegExp(`.{0,50}(${BAD.source}).{0,40}`, "i"));
  assert.equal(hit, null, hit && hit[0]);
});

test("a pick's worth reads 'N points' (chip, pick box, sending box, ruler results)", () => {
  assert.match(js, /const multText = \(m\) => \(m == null \? "points soon" : `\$\{fmt\(m, 2\)\} points`\);/);
  assert.match(js, /`\$\{fmt\(mult, 2\)\} points if right\.`/);
  assert.match(js, /a right pick scores \$\{\(e\.points \/ 100\)\.toFixed\(2\)\} points`/);
  assert.match(html, /in points, at most <span data-bx="cap">5<\/span>/);
  assert.match(html, /At most 120 points\./);
});
