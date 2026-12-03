// B3 (Survivor's kit needs, D-212, Repo Lens #J-12 J12-1/J12-2/J12b-3; spec claude/survivor/SPEC-K1B-FIRSTSTAKED):
//  K1b: firstStaked in the season context: the wallets with a counted stake in the season's FIRST week; in the season's
//       later weeks the week file names them (firstStaked) and only they can be paid (tally: staked rows and the staked
//       board); the publish check rebuilds them from the first week's file.
//  AB-070 (D-1015): the season's board ignores voided (a mid-season withdrawal keeps it); payment still skips voided.
//  K9:  ctx.decided in inputsFor and resultOf: the season's published rounds by id, "card" or "fallback".
//  Non-season games: no new key, no ctx.decided.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { exampleGame, exampleCfg } from "../testing/example/index.ts";
import { Replay } from "../testing/replay.ts";
import { fakeNode, world } from "../testing/fake-nodes.ts";
import { at, DAY, HOUR as H } from "../testing/fake-clock.ts";
import { tally, weekShape, checkGame, canon, weekHash } from "../publish/check.inline.mjs";
import type { GameModule, SeasonCtx } from "../recorder/types.ts";

const A = "1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", B = "1BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB", C = "1CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC", D = "1DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD";
const weekOf = (ms: number) => Math.floor((ms - at(0)) / (7 * DAY));
const seen = new Map<number, SeasonCtx>();
const decidedSeen = new Map<number, Map<string, string> | undefined>();
const g: GameModule<any, any, any> = {
  ...exampleGame,
  async resultOf(round, read, inputs, ctx) {
    decidedSeen.set(weekOf(round.locksAt), (ctx as any)?.decided);
    return exampleGame.resultOf(round, read, inputs, ctx);
  },
  scoreRound(round, picks, result, inputs, state, season) {
    if (season) seen.set(weekOf(round.locksAt), season);
    return exampleGame.scoreRound(round, picks, result, inputs, state);
  },
};
const cfg = { ...exampleCfg(), seasonWeeks: 2 };
const entry = (a: string, staked: boolean, ids: number[], voided = false) => ({ address: a, entry: { stake: staked ? "500000000" : "0", peak_stake: staked ? "500000000" : "0", voided, answers: ids.map((q) => ({ question_id: q, option: 0 })) } });

function qworld() {
  const wd = world(at(5, 0, 2));
  wd.questions[200] = { week: "3", outcome: 1, lock_time: String(at(4) - DAY) };
  let id = 201;
  const ids: Record<number, number[]> = {};
  for (const wk of [4, 5, 6]) { ids[wk] = []; for (let i = 0; i < 2; i++) { wd.questions[id] = { week: String(wk), outcome: 1, lock_time: String(at(wk) + (i + 1) * DAY) }; ids[wk].push(id++); } }
  wd.next = id;
  wd.players = [];
  wd.playersByWeek = {
    4: [entry(A, true, ids[4]), entry(B, false, ids[4]), entry(D, true, ids[4], true)], // A stakes; D stakes, then withdraws (voided)
    5: [entry(A, true, ids[5]), entry(B, false, ids[5]), entry(C, true, ids[5])],  // C stakes only in its second week
    6: [entry(B, true, ids[6]), entry(C, true, ids[6])],                           // a new season
  };
  return wd;
}
const nodes = (wd: any): [any, any] => [fakeNode("a", () => wd), fakeNode("b", () => wd)];
async function weekTo(rp: Replay, wd: any, w: number) {
  wd.time = at(w + 1, 0, 2);
  let h;
  for (let i = 0; i < 3; i++) { h = await rp.hour(nodes(wd), wd.time + 5 * 60000); assert.equal(h.error, undefined, h.error); wd.time += H; }
  return h!;
}

