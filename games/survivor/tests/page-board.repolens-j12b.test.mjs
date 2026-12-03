// Repo Lens #J-12b (PR #332 @ ee723070), J12b-2: the page puts a week-2-only staker on Free play (owner 16 Nov, J12-1,
// option a): survivor.js seasonView takes the staked board from the season's FIRST week only. Mutation check: removing
// `if (wk === weeks[0])` passes every other test; this one fails. Put in games/survivor/tests/.
import { test } from "node:test";
import assert from "node:assert/strict";
const { seasonView } = (await import("./load-page.mjs")).page;

const A = "1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", C = "1CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC";
// [wallet, ?, peak stake, voided], as the kit's week file players; min 1 VHP in base units.
const MIN = "100000000";
const wk = (players, rows) => ({ players, min: MIN, fallbacks: [], pk: new Map(), rounds: [["d1", 0, null, "s", rows]] });
const pts = (1 * 3 + 2) * 2 ** 14 + 500;                // one day lasted, 2 lives, total 500 (math.js standingOf)

test("J12b-2: the page's staked board is the first week's stakers; a week-2-only stake leaves the wallet on Free play", () => {
  const w1 = wk([[A, "", MIN, 0], [C, "", "0", 0]], [[A, pts], [C, pts]]);
  const w2 = wk([[A, "", MIN, 0], [C, "", MIN, 0]], [[A, pts], [C, pts]]);
  const v = seasonView([w1, w2]);
  const board = Object.fromEntries(v.players.map((x) => [x.a, x.board]));
  assert.equal(board[A], "staked");
  assert.equal(board[C], "free", "C staked only in the season's second week");
});

// AB-070 (D-1015, kit B3): a wallet staked in the season's first week that withdraws mid-week (voided) keeps the Staked
// board, as the kit's seasonStaked does now; and an open copy with stakesUnread (B3) is passed through to the view.
test("AB-070: a first-week staker that withdrew (voided) stays on the Staked board; B3 stakesUnread reaches the view", async () => {
  const { weekFromFile, STAKES_UNREAD } = (await import("./load-page.mjs")).page;
  const w1 = wk([[A, "0", MIN, 1], [C, "", "0", 0]], [[A, pts], [C, pts]]);
  const v = seasonView([w1]);
  assert.equal(Object.fromEntries(v.players.map((x) => [x.a, x.board]))[A], "staked", "voided ignored for the board");
  assert.equal(v.stakesUnread, false);
  const open = weekFromFile({ week: 6, start: 0, state: "open", min: MIN, players: [[A, "0", "0", 0]], rounds: [["d1", 0, null, "s", [[0, pts]]]], stakesUnread: true });
  assert.equal(seasonView([open]).stakesUnread, true);
  assert.match(STAKES_UNREAD, /^Stakes show after the week ends/);
});

// Vault (Tue 1 Dec, §6): the first-week rule is said before a player stakes: in the rules and next to the Stake link.
test("Vault words: a stake that misses week 1 can't win that season", async () => {
  const fs = await import("node:fs");
  const html = fs.readFileSync(new URL("../../../web/survivor.html", import.meta.url), "utf8");
  const W = "To be paid in a Survivor season, make a pick in its first week. A stake that misses week 1 can't win that season, and you can withdraw it at any time.";
  assert.equal(html.split(W).length - 1, 2, "once in the rules, once by the Stake link");
  assert.ok(/<div id="stake-link" hidden><p class="note">To be paid/.test(html), "shown with the Stake link only when staking is open");
});
