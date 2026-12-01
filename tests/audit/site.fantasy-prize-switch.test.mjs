// UI Hub, Tue 1 Dec 2026: Fantasy's two Free play sentences follow the owner's prize switch (prize-settings,
// game 4), the same way Last Node's do (game 13). On: Vault's 2 + 1 VHP words; off: "pays no VHP prize";
// unknown: the page's own words stay.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const js = read("web/fantasy.js"), html = read("web/fantasy.html");

test("Fantasy reads game 4's switch and picks the right words", () => {
  const a = js.indexOf("  const PRIZE_URL"), b = js.indexOf("  function showPrize(");
  assert.ok(a > 0 && b > a);
  assert.match(js.slice(a, b), /prize-settings\/free-prizes\.json/);
  assert.match(js.slice(a, b), /j\.games\["4"\]/);
  const make = (rows) => new Function("fetchJson", `${js.slice(a, b)}; prizeRows = ${JSON.stringify(rows)}; return { prizeWords, freePrizeOn };`)(async () => ({}));
  const off = make([{ from: 3, on: false }]);
  assert.equal(off.prizeWords(6).rule, "Free play: your points count on the Free play board. This week it pays no VHP prize.");
  assert.equal(off.prizeWords(6).note, "This week it pays no VHP prize.");
  const on = make([{ from: 3, on: false }, { from: 7, on: true }]);
  assert.match(on.prizeWords(6).rule, /pays no VHP prize/);
  assert.equal(on.prizeWords(7).rule, "Free play: the two best free players this week win 2 VHP and 1 VHP. Guests can win too.");
  assert.equal(on.prizeWords(7).note, "The two best free players this week win 2 VHP and 1 VHP. Guests can win too.");
  assert.equal(make(null).prizeWords(7), null);
  assert.equal(on.freePrizeOn(undefined), null);
});

test("both sentences have a place on the page, and the switch is read again with the files", () => {
  assert.match(html, /<b id="fx-free-prize">/);
  assert.match(html, /<span id="fx-prize-rule">Free play: your points count on the Free play board\. This week it pays no VHP prize\.<\/span>/);
  assert.match(js, /loadPrize\(\)\.then\(showPrize\);\n    await loadFiles\(\);/);
  assert.match(js, /loadFiles\(\)\.then\(refreshMine\); loadPrize\(\)\.then\(showPrize\);/);
});

test("the switch words follow the house words", () => {
  const a = js.indexOf("  const PRIZE_URL"), b = js.indexOf("  function showPrize(");
  assert.doesNotMatch(js.slice(a, b), /\b(bet|odds|wager|pot|payout|winnings|gambl)\b/i);
});
