// Cache check, Tue 1 Dec: GitHub's raw server kept index.json ~4-5 minutes after the 00:00 UTC round was pushed, while
// the brand-new round file was fresh within a minute. While a round is awaited, the page also asks for that round's file
// by name ("questions/W006-D2-00.json"), so the questions show without waiting for the index.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const APP = process.env.APP || ".";
const app = fs.readFileSync(`${APP}/web/app.js`, "utf8");
const cut = (from, to) => { const s = app.indexOf(from), e = app.indexOf(to, s); assert.ok(s > 0 && e > s, from); return app.slice(s, e); };

function load(questions = [], files = []) {
  const src = [
    cut("  const ROUNDS = [", "\n", 0),
    cut("  function roundsOfDay(d) {", "  /** Each round's UTC hour"),
    cut("  function roundsAt(now) {", "  /** This week's rounds that closed"),
    cut("  const FAST_CHECK_MS", "  /** Final: the chain recorded"),
  ].join("\n");
  const genesis = Date.UTC(2026, 9, 19);   // a Monday 00:00 UTC (week 0 day 1)
  const ctx = { S: { genesis, questions, files }, num: Number };
  vm.runInNewContext(`${src}\nthis.roundFileAwaited = roundFileAwaited;`, ctx);
  return { f: ctx.roundFileAwaited, genesis };
}
const at = (g, week, day, h, m = 0) => g + ((week * 7 + day - 1) * 24 + h) * 3600000 + m * 60000;

test("just after the 00:00 UTC round opens, the page asks for that round's file by name", () => {
  const { f, genesis } = load();
  assert.equal(f(at(genesis, 6, 2, 0, 3)), "questions/W006-D2-00.json");
  assert.equal(f(at(genesis, 6, 2, 12, 1)), "questions/W006-D2.json", "the 12:00 round has no suffix");
});

test("not once its questions are on the page, not after 20 minutes, not on Sunday", () => {
  const { genesis } = load();
  const lock = at(genesis, 6, 2, 12);
  assert.equal(load([{ lockTime: lock }]).f(at(genesis, 6, 2, 0, 3)), null, "questions already here");
  assert.equal(load().f(at(genesis, 6, 2, 0, 21)), null, "past the 20 minutes");
  assert.equal(load().f(at(genesis, 6, 7, 0, 3)), null, "Sunday has no round");
});

test("loadQuestions adds the awaited file to the list and never retries a missing one in the older pass", () => {
  assert.match(app, /const probe = roundFileAwaited\(nowMs\(\)\);\n    if \(probe && !days\.includes\(probe\)\) days\.push\(probe\);/);
  assert.match(app, /days\.filter\(\(f\) => !curNames\.has\(f\) && f !== probe\)/);
});
