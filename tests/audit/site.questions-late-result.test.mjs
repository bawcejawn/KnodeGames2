// M-982: a closed question waiting for its result says so in plain words: "Result in ~…" before it is due, "Result being
// posted" just after, and "Result coming soon: the check is running late" from 15 minutes after it was due (never "~0m").
// Player text on the Questions page uses "cut" / "mark", not "line"; the Test-week note drops its old date.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const APP = process.env.APP || ".";
const app = fs.readFileSync(`${APP}/web/app.js`, "utf8"), html = fs.readFileSync(`${APP}/web/index.html`, "utf8");
const start = app.indexOf("  const LATE_RESULT_MS"), end = app.indexOf("  const duration = (ms) => {");
const durEnd = app.indexOf("\n  };", end) + 5;

function load(height) {
  const ctx = { S: { height }, BLOCK_MS: 3080 };
  vm.runInNewContext(`${app.slice(end, durEnd)}\n${app.slice(start, end)}\nthis.resultWait = resultWait;`, ctx);
  return ctx.resultWait;
}
const q = { windowEnd: 1000 };   // the result is due at block 1060

test("before it is due: an estimate", () => {
  assert.match(load(1000)(q), /^Result in ~\d+m$/);
});
test("just after it is due: being posted (never ~0m)", () => {
  assert.equal(load(1060)(q), "Result being posted");
  assert.equal(load(1060 + 250)(q), "Result being posted", "~13 minutes late");
});
test("15 minutes after it was due: running late, in plain words", () => {
  assert.equal(load(1060 + 300)(q), "Result coming soon: the check is running late");
  assert.equal(load(1060 + 5000)(q), "Result coming soon: the check is running late");
});
test("the card and the results view both use it", () => {
  assert.equal(app.split(", resultWait(q))").length - 1, 2, "the card badge and the results line");
  assert.doesNotMatch(app, /S\.height > q\.windowEnd \? "Result being posted"/);
});
test("the Test-week note has no old date and no 'pool'", () => {
  assert.doesNotMatch(app, /Week 4 starts Monday 16 November/);
  assert.match(app, /"Test week: practice standings\. Points counted as usual, but this week had no rewards or prizes; its rewards were added to Week 4's\."/);
});
test("no 'line' in Questions player text", () => {
  for (const bad of [/missed the line/, /winners' line/i, /the line is \$\{/, /title: `line \$\{/]) assert.doesNotMatch(app, bad);
  assert.match(html, /ties at the cut win too/);
  assert.doesNotMatch(html, /ties at the line/);
});
