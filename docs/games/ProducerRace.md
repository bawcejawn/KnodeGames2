# Producer Race (game 7)

> **Sources:** `claude/repo-history/CHAT_KNOWLEDGE.md` (Claude project, private) (Race "KG 02 · Hub + Race Show", Hub, Vault, Block X chats), `DECISIONS.md` (D-033 – D-035, D-062, D-063, D-078, D-107, D-125, D-129), the repo. **Last updated:** 30 Nov 2026 (race lengths, points v3, the change rule, void weeks, runbook); earlier version 5 Nov 2026 (`../archive/2026-11-04b/games/ProducerRace.md`).
> **Legend:** ✅ verified · 💬 from a chat · 👤 owner · ❓ unknown

## Purpose
A fun, fast race between Koinos block producers, in five race lengths (1-hour, 2-hour, 6-hour, daily, weekly), each a mini "horse race" where handicaps level the field so small producers can win too. It also feeds other games — Combo Card legs and a Block Golf hole.

## Gameplay
- **Five race lengths, every day** (race types live from vault week 5, Mon 23 Nov; D-166):

  | Length | Races | Picks open ahead |
  |---|---|---|
  | 6-hour | 4 a day (00:00, 06:00, 12:00, 18:00 UTC) | next 4 races |
  | 1-hour | 24 a day | next 24 |
  | 2-hour | 12 a day | next 12 |
  | Daily | the UTC day | next 1 |
  | Weekly | Monday to Saturday UTC | next 1 |

  These are the Race contract's lookahead limits. ✅
