// Block X within 5 / within 10, data piece (dark): with BLOCKX_WITHIN_FROM set to a start block, every target at or after
// it records the signers of blocks X+1 … X+9 read on both nodes; switched off, the files are byte for byte today's.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const APP = process.env.APP || ".";
const { run, withinFrom, WITHIN_SPAN } = await import(path.resolve(APP, "bot/games/blockx.ts"));
const M = globalThis.KRaceMath, X = globalThis.KBlockX;
const BIG = "1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", MID = "1BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB", SMALL = "1CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC";
const ALICE = "1DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD";
const W3 = M.weekStart(3), H0 = 48_000_000, T = (h) => W3 + 3600000 + (h - H0) * 3000;
const signerOf = (h) => (h % 3 === 0 ? MID : h % 3 === 1 ? BIG : SMALL);
const blockOf = (tamper = null) => async (node, h) => ({ signer: node === "check" && h === tamper ? ALICE : signerOf(h), time: T(h) });
const picksOf = async (node, r) => [{ player: ALICE, producer: MID, time: T(r * X.ROUND) - 3600000 }];
const rankedOf = async (who) => new Set(who);
const CARD = { at: 0, c: 1, blocksPerRace: 7200, fairness: null, field: [{ a: BIG, vhp: 2000, k: 600, h: 1 }, { a: MID, vhp: 1000, k: 300, h: 2 }], paddock: [{ a: SMALL, vhp: 10, k: 3 }] };
function raceDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "race-"));
  for (const w of [2, 3, 4]) {
    const races = [];
    for (let t = M.weekStart(w); t < M.weekStart(w + 1); t += M.RACE) { const i = M.raceIndex(t); races.push({ id: M.raceId(i), start: t, end: t + M.RACE, cards: Array.from({ length: 6 }, (_, l) => ({ ...CARD, samples: 36, at: t + l * 3600000 + 37 * 60000 })) }); }
    fs.writeFileSync(path.join(d, `W${String(w).padStart(3, "0")}.json`), JSON.stringify({ v: 1, week: w, start: M.weekStart(w), end: M.weekStart(w + 1), races }));
  }
  return d;
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bxn-"));
const quiet = async (f) => { const log = console.log; console.log = () => {}; try { return await f(); } finally { console.log = log; } };
const lib = H0 + 10 * X.ROUND + 50;
const go = (withinFrom, extra = {}) => {
  const out = tmp(), rd = raceDir();
  return quiet(() => run({ p: "main", check: "check", out, raceDir: rd, picksContract: "1P", blockOf: blockOf(), picksOf, rankedOf, head: { height: lib + 60, time: T(lib + 60), lib }, withinFrom, ...extra }))
    .then((r) => ({ r, out, files: Object.fromEntries(fs.readdirSync(out).filter((f) => f.endsWith(".json")).map((f) => [f, fs.readFileSync(path.join(out, f), "utf8")])) }));
};

test("the switch: off or a whole block number; anything else stops the run", () => {
  assert.equal(withinFrom(""), null); assert.equal(withinFrom("off"), null); assert.equal(withinFrom(" 48012000 "), 48012000);
  for (const bad of ["0", "-5", "1e6", "on", "12.5", "1234567890123"]) assert.throws(() => withinFrom(bad));
  assert.equal(WITHIN_SPAN, 9);
});

test("switched off (null): every file is byte for byte what it is today, no `next` anywhere", async () => {
  const a = await go(null), b = await go(undefined);
  delete process.env.BLOCKX_WITHIN_FROM;
  assert.deepEqual(Object.keys(a.files).sort(), Object.keys(b.files).sort());
  for (const f of Object.keys(a.files)) if (!/board|index/.test(f)) assert.equal(a.files[f], b.files[f], f);
  assert.doesNotMatch(a.files["W003.json"], /"next"/);
});

test("on from a start block: targets at or after it carry the 9 signers after X; earlier targets don't", async () => {
  const start = (H0 / X.ROUND + 6) * X.ROUND;
  const { r, files } = await go(start);
  assert.deepEqual(r.problems, []);
  const wf = JSON.parse(files["W003.json"]);
  const late = wf.targets.filter((t) => t.height >= start), early = wf.targets.filter((t) => t.height < start);
  assert.ok(late.length >= 3 && early.length >= 3);
  for (const t of late) assert.deepEqual(t.next, Array.from({ length: 9 }, (_, k) => signerOf(t.height + 1 + k)));
  for (const t of early) assert.equal(t.next, undefined);
});

