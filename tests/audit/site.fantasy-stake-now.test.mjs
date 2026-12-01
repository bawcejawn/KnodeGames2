// Fantasy page, Vault M-174 (b): after Mon 23 Nov's vault game-apply 4, players can stake into Fantasy during week 5 and
// the stake counts from week 6 (Sun 29 Nov, 7 PM ET). The page must no longer say weeks 4 and 5 "take no stakes".
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const h = fs.readFileSync(`${APP}/web/fantasy.html`, "utf8");

test("Fantasy page: no 'no stakes' wording left", () => {
  assert.doesNotMatch(h, /take no stakes|no stakes are taken|with no stakes/i);
});

// UI Hub M-917 (a): week 6 has started, so the three week-4/5/6 lines use Vault's M-910 §4 words.
test("Fantasy page: Vault's after-rollover words in the league note, How do I win and Prizes (M-910 §4)", () => {
  const at = (id) => h.slice(h.indexOf(`id="${id}"`), h.indexOf("</p>", h.indexOf(`id="${id}"`)));
  assert.ok(at("league-note").includes("Staked: wallets with at least 1 VHP staked in Fantasy all week. The top 30% with at least 1 point share Fantasy's part of the vault's weekly reward. Staking is open: a stake added during a week counts from the next week."));
  assert.ok(h.includes("Fantasy is a staked game: see Prizes below.</p>"));
  assert.ok(h.includes("<p><b>Prizes.</b> Wallets with at least 1 VHP staked in Fantasy all week share Fantasy's part of the weekly reward: the top 30% with at least 1 point. Staking is open: a stake counts from the next week. <span id=\"fx-prize-rule\">Free play: your points count on the Free play board. This week it pays no VHP prize."));
  for (const id of ["league-note"]) assert.doesNotMatch(at(id), /Week [456]|week [456]|Sun 29 Nov/, id);
});

test("Fantasy page: the wording follows the site's rules", () => {
  for (const id of ["league-note", "fx-share-line"]) {
    const p = h.slice(h.indexOf(`id="${id}"`), h.indexOf("</p>", h.indexOf(`id="${id}"`)));
    assert.doesNotMatch(p, /\b(bet|odds|gambl|earn|returns|guaranteed|beta)\b/i, id);
  }
});

// Repo Lens #R4-4: the same claim was also in the test-week banner (nav.js, shown on the Fantasy page to Sun 29 Nov), the
// All games card (games.json) and the Home rules panel (index.html). None may still say weeks 4 and 5 take no stakes.
test("the All games card and the Home rules say staking is open, not 'no stakes' and no past week (the nav.js banner is gone, #51)", () => {
  assert.doesNotMatch(fs.readFileSync(`${APP}/web/nav.js`, "utf8"), /no stakes|Fantasy Producers: free play/);
  for (const f of ["web/games.json", "web/index.html"]) {
    const s = fs.readFileSync(`${APP}/${f}`, "utf8");
    assert.doesNotMatch(s, /take no stakes|no stakes are taken|with no stakes/i, f);
    assert.doesNotMatch(s, /Stake now: it counts from week 6/, `${f}: week 6 has started (M-917)`);
    assert.match(s.replace(/<[^>]+>/g, ""), /Staking is open:? a stake (added during a week )?counts from the next week\./i, `${f} says staking is open`);
  }
});
