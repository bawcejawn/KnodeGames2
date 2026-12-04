// Fantasy live ranking (kit B2 liveBoard, Fantasy chat Tue 1 Dec): with "liveBoard": true and parts "d", every run also
// publishes live.json, this week's board rows so far (display only). The open week gets no week file and no vault file.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path"; import fs from "node:fs";
import { fileURLToPath } from "node:url";
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.."); const imp = (p: string) => import(path.join(REPO, p));
const { game } = await imp("games/fantasy/recorder.ts");
const { Replay } = await imp("kit/testing/replay.ts");
const { fakeNode, world } = await imp("kit/testing/fake-nodes.ts");
const { at, DAY, HOUR: H } = await imp("kit/testing/fake-clock.ts");
const P = ["1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","1BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB","1CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC","1DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD","1EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE","1GGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG"];
const GOOD = "1WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW1", NOTEAM = "1NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNN1";
const vhp = { ruleVersion: 4, to: 0, card: (s: any) => ({ ruleVersion: 4, game: 4, round: s.round, producers: P.map((a) => ({ a, credited: "100000000", expected: "100000000", void: false, entry: true, quality: "ok" })) }) };
const m = { ...game, inputsFor: (w: any, c: any) => game.inputsFor(w, { ...c, vhp }), resultOf: (r: any, rd: any, i: any, c: any) => game.resultOf(r, rd, i, { ...c, vhp }) };
const cfg = { slug: "fantasy", game: 4, genesis: at(0), weekMs: 7 * DAY, sundayFunRound: true, payoutRule: "d152", vaultValues: "dense255", entry: { minRounds: 1, minPoints: 1 }, minPts: 0, rowCap: 0, liveWeek: false, roundsCorrectable: false, maxRoundPoints: 90000, inputsFile: true, inputsLeadMs: 2 * DAY, vhpData: true, parts: "d", liveBoard: true };
const T0 = at(0) - 30 * DAY, libAt = (t: number) => Math.floor((t - T0) / 3000) - 60;
const wd: any = world(at(4) - 2 * DAY + H); wd.blockT0 = T0;
wd.gamePlayers = { [GOOD]: { week_stake: "500000000", peak_stake: "500000000" }, [NOTEAM]: { week_stake: "500000000", peak_stake: "500000000" } };
const team = [P[1], P[0], P[2], P[3], P[4]];
wd.picks = { [`4:${at(4) / DAY}`]: [{ player: GOOD, pick: { producers: team, time: String(at(4) - 600000) } }, { player: NOTEAM, pick: { producers: P.slice(0, 3), time: String(at(4) - 600000) } }] };
const rp = new Replay(m, cfg), nodes = () => [fakeNode("a", () => wd), fakeNode("b", () => wd)];
const run = async (t: number) => { wd.time = t; wd.lib = libAt(t); return rp.hour(nodes(), t + 5 * 60000, { vhpLedger: { to: 0 } }); };
test("liveBoard: mid-week, live.json holds this week's rows so far (not final); no open-week file, no vault file", async () => {
  await run(wd.time);
  const h = await run(at(4, 3, 2));
  assert.equal(h.error, undefined, h.error);
  const lj = JSON.parse(fs.readFileSync(path.join(rp.pub, "live.json"), "utf8"));
  assert.deepEqual(Object.keys(lj), ["v", "updated", "live"]);
  assert.equal(lj.v, 1);
  assert.equal(lj.live.week, 4, "this week by the chain's clock");
  assert.equal(lj.live.final, false);
  const g = lj.live.rows.find((r: any) => r.a === GOOD);
  assert.ok(g && g.pts > 0 && g.place === 1, "the team's row so far, ranked");
  assert.ok(lj.live.rows.every((r: any) => r.board === "free"), "stakes aren't read before the week ends (kit B3): one ranking, no Staked board yet");
  assert.ok(!fs.existsSync(path.join(rp.pub, "W004")) && !fs.existsSync(path.join(rp.pub, "W004.json")), "no file for the open week");
  assert.ok(!fs.existsSync(path.join(rp.pub, "vault", "W4.json")), "nothing for the vault from an open week");
});

test("games/fantasy/game.json turns the live ranking on, and the rendered workflow carries it (kit:render)", () => {
  const gj = JSON.parse(fs.readFileSync(path.join(REPO, "games/fantasy/game.json"), "utf8"));
  assert.equal(gj.liveBoard, true);
  assert.notEqual(gj.liveWeek, true, "liveBoard, not liveWeek: the open week itself stays unpublished");
  const yml = fs.readFileSync(path.join(REPO, ".github/workflows/kit-games.yml"), "utf8");
  assert.match(yml, /"slug":"fantasy".*?"liveWeek":false,"liveBoard":true/);
});