- **Monday to Saturday count for the week.** Sunday UTC is the review day; its races still run as **fun races** (D-129): picked, scored and shown on the Today and All time boards, never on the week's board, medals, prizes or vault file. ✅
- **The field:** a producer races in a typed race if it is expected to sign at least 10 blocks in it (`MIN_K`); the others are in the paddock ("no handicap this hour"; their blocks don't count that hour). The handicap card's producers are the signers of the last 7,200 blocks. ✅
- **Picks:** one producer per race, locked when the race starts. **The first pick is free** (the Mana sponsor pays). **One change per race, with the player's own Mana** (about 0.9 Mana); a guest wallet, or one without enough Mana, can't change and keeps its first pick (D-743, D-745, D-278). The page enforces the one change and sends a change alone, never sponsored or batched; the contract itself only refuses the same horse again (a contract upgrade for 1 change on chain is planned for mid-Jan, after the kit switch). No daily pick limit on chain (`max_picks_per_day` = 0). ✅
- A pick's time (`pick.at`) is its latest pick or change. 💬
- Results use only irreversible blocks that match on two nodes. ✅
- Owned by the Race chat (D-035). Contract: Race picks `1EN7xU8R9tQXjHvrX79qZvvvGkkKWVnB5K` (v2; owner the cold wallet `1LMV8…`). ✅

## Scoring
- **Points v3 (from vault week 6, Sun 29 Nov 7 PM ET = Mon 30 Nov 00:00 UTC; `POINTS_V3_FROM_WEEK = 6` in `race-math.js`, mirrored by the publish job):**

  | Length | 1st / 2nd / 3rd | Weekly cap per wallet |
  |---|---|---|
  | 1-hour | 2 / 0 / 0 | 48 points (24 wins) |
  | 2-hour | 2 / 1 / 0 | 60 points |
  | 6-hour | 3 / 2 / 1 | none |
  | Daily | 6 / 3 / 2 | none |
  | Weekly | 12 / 6 / 4 | none |

  Caps count Monday to Saturday, in race order (the earliest races count first); Sunday fun races use no cap. Weeks before week 6 keep the D-173 table below, so a board never disagrees with what the vault paid. ✅
- *Before week 6 (D-173):* 1- and 2-hour 3/2/1, 6-hour 4/2/1, daily 6/3/2, weekly 12/6/4; before the types, win 3 / show 1 (D-033).
- *History:* the D-173 table arrived with the types (`TYPES_ON_WEEK`); weeks already paid under win 3 / show 1 keep their old points. Ranking and payout rules (D-152, D-159) never changed; only the points per place.
- **Ranking:** points, then wins, then picks placed; wallets still tied share the place (D-034). 💬
- A race that won't finalize is skipped; its picks don't count and it is listed in `skipped`. 💬 (The skip window was "12 h after the week ends" under the old hold; current value ❓.)
- Vault file `race-data:vault/W<week>.json`: `rows` = staked players with ≥ 1 point, as 255, 254 … per tied group; `first` / `second` = free winners, at most 10 each. 💬
- **Timing:** `../standards/WEEK_CYCLE.md` (the one home for game timing). The Race is on the weekly rhythm (D-125, PR #149 ✅; Sunday fun races D-129, PR #155 ✅).
- **How the Race closes a week:** from Sunday 00:00 UTC the recorder publishes the week as pending (`vault/PENDING-W<week>.json`) and checks each new pending file against the chain. It goes final at the first Monday run (≈ 00:37 UTC) once two runs an hour apart agree and the chain still matches; the publish job allows a final file only from Monday 00:00 UTC. It alerts if still not final 3 h after the week. The chain re-check confirms each race's stored heights with 4 block reads, 4 races at a time, with one 10-minute deadline for the whole run; running out waits, it never holds (C7-1, F-1). Sunday fun races aren't re-checked (nothing pays on them). ✅
- *Superseded:* the 12-hour hold after the week (I-034, 3 Nov) was replaced by the weekly rhythm from Week 1 (D-125).
- **Owner's hold:** the repo variable `RACE_HOLD_WEEKS` (e.g. `3`) holds a week; remove it to release. Each run's notes list the pending winners and flag free winners whose first race was that week (I-035, option A). While it names a week the alert (failed run and email) comes once a day, on the 16:37 UTC run (L-4, owner 4 Nov); a mismatch, unreadable stakes or any other system hold still alerts every hour. ✅
- **Payout safety (PR #133 ✅, D-107):** a held week fails the run and says what to do; the publish job recomputes the vault file's rows from the week files (I-085); published final race results are locked.

- **On the VHP ruler (owner, 11 Nov 2026; `bot/race-ruler.ts`; docs/VHP-RULER.md "Switching a game onto the ruler"):** switch `RACE_RULER_FROM_WEEK` (empty = off; N = shadow in N − 1, on from N; read strictly). Switch set to 4 (owner, 12 Nov): week 3 shadow, **on from Week 1 (vault week 4, Mon 16 Nov)**. The race types (option A, owner 12 Nov) are scored by the ruler from their first race and only in an ON week (`RULER_TYPES = [0, 1, 2, 3, 4]`, `R<week>-<type>.json`, blocks from the hour ledger, card windows 1,200 / 2,400 / 7,200 / 7,200 / 7,200 by type; shadow cleared from history, `claude/race/SHADOW-FROM-HISTORY-RACE-TYPES-2026-11-12.md`; in any other mode their picks count nothing). A race waiting only for its ruler card keeps an ON week open up to 48 h after the week ends (`RULER_GRACE`), and the owner is alerted 3 h after a race when its card is late (`RULER_FIX`, the Ruler chat's line). Settings (Ruler chat): game 7, c 500000, ownRule spot, minK 10, poolRule min, pooled = the Vault, paying; round = yyyymmddhh × 10 + type; window from the race's own recorded blocks [S0, S1] (its first and last block, about 7,200), L = S0 − 1 (the last block a pick can be in: the contract locks at the start), W1 = L, W0 = L − 7,199. ON: 1st / 2nd / 3rd = fpct order among the producers with entry and not void (equal fpct: by address); a pick on a void producer is a loss; a race whose whole field is void counts no pick; the points per place are unchanged. `R<week>.json` (every week, every mode): `{v, week, rulerFrom, mode, shadow, races: [{id, round, window, card, note, placings}]}`; the W files are unchanged (Block X, Combo and Golf read them; the handicap race is the page's live estimate). The publish job embeds `vhp_ruler.py` (`node tools/race-ruler-embed.mjs` after any change to it), rebuilds every new card from the Race's own settings (`recompute`), checks the placings, refuses a switch change that changes a started week (`switch_change`), and recounts an ON week's vault rows from the ruler's placings (a shadow week's never). 💬

## Rewards
- **Staked:** wallets with at least 1 VHP staked in the Producer Race **all week** (the vault counts each player's lowest stake in the week) share game 7's part of the vault's weekly reward: exactly the top 30% of staked players with a point, tied wallets sharing their level; a tie across the line lets in who reached the score first (D-152). A stake added during a week counts from the next week. ✅
- **Free play:** 1st and 2nd of the week win 2 VHP and 1 VHP (D-062); each place goes to at most 10 wallets, by earlier score time, then address (D-159). Guests can win. Medals only on weekly boards. ✅
- **Free-prize switch: ON and paying (D-1019).** Game 7 has no entry in `prize-settings/free-prizes.json` (`npm run prizes -- list` shows "on (as registered)"), so the vault's registration (`--free`) decides. Only Golf's (game 6) is off. Week 5 (`vault/W5.json`, final Sun 29 Nov 8:42 PM ET) names a 1st and a 2nd. To turn it off from a week: `npm run prizes -- off 7` (dry run to Vault, then `--send --from <week>`), never within 30 minutes of Sun 7 PM ET; the page's prize lines change in the same week. ✅
- **Results file:** `race-data:vault/W<week>.json` (game 7): `rows` = staked players with ≥ 1 point (255, 254 … per tied group), `first` / `second` = free winners. `PRIZES_FROM_WEEK` (unset or not a plain number = no prizes, fails closed). ✅

### A week that pays nothing (Vault, `claude/vault/VOID-WEEK-TEXT.md`)
A week pays nothing when it has no valid results by its deadline (Wednesday 7 PM ET of the next week), its results name no winners, or the owner voids it. Then game 7's share **rolls into the Race's next week**, the free prize goes back to the shared pool (paid fee-free at the next close), and stakes stay and count for the next week by themselves. Nobody needs to do anything. Week 5 had no staked winners, so its staked share rolled into week 6 (Vault M-972).
- Player words, no staked winners: "No staked player qualified in the Producer Race week N, so its staked rewards carry into week N+1. The free prize is still paid to the best free players."
- Player words, results late: "Producer Race week N's results weren't ready by the deadline (Wednesday 7 PM ET), so week N pays no one. Its rewards carry into the Producer Race's week N+1, and the free prize goes back into next week's rewards. Your stake stays in and counts for week N+1."

## Dependencies
- Race picks contract and the recorder `bot/race.ts`, run by `race.yml` hourly at :37 while `RACE_ENABLED=true` ✅; shared rules `race-math.js`. 💬 Race picks owner: the new cold owner `1LMV8EcR…` since 4 Nov ✅.
- Two nodes (`RPC`, `RPC_CHECK`) and the `race-data` branch. ✅
- Vault v6: registration (`game-add 7`, then apply) before it earns; stake reads via `get_game_player`. ✅
- Site: `race.html` with `#stake-badge` (PR #44 ✅) and the shared panel; `board.js`; the Games page link to `race.html#stake`. ✅
- **Nicknames (D-078):** `race.html` loads `names.js` before `race.js` and allows `names-data` in its CSP. `race.js`'s `nameOf` shows `KNames.of(address)` (name · short address) for every producer and player: horses, card, paddock, feed, results, pick lists and both boards. It redraws on `KNames.onChange` and falls back to the old built-in names if `names.js` is missing. Display only. ✅ (merged, PR #62, 3 Nov)
- The VHP sampler (`race-samples.yml`) feeds the handicap cards here and in other games; it takes up to 12 samples a run (PR #67).
- The Mana sponsor's Race pick row (`../platform/SPONSOR.md`).

## Current status (30 Nov)
- **Live.** Vault game 7 (staked + free prize) earning since week 3; paying since week 4 (`PRIZES_FROM_WEEK`). Race types live from week 5, points v3 from week 6. ✅
- **Recorder:** `race.yml` hourly at :37 (two-node, publish guard in the same workflow); VHP samples `race-samples.yml` every 15 minutes. ✅
- **Next:** move onto the kit (batch 3: shadow from Mon 21 Dec; Questions switches first, Wed 6 Jan ~8 PM ET, then Race, avoiding :37; Architecture sets Race's exact time); then the Race contract upgrade (1 change on chain, refuse a sponsor-paid change), mid-Jan. The 24-hour handicap list is parked until after the kit switch (owner, 30 Nov). 👤
- *5 Nov status (history):* `game-add 7` sent 3 Nov, `game-apply 7` 5 Nov; the race types were built off and went live from vault week 5 (v2 contract `9993581b…`, `limit 0`).

## Runbook: "it failed, do this" (owner)
| What you see | What it means | Do this |
|---|---|---|
| Email / red run "Producer race" with "held" in the summary | A week's payout file is held (a check disagrees, stakes unreadable, or `RACE_HOLD_WEEKS` names it) | Nothing to send. Paste the run's summary box to the Race chat. If you set `RACE_HOLD_WEEKS`, remove the week when Race says it's fine. The vault waits; the deadline is Wednesday 7 PM ET |
| Red run, "couldn't read" / node error | A node didn't answer | Nothing. The next hourly run (:37) retries. If three runs in a row are red, tell the Race chat and Architecture |
| The Race page says a race is "checking" for hours | Its blocks aren't irreversible on both nodes yet, or the Ruler's card is late | Wait 2 hours. Still checking: tell the Race chat (the owner is alerted by the Ruler 3 h after a late card) |
| No Race run for over 2 hours | GitHub didn't start it, or `RACE_ENABLED` is off | Actions → "Producer race" → Run workflow once. Check `RACE_ENABLED = true` under Variables. Tell Architecture |
| `vault/W<n>.json` not final by Tuesday | The week is still pending | Tell Race and Vault. Don't edit any data file by hand: a final file is written once |
| A player says a pick change was refused | Guest wallet, not enough Mana, or the one change was used | Expected (one change, own Mana). Point them to the Rules row "Picks and changes" |

Never: change a published `race-data` file by hand, change scoring or `PRIZES_FROM_WEEK` mid-week, or run a chain command without a dry run checked by Vault.

## Known issues
- **I-035:** owner chose option A (3 Nov): accept the risk for now, flag new-wallet free winners in the run notes, use the review day and the hold; revisit (option B: hold ≥ 1 VHP at a random moment) if farming shows up.
- **I-037 B1-4 (fixed in PR #182):** a bad vault folder (an unexpected or nested file, over 2 MB, not in the recorder's own JSON form) is now held on its own with an alert; the race cards still publish. (B1-5 shipped with PR #57.)
- **Who gets paid (D-152, PR #182):** exactly the top 30% of earning stakers; a tie across the line lets in who reached the score first (latest scoring pick), the rest take the next place. Free prize: each place up to 10 wallets (D-159), same tie-break.
- **I-086 (fixed in PR #182):** past 255 different staked scores, the vault values keep the paid set (top 30%) apart: unpaid wallets get 1, paid groups never share it (`rowValues`; the publish job's recompute mirrors it using the board's `earns`).
- **I-028:** the Staked board counts each player's lowest stake in the week: a mid-week withdrawal below 1 VHP forfeits that week's share (the page says so; Vault's "all week" wording).
- **I-030:** with `RPC_CHECK` off, stakes are classified on one node without a warning. **I-029:** board reads grow with players.
- **I-027 / I-069:** page text still says the vault isn't live; week labels to refresh.
- **I-031:** the Race files Block X changed came into `main` with PR #57; the Race chat confirms nothing is left (R-RACE-8).
- **I-082:** wrong "Today's picks are used up" message on the page for any sponsor refusal.
- **Handicap gaps (D-094, `../archive/2026-11-05/HANDICAP_REVIEW.md`):** hiding VHP for > 6 h then restoring it pays (proved 60 of 60 races); VHP added after a card earns more blocks at the old handicap for ~1–1.5 h.
- *Closed:* I-034 (superseded by the weekly rhythm), I-085 and I-087 (PR #133), I-083 (sponsor guest fix).

## Future plans
- Done: the one VHP ruler is on from Week 1 (vault week 4).
- After the kit switch: the 24-hour handicap list (Vault's 3 conditions, M-774), the Race contract upgrade, standard page part 2.
- Weekly checks that each `vault/W<week>.json` is final and sensible.
