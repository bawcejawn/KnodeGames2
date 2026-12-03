// Repo Lens 5, #220 (#R5-20-1): a FINAL later season week needs a FINAL first week to check its firstStaked against.
// A pending first week can still change, so the list (who can be paid in week 2) could be wrong. Only an open copy
// (display only) may follow a pending first week. Mutation B6 (allow a pending first week for any copy) survived the
// B3 tests without this one. Ships as kit/tests/b3-first-week-final.repolens-r5.test.ts (add it to the kit-suite list).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { exampleGame, exampleCfg } from "../testing/example/index.ts";
import { Replay } from "../testing/replay.ts";
import { fakeNode, world } from "../testing/fake-nodes.ts";
import { at, DAY, HOUR as H } from "../testing/fake-clock.ts";
import { tally, weekShape, checkGame, canon, weekHash } from "../publish/check.inline.mjs";
import type { GameModule } from "../recorder/types.ts";
const A = "1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", B = "1BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB", C = "1CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC", D = "1DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD";
const cfg = { ...exampleCfg(), seasonWeeks: 2 };
const entry = (a: string, staked: boolean, ids: number[]) => ({ address: a, entry: { stake: staked ? "500000000" : "0", peak_stake: staked ? "500000000" : "0", voided: false, answers: ids.map((q) => ({ question_id: q, option: 0 })) } });
function qworld() {
  const wd = world(at(5, 0, 2));
  wd.questions[200] = { week: "3", outcome: 1, lock_time: String(at(4) - DAY) };
  let id = 201;
  const ids: Record<number, number[]> = {};
  for (const wk of [4, 5]) { ids[wk] = []; for (let i = 0; i < 2; i++) { wd.questions[id] = { week: String(wk), outcome: 1, lock_time: String(at(wk) + (i + 1) * DAY) }; ids[wk].push(id++); } }
  wd.next = id;
  wd.players = [];
  wd.playersByWeek = { 4: [entry(A, true, ids[4]), entry(B, false, ids[4])], 5: [entry(A, true, ids[5]), entry(B, false, ids[5])] };
  return wd;
}
const nodes = (wd: any): [any, any] => [fakeNode("a", () => wd), fakeNode("b", () => wd)];
async function weekTo(rp: Replay, wd: any, w: number) {
  wd.time = at(w + 1, 0, 2);
  for (let i = 0; i < 3; i++) { const h = await rp.hour(nodes(wd), wd.time + 5 * 60000); assert.equal(h.error, undefined, h.error); wd.time += H; }
}
const g: GameModule<any, any, any> = exampleGame as any;

test("K1b: a final later season week is held while its first week is only pending (firstStaked can't be checked)", async () => {
  const wd = qworld(), rp = new Replay(g, cfg);
  await weekTo(rp, wd, 4);
  await weekTo(rp, wd, 5);
  const w4 = rp.read("W004.json"), w5 = rp.read("W005.json");
  assert.equal(w4.state, "final"); assert.equal(w5.state, "final");
  const pub = rp.pub, inDir = fs.mkdtempSync(path.join(rp.root, "pending-first-"));
  const prev4 = fs.readFileSync(path.join(pub, "W004.json"), "utf8"), prev5 = fs.readFileSync(path.join(pub, "W005.json"), "utf8");
  try {
    // the published first week is (still) pending; the incoming week 5 is final
    fs.writeFileSync(path.join(pub, "W004.json"), canon({ ...w4, state: "pending" }));
    fs.rmSync(path.join(pub, "W005.json"));
    fs.writeFileSync(path.join(inDir, "W005.json"), canon(w5));
    const r = checkGame(cfg, inDir, pub, w5.seen.at + 60000, "", null);
    assert.ok(r.held.some((x: any) => x.name === "W005.json" && /season's first week \(4\) isn't final/.test(x.why)), JSON.stringify(r.held));
  } finally {
    fs.writeFileSync(path.join(pub, "W004.json"), prev4); fs.writeFileSync(path.join(pub, "W005.json"), prev5);
  }
});
