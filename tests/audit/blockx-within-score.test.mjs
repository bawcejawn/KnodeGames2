// Block X within-N scoring core (local; inputs pending the Ruler's yes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreWithin, sharesOf } from "../../bot/games/blockx-within.ts";
import { createRequire } from "node:module";
const W = createRequire(import.meta.url)("../../web/within-worth.js");

const card = { producers: [
  { a: "A", entry: true, k: "186000", form: "1000000" },
  { a: "B", entry: true, k: "49000", form: "1000000" },
  { a: "C", entry: true, k: "760000", form: "1000000" },
  { a: "E", entry: true, k: "5000", form: "100" },           // below the 97% form line: outside the core
  { a: "D", entry: false, k: "1000", form: "1000000" },
] };
const sig = (x) => [x, "Z", "Z", "Z", "Z", "Z", "Z", "Z", "Z", "Z"];

test("shares come from the entry field; the top is the core's biggest k", () => {
  // Σk over entry = 1,000,000 (D has no entry), so s = k; the form median is 1,000,000, so E (form 100) is outside the core.
  assert.deepEqual(sharesOf(card, "A"), { s: 186000, top: 760000 });
  assert.deepEqual(sharesOf(card, "B"), { s: 49000, top: 760000 });
  assert.deepEqual(sharesOf(card, "E"), { s: 5000, top: 760000 });
  assert.equal(sharesOf(card, "D"), null);
  assert.equal(sharesOf(card, "nobody"), null);
});
test("a hit anywhere in X … X+N−1 scores the worth rule; X+N does not count", () => {
  const s = ["Z", "Z", "Z", "Z", "B", "Y", "Y", "Y", "Y", "Y"];
  const w = W.worthThousandths(49000, 760000, 5, 120);
  assert.deepEqual(scoreWithin(card, "B", s, 5, 120), { hit: true, worth: w, pts10: w, why: null });
  const late = ["Z", "Z", "Z", "Z", "Z", "B", "Y", "Y", "Y", "Y"];
  assert.equal(scoreWithin(card, "B", late, 5, 120).hit, false);
  assert.equal(scoreWithin(card, "B", late, 10, 120).hit, true);
});
test("no entry = 0; a void target = 0; too few signers throws", () => {
  assert.equal(scoreWithin(card, "D", sig("D"), 5, 120).worth, 0);
  assert.equal(scoreWithin(card, "A", sig("A"), 10, 120, true).worth, 0);
  assert.throws(() => scoreWithin(card, "A", ["A"], 5, 120));
});
test("pts10 = worth × X's credit, floored", () => {
  const r = scoreWithin(card, "B", sig("B"), 10, 120, false, 500000n);
  assert.equal(r.pts10, Math.floor(r.worth / 2));
  assert.throws(() => scoreWithin(card, "B", sig("B"), 10, 120, false, 1000001n));
  assert.equal(W.worthThousandths(1, 999999, 5, 120), 16800, "a tiny producer at cap 120: 0.7 × 120 ÷ 5 = 16.8 base = 1,680 points");
});
