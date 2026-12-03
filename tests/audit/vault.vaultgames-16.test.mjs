// Vault (M-972/M-994): More or Fewer (vault game 16) is applied in vault week 6 and earns from week 7 (Sun 6 Dec 2026,
// 7 PM ET). The vault bot needs vaultGames.16 to find its results; the kit's KC-26 pin must equal game.json's payout fields.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const dep = JSON.parse(fs.readFileSync(new URL("../../game-data/deployment.json", import.meta.url), "utf8"));
const game = JSON.parse(fs.readFileSync(new URL("../../games/overunder/game.json", import.meta.url), "utf8"));

test("vaultGames.16 points at More or Fewer's vault folder", () => {
  const vg = dep.vaultGames["16"];
  assert.ok(vg, "vaultGames.16 is missing");
  assert.equal(game.vaultGameId, 16);
  assert.equal(vg.results, game.data.vaultFolder);
  assert.equal(vg.results, "games-data:overunder/vault");
  assert.equal(Number(vg.minPts ?? 0), game.minPts);
});

test("vaultGames.16.kit pins exactly game.json's payout fields (KC-26)", async () => {
  const { payoutPin, kitConfig } = await import("../../kit/recorder/manifest.ts");
  assert.deepEqual(dep.vaultGames["16"].kit, payoutPin(game));
  assert.doesNotThrow(() => kitConfig(game, dep));
});