test("K1b: a season's second week names the first week's stakers; a second-week-only staker gets no staked row or staked board", async () => {
  seen.clear();
  const wd = qworld(), rp = new Replay(g, cfg);
  await weekTo(rp, wd, 4);
  const w4 = rp.read("W004.json");
  assert.equal(w4.state, "final");
  assert.equal(w4.firstStaked, undefined, "the season's first week has no firstStaked key");
  assert.deepEqual([...seen.get(4)!.firstStaked].sort(), [A, D], "in the first week, firstStaked = this week's season stakers");
  assert.deepEqual([...seen.get(4)!.seasonStaked].sort(), [A, D], "AB-070: D withdrew mid-week but keeps the season's staked board");
  assert.deepEqual(rp.read("vault/W4.json").rows.map((x: any) => x.player), [A], "AB-070: D (voided) still gets no paid row");
  const h = await weekTo(rp, wd, 5);
  assert.deepEqual(h.held, [], JSON.stringify(h.held));
  const w5 = rp.read("W005.json");
  assert.equal(w5.state, "final");
  assert.deepEqual(w5.firstStaked, [A, D], "week 5's file names the season's first-week stakers (D too: AB-070)");
  assert.deepEqual([...seen.get(5)!.seasonStaked].sort(), [A, C, D], "seasonStaked spans the season (K1)");
  assert.deepEqual([...seen.get(5)!.firstStaked].sort(), [A, D]);
  const t = tally(w5, cfg);
  const c = t.rows.find((r: any) => r.a === C)!;
  assert.equal(c.staked, false, "C staked only in week 5: no staked row");
  assert.equal(c.board, "free", "C's points stay on the free board");
  assert.equal(c.free, false, "and C takes no free prize (its peak is at least the min)");
  const v = rp.read("vault/W5.json");
  assert.ok(v, "the vault file is written");
  assert.deepEqual(v.rows.map((x: any) => x.player), [A], "the vault file pays only the first-week staker");
  await weekTo(rp, wd, 6);
  const w6 = rp.read("W006.json");
  assert.equal(w6.season, 6);
  assert.equal(w6.firstStaked, undefined, "a new season's first week: no firstStaked");
  assert.deepEqual([...seen.get(6)!.firstStaked].sort(), [B, C]);
});

test("K1b: the publish check requires firstStaked in a season's later weeks only, and holds one that isn't the first week's", async () => {
  const wd = qworld(), rp = new Replay(g, cfg);
  await weekTo(rp, wd, 4);
  await weekTo(rp, wd, 5);
  const w4 = rp.read("W004.json"), w5 = rp.read("W005.json");
  assert.equal(weekShape(w5, "W005.json", cfg), "");
  const { firstStaked, ...noFirst } = w5; void firstStaked;
  assert.match(weekShape(noFirst, "W005.json", cfg), /must name its first-week stakers/);
  assert.match(weekShape({ ...w4, firstStaked: [A] }, "W004.json", cfg), /firstStaked outside a season's later week/);
  assert.match(weekShape({ ...w5, firstStaked: [C, A] }, "W005.json", cfg), /bad firstStaked/);
  assert.match(weekShape({ ...w5, stakesUnread: true }, "W005.json", cfg), /only an open copy's/);
  // A recorder run that names the wrong first-week stakers is held (rebuilt from W004.json).
  const pub = rp.pub, inDir = fs.mkdtempSync(path.join(rp.root, "tamper-"));
  const prevW5 = fs.readFileSync(path.join(pub, "W005.json"), "utf8");
  fs.rmSync(path.join(pub, "W005.json"));
  const bad = { ...w5, firstStaked: [A, C, D].sort() };
  bad.seen = { hash: weekHash(bad), at: w5.seen.at };
  fs.writeFileSync(path.join(inDir, "W005.json"), canon(bad));
  const r = checkGame(cfg, inDir, pub, w5.seen.at + 60000, "", null);
  assert.ok(r.held.some((x: any) => x.name === "W005.json" && /firstStaked isn't week 4's season stakers/.test(x.why)), JSON.stringify(r.held));
  fs.writeFileSync(path.join(pub, "W005.json"), prevW5);
});

test("K9: ctx.decided has the season's published rounds ('card'), only for a season game", async () => {
  decidedSeen.clear();
  const wd = qworld(), rp = new Replay(g, cfg);
  await weekTo(rp, wd, 4);
  await weekTo(rp, wd, 5);
  const d5 = decidedSeen.get(5);
  assert.ok(d5 instanceof Map, "a season game's resultOf gets ctx.decided");
  for (const r of rp.read("W004.json").rounds) if (r[3] !== "p") assert.equal(d5!.get(r[0]), "card", `week 4's round ${r[0]} (earlier in the season)`);
  for (const r of rp.read("W005.json").rounds) if (r[3] !== "p") assert.equal(d5!.get(r[0]), "card", `week 5's own published round ${r[0]}`);
  decidedSeen.clear();
  const rp2 = new Replay(g, exampleCfg()), wd2 = qworld();
  await weekTo(rp2, wd2, 4);
  assert.ok(decidedSeen.size > 0);
  for (const v of decidedSeen.values()) assert.equal(v, undefined, "no ctx.decided for a game without seasons");
  assert.equal(rp2.read("W004.json").firstStaked, undefined);
});
