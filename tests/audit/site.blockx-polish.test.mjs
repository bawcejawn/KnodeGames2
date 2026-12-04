// D-1081 (owner feedback, Block X): the top of the page is this round, your pick and ONE button; everything else (the
// picker for later rounds, your week, results, leaderboard, the ruler, rules) is folded.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const APP = path.resolve(process.env.APP || ".");
const html = fs.readFileSync(path.join(APP, "web/blockx.html"), "utf8"), js = fs.readFileSync(path.join(APP, "web/blockx.js"), "utf8");
const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
const top = main.slice(0, main.indexOf('<details class="bx-how bx-more kg-more" id="pick-box" open>'));

test("the top: the round (stage), your pick, and exactly one button", () => {
  assert.ok(top.includes('id="stage"') && top.includes('id="your-pick"') && top.includes('id="cta"'));
  assert.equal((top.match(/<button\b/g) || []).length, 1, "one button above the folds");
  assert.ok(top.indexOf('id="your-pick"') < top.indexOf('id="cta"'), "your pick sits right above the button");
  for (const id of ["you", "targets-box", "results-box", "board-box", "blockx-stake", "mults", "ruler-box", "how"]) assert.ok(!top.includes(`id="${id}"`), `${id} is folded`);
});
test("the folds: the picker under 'Pick this round…', the rest under one 'More'", () => {
  const pick = main.slice(main.indexOf('id="pick-box"'), main.indexOf('id="more-all"'));
  assert.ok(pick.includes('id="targets-box"'));
  assert.ok(main.indexOf('id="pick-box" open>') > 0, "the picker starts open so the cards show (#291)");
  assert.ok(!/id="more-all"[^>]*\bopen\b/.test(main), "More stays folded");
  const more = main.slice(main.indexOf('id="more-all"'));
  for (const id of ["you", "results-box", "board-box", "blockx-stake", "mults", "ruler-box", "how"]) assert.ok(more.includes(`id="${id}"`), `${id} under More`);
});
test("the button opens the picker; Rules opens More and How it works; your pick is written every render", () => {
  assert.match(js, /function goPick\(\) \{\n\s+const box = \$\("pick-box"\); if \(box\) box\.open = true;/);
  assert.match(js, /if \(\$\("more-all"\)\) \$\("more-all"\)\.open = true; d\.open = true;/);
  assert.match(js, /\$\("your-pick"\)\.textContent = mineP \? `Your \$\{pickKind \? `Within \$\{pickKind\} ` : ""\}pick: \$\{nameOf\(mineP\)\}` : "You haven't picked this round yet\."/);   // D-1099: says which kind
});
