// Block X one board with within 5 / within 10 (proposal v4 §5, V318-1): pts10 (tenths) summed as integers when any row has
// it; with none, exactly today's whole-point board.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
const APP = path.resolve(process.env.APP || ".");
await import(path.join(APP, "bot/games/blockx.ts"));   // loads the shared math (globalThis.KBlockX)
const X = globalThis.KBlockX;
const A = "1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", B = "1BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB", C = "1CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC";
const D0 = Date.UTC(2026, 11, 7), day = (k) => D0 + k * 86400000;
const row = (player, h, k, pts, correct, pts10) => ({ player, height: h, time: day(k), pickTime: day(k), correct, pts, ...(pts10 === undefined ? {} : { pts10 }) });

test("no pts10 anywhere: today's board, no pts10 key", () => {
  const rows = [row(A, 10, 0, 100, true), row(B, 11, 1, 100, true), row(A, 12, 2, 0, false)];
  const b = X.places(X.board(rows));
  assert.deepEqual(b.map((x) => [x.player, x.pts, x.correct, x.place]), [[A, 100, 1, 1], [B, 100, 1, 2]], "same points and correct picks: the earlier last correct pick (A's block 10) ranks first");
  assert.ok(b.every((x) => !("pts10" in x)));
});
test("tenths: exact ties tie, one tenth apart doesn't; totals are integers; pts = tenths rounded half up", () => {
  // A: one exact pick of 20 points (200 tenths). B: two within-5 hits of 100 tenths each. C: 199 tenths.
  const rows = [row(A, 10, 0, 20, true, 200), row(B, 10, 0, 10, true, 100), row(B, 10, 1, 10, true, 100), row(C, 10, 0, 20, true, 199)];
  const b = X.places(X.board(rows));
  const by = Object.fromEntries(b.map((x) => [x.player, x]));
  assert.equal(by[A].pts10, 200); assert.equal(by[B].pts10, 200); assert.equal(by[C].pts10, 199);
  assert.equal(by[C].pts, 20, "199 tenths shows as 20 points (half up)");
  // A and B tie on points; B has 2 correct picks against A's 1, so B ranks first (the existing tie order).
  assert.deepEqual(b.map((x) => [x.player, x.place]), [[B, 1], [A, 2], [C, 3]]);
  const same = X.places(X.board([row(A, 10, 0, 20, true, 200), row(B, 10, 0, 20, true, 200)]));
  assert.deepEqual(same.map((x) => x.place), [1, 1], "equal tenths, picks and last correct share a place");
});
test("mixed or bad pts10 rows throw (never a board on mixed units)", () => {
  assert.throws(() => X.board([row(A, 10, 0, 20, true, 200), row(B, 10, 0, 20, true)]));
  assert.throws(() => X.board([row(A, 10, 0, 20, true, 20.5)]));
  assert.throws(() => X.board([row(A, 10, 0, 20, true, -1)]));
});
test("prizes: eligibility on pts10 > 0 when the board has it", () => {
  const rows = [0, 1, 2].flatMap((k) => [row(A, 10 + k, k, 0, true, 1), row(B, 10 + k, k, 0, false, 0)]);
  const p = X.prizes(rows);
  assert.deepEqual(p.map((x) => x.player), [A], "A has 3 tenths (0 whole points) and still counts; B has none");
});