test("a target waits until X+9 is irreversible", async () => {
  const start = (H0 / X.ROUND + 10) * X.ROUND;   // the last irreversible target is lib − 50, so X+9 is irreversible: shift lib
  const out = tmp(), rd = raceDir(), lib2 = start + 5;
  const r = await quiet(() => run({ p: "main", check: "check", out, raceDir: rd, picksContract: "1P", blockOf: blockOf(), picksOf, rankedOf, head: { height: lib2 + 60, time: T(lib2 + 60), lib: lib2 }, withinFrom: start }));
  assert.ok(r.problems.some((p) => p.includes(`block ${start}: waiting for blocks ${start + 1} to ${start + 9} to be irreversible`)), r.problems.join("\n"));
  const wf = JSON.parse(fs.readFileSync(path.join(out, "W003.json"), "utf8"));
  assert.ok(!wf.targets.some((t) => t.height === start), "not recorded yet");
});

test("the two nodes disagree about a window signer: not recorded this run", async () => {
  const start = (H0 / X.ROUND + 6) * X.ROUND;
  const out = tmp(), rd = raceDir();
  const r = await quiet(() => run({ p: "main", check: "check", out, raceDir: rd, picksContract: "1P", blockOf: blockOf(start + 4), picksOf, rankedOf, head: { height: lib + 60, time: T(lib + 60), lib }, withinFrom: start }));
  assert.ok(r.problems.some((p) => p.includes(`block ${start}: the two nodes disagree about a signer of blocks ${start + 1} to ${start + 9}`)), r.problems.join("\n"));
  const wf = JSON.parse(fs.readFileSync(path.join(out, "W003.json"), "utf8"));
  assert.ok(!wf.targets.some((t) => t.height === start));
});

// ── the within 5 / within 10 picks (games 18 and 19) ──
const BOB = "1EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE";
const wPicksOf = (tamperGame = null) => async (node, r, g) => {
  if (g === 18) return node === "check" && tamperGame === 18 ? [] : [{ player: BOB, producer: SMALL, time: T(r * X.ROUND) - 60000 }];
  if (g === 19) return [{ player: ALICE, producer: BIG, time: T(r * X.ROUND) - 60000 }, { player: BOB, producer: MID, time: T(H0) }];
  return picksOf(node, r);
};
test("within picks: games 18 and 19 recorded per target from the start block, picks before the start block's time dropped", async () => {
  const start = (H0 / X.ROUND + 6) * X.ROUND;
  const { r, files } = await go(start, { picksOf: wPicksOf() });
  assert.deepEqual(r.problems, []);
  const wf = JSON.parse(files["W003.json"]);
  const late = wf.targets.filter((t) => t.height >= start), early = wf.targets.filter((t) => t.height < start);
  for (const t of late) {
    if (t.height === start) { assert.deepEqual([t.w5, t.w10], [[], []], "the start target's own picks were sent before it: none count"); continue; }
    assert.deepEqual(t.w5, [[BOB, SMALL, T(t.height) - 60000, 1]]);
    assert.deepEqual(t.w10, [[ALICE, BIG, T(t.height) - 60000, 1]], "BOB's game-19 pick was sent before the start block: dropped");
  }
  for (const t of early) { assert.equal(t.w5, undefined); assert.equal(t.w10, undefined); }
});
test("within picks: the two nodes disagree about game 18's picks: not recorded this run", async () => {
  const start = (H0 / X.ROUND + 6) * X.ROUND;
  const { r, files } = await go(start, { picksOf: wPicksOf(18) });
  assert.ok(r.problems.some((p) => p.includes(`block ${start}: the two nodes disagree about the within 5 / within 10 picks`)), r.problems.join("\n"));
  assert.ok(!JSON.parse(files["W003.json"]).targets.some((t) => t.height >= start));
});
test("within picks: switched off, games 18 and 19 are never read", async () => {
  const seen = new Set();
  await go(null, { picksOf: async (node, r, g) => { seen.add(g); return picksOf(node, r); } });
  assert.ok(!seen.has(18) && !seen.has(19), [...seen].join(","));
});
