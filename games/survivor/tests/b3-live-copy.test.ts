// B3 (Survivor Season 1, Mon 30 Nov): the open copy of the current week (K4 liveWeek) is written mid-week. The vault's
// stakes are read only after the week ends (RECORDER §2.5), so the open copy doesn't read them: every wallet shows as
// free play and the file says stakesUnread. Before B3 the open copy failed every run ("stakes for week 6 are read only
// after the week has ended"), so Season 1's day results never showed on the page.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { R, timeline, FROM, N, T_FIRST } from "../../../tests/audit/race-ruler.fixture.mjs";
import { kitConfig, loadManifest } from "../../../kit/recorder/manifest.ts";
import { Replay } from "../../../kit/testing/replay.ts";
import { fakeNode, world, type World } from "../../../kit/testing/fake-nodes.ts";
import { at } from "../../../kit/testing/fake-clock.ts";
import { makeGame } from "../recorder.ts";
import * as S from "../math.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const WEEK = 2;                                       // Mon 2 – Sat 7 Nov 2026: inside the test chain
const W = ["a", "b", "c"].map((c) => "1" + c.repeat(33));
const [PA, PB, PC] = ["A", "B", "C"].map((c) => "1" + c.repeat(33));
const cfgAt = () => ({ ...kitConfig(loadManifest("survivor", ROOT)), firstWeek: WEEK });
const nodes = (wd: World): [any, any] => [fakeNode("a", () => wd), fakeNode("b", () => wd)];

function midWeek(staked: string[]): World {
  const wd = world(at(WEEK, 3, 2), { gamePlayers: Object.fromEntries(staked.map((a) => [a, { week_stake: "200000000", peak_stake: "200000000" }])) });
  wd.config.v6_rule_week_plus_one = "1";
  wd.lib = FROM + N - 1;
  wd.blockT0 = T_FIRST - FROM * 3000;
  wd.picks = {};
  const picks: Record<string, string[]> = { [W[0]]: [PA, PB, PC], [W[1]]: [PB, PC, PA], [W[2]]: [PC, PA, PB] };
  for (const [a, xs] of Object.entries(picks)) xs.forEach((p, i) => {
    const day = S.weekStart(WEEK) + i * S.DAY;
    (wd.picks![`3:${day / S.DAY}`] ??= []).push({ player: a, pick: { producers: [p], time: String(day - S.DAY) } });
  });
  return wd;
}

test("B3: Survivor's open copy is written mid-week, with the stakes not read yet (all free play), and the publish check publishes it", async () => {
  const wd = midWeek([W[0]]);                         // a staked wallet: its stake still isn't read mid-week
  const rp = new Replay(makeGame(WEEK) as any, cfgAt());
  const h = await rp.hour(nodes(wd), wd.time + 5 * 60000, { vhpLedger: R.ledger(timeline()) });
  assert.equal(h.error, undefined, h.error);
  const warn = h.result!.alerts.warnings.join(" | ");
  assert.doesNotMatch(warn, /open copy couldn't be written/, warn);
  assert.deepEqual(h.held, [], JSON.stringify(h.held));
  const wk = rp.read("W002.json");
  assert.ok(wk, "the open copy is published");
  assert.equal(wk.state, "open");
  assert.equal(wk.stakesUnread, true, "the file says its stakes weren't read");
  assert.ok(wk.players.every((p: any) => p[1] === "0" && p[2] === "0" && p[3] === 0), "every wallet shows as free play");
  assert.ok(wk.rounds.some((r: any) => r[3] === "s"), "the days decided so far are in it");
  assert.equal(rp.read("vault/W2.json"), null, "no vault file from an open copy");
  assert.equal(rp.read("board.json"), null, "no board from an open copy");
});
