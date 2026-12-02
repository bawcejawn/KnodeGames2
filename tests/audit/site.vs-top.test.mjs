// UI Hub top-of-page pass (Library M-1025 / M-1055): one notice box above the game. Knode Games VS's TEST note sits below
// the game's first card ("Open for picks"), and loses its past dates (Week 5, Mon 23 to Sun 29 Nov; "Matchups start Mon 30 Nov").
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const h = fs.readFileSync(new URL("../../web/vs.html", import.meta.url), "utf8");

test("VS: the page box is the only box above the game; the TEST note is below Open for picks", () => {
  const main = h.slice(h.indexOf("<main"), h.indexOf("</main>"));
  assert.ok(main.indexOf('class="page-box"') < main.indexOf("<h1>"), "the page box comes first");
  assert.ok(main.indexOf('class="kg-banner"') > main.indexOf('id="open-days"'), "the free-test line is below Open for picks");
  assert.equal((main.match(/class="kg-banner"/g) || []).length, 1);
});

test("VS: the TEST note keeps its words and has no past dates", () => {
  assert.match(h, /<p class="kg-banner">Free test: practice only, no stake and no prizes\.<\/p>/);   // D-1081 + RL6 (1 Dec): one kg-banner line
  assert.doesNotMatch(h, /Week 5 \(Mon 23 to Sun 29 Nov\)|Matchups start Mon 30 Nov/);
});
