// D-1094 Block X card mode (presentation only): one open block at a time with Back / Next block, the next card after a
// confirmed pick, and a reveal + streak line on the round card from the published results. Same blocks, picks, scoring.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const APP = path.resolve(process.env.APP || ".");
const js = fs.readFileSync(path.join(APP, "web/blockx.js"), "utf8"), html = fs.readFileSync(path.join(APP, "web/blockx.html"), "utf8");
test("one block at a time: Back / Block i of n / Next block, and Show all keeps the old list", () => {
  assert.match(js, /if \(!showAll && cards\.length > 1\) \{/);
  assert.match(js, /"Back"\),\n\s+el\("span", \{ class: "bx-step-n", text: `Block \$\{at \+ 1\} of \$\{rounds\.length\}` \}\),\n\s+el\("button", [^\n]*"Next block"\)\);/);
  assert.match(js, /`Show all \$\{rounds\.length\} open blocks`/);
});
test("after a confirmed pick the next open block is the card shown", () => {
  assert.match(js, /if \(onChain\) \{ const rs = offer\(\), i = rs\.indexOf\(r\); if \(i >= 0 && i \+ 1 < rs\.length\) stepRound = rs\[i \+ 1\]; \}/);
});
test("the reveal line sits on the round card (no button added there) and reads only published results", () => {
  const top = html.slice(html.indexOf('id="stage"'), html.indexOf("</section>", html.indexOf('id="stage"')));
  assert.match(top, /<p class="bx-reveal" id="reveal" aria-live="polite" hidden><\/p>/);
  assert.equal((top.match(/<button\b/g) || []).length, 1, "still one button on the round card");
  const fn = js.slice(js.indexOf("function renderReveal()"), js.indexOf("function renderResults()"));
  assert.doesNotMatch(fn, /fetch\(|innerHTML|localStorage/);
  assert.match(fn, /right in a row/);
  assert.match(js, /function renderResults\(\) \{\n\s+renderReveal\(\);/);
});
