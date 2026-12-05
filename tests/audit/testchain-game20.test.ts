// Task #57: the game 20 test-chain rehearsal (tools/testchain-game20.ts) announces exactly what the mainnet tool would,
// places its test rounds inside game 20's own windows, and reads a game back field by field.
import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../../bot/picks.ts";
import * as G from "../../tools/testchain-game20.ts";

test("the rehearsal announces exactly the config `npm run picks -- announce 20` sends", () => {
  assert.deepEqual({ ...G.GAME20 }, T.buildGameConfig(T.CARDS_GAME));
});

test("test rounds: one open (past the 5-min lock, inside 3 h), one locked, one not open yet, at any minute of the hour", () => {
  for (let m = 0; m < 360; m += 7) {
    const now = Date.UTC(2026, 11, 4, 20, 0, 0) + m * 60000 + 1234;
    const r = G.rounds(now);
    assert.ok(r.ok, `at +${m} min`);
    assert.ok(r.open * 360000 - 300000 > now && r.open * 360000 - 10800000 <= now);
    assert.ok(r.locked * 360000 - 300000 <= now);
    assert.ok(r.far * 360000 - 10800000 > now);
  }
});

test("sameGame: chain reads omit zero values; any other difference is named", () => {
  const chain = { id: 20, name: "More or Fewer Cards", kind: 3, number_min: "1", number_max: "2", lock_mode: 2, round_size: "360000", lead: "300000", ahead: "10800000", max_picks_per_day: 50, enabled: true };
  assert.equal(G.sameGame(chain), "");
  assert.match(G.sameGame({ ...chain, lead: "600000" }), /^lead 600000/);
  assert.match(G.sameGame({ ...chain, enabled: false }), /enabled false/);
  assert.equal(G.sameGame(undefined), "no game");
});

test("it refuses the live node folders", async () => {
  await assert.rejects(G.rehearse("C:\\kpred-node", "http://127.0.0.1:8180"), /LIVE node folder/);
});

test("R-389-1: an error alone is never a PASS; the chain state decides", async () => {
  const boom = async () => { throw new Error("rc limit exceeded"); };
  // the pick DID land (state changed) while the send reported an error → FAIL
  let r = await G.provenRefusal(boom, async () => false);
  assert.equal(r.ok, false);
  assert.match(r.why, /state changed.*rc limit/);
  // no error and nothing changed → FAIL (not a proven refusal)
  r = await G.provenRefusal(async () => {}, async () => true);
  assert.equal(r.ok, false);
  // the contract refused and the state held → PASS, with the reason shown
  r = await G.provenRefusal(async () => { throw new Error("pick: reverted (PICKS: no changes left)"); }, async () => true);
  assert.equal(r.ok, true);
  assert.match(r.why, /no changes left/);
});

test("the spare-ok control round (open + 1) is open too", () => {
  for (let m = 0; m < 360; m += 7) {
    const now = Date.UTC(2026, 11, 4, 20, 0, 0) + m * 60000 + 1234, c = G.rounds(now).open + 1;
    assert.ok(c * 360000 - 300000 > now && c * 360000 - 10800000 <= now, `at +${m} min`);
  }
});
