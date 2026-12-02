// More or Fewer joins the vault from week 7 (vault game-apply 16, Mon 30 Nov): the Rules say so in plain words, with
// Vault's owner-node line (D-870), and no longer say "staking comes later" or "TEST".
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../../../web/overunder.html", import.meta.url), "utf8");
const prizes = html.slice(html.indexOf("<b>Prizes.</b>"), html.indexOf("</p>", html.indexOf("<b>Prizes.</b>")));

test("the Prizes rule says when staking starts, that rewards can be zero, and that stakes can always be withdrawn", () => {
  assert.match(prizes, /joins the vault from week 7 \(Sun 6 Dec, 7 PM ET\)/);
  assert.match(prizes, /which can be zero/);
  assert.match(prizes, /you can always withdraw it/);
  assert.match(prizes, /Knode Games' own wallets don't play More or Fewer for prizes/);
  // owner's choice (b): a public note on the owner's nodes, matching the code (recorder.ts: the pool node never plays)
  assert.match(prizes, /swap desk node and the owner's node: they play like any other producer/);
  assert.match(prizes, /the vault's own pool node doesn't play/);
  assert.doesNotMatch(prizes, /Staking comes later|This is a TEST/);
  assert.doesNotMatch(prizes, /\b(payout|wager|odds|pot|bet)\b/i);
});
