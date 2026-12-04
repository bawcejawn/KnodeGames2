// Picks game 20 (More or Fewer Cards, free play; D-1094, D-1096; New Games config v2.2): the exact config
// `npm run picks -- announce 20` sends. A registered shape can never change, so every field is pinned, and it must match the
// card rules the page and the recorder use (games/overunder/cards.js).
import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../../bot/picks.ts";
import * as C from "../../games/overunder/cards.js";

test("game 20 sends exactly the card values (6-min rounds, lock 5 min before, open 3 h ahead, 1 = More, 2 = Fewer, 50 a day, no changes)", () => {
  assert.deepEqual(T.buildGameConfig(T.CARDS_GAME), {
    id: 20, name: "More or Fewer Cards", kind: 3, list_size: 0, number_min: "1", number_max: "2", lock_mode: 2,
    round_size: "360000", round_offset: "0", lead: "300000", ahead: "10800000",
    max_picks_per_day: 50, max_changes: 0, enabled: true,
  });
});

test("it matches the card rules: game id, round length, lock, the two answers", () => {
  assert.equal(T.CARDS_GAME.id, C.CARD_GAME);
  assert.equal(T.CARDS_GAME.round, C.ROUND_MS);
  assert.equal(T.CARDS_GAME.lead, C.LEAD_MS);
  assert.deepEqual([T.CARDS_GAME.numberMin, T.CARDS_GAME.numberMax], [String(C.MORE), String(C.FEWER)]);
  assert.equal(3600000 / T.CARDS_GAME.round, 10, "10 cards an hour (owner: up to 10 an hour)");
  // card k of hour h plays two hours later; picks open 3 h ahead, so every card of an hour is open from the hour's start
  for (const k of [1, 10]) assert.ok(C.roundTime(C.roundOf(500000, k)) - T.CARDS_GAME.ahead <= 500000 * 3600000);
});

test("the mainnet tool registers it once, appended after 18 and 19 (nothing moved)", () => {
  const ids = T.network(false).games.map((g: any) => g.id);
  assert.deepEqual(ids, [2, 12, 9, 4, 5, 8, 3, 13, 16, 17, 18, 19, 20]);
  assert.equal(new Set(ids).size, ids.length, "no game id twice");
});
