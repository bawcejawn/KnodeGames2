# Fantasy Producers (game 4) and Weekly Rival (game 5)

> **Sources:** the Fantasy chat's notes in the Claude project (`claude/fantasy/SIM-FANTASY-ON-RULER-2026-11-11.md`, `claude/fantasy/TO-ARCHITECTURE-FANTASY-PORT-PREP-2026-11-11.md`), `DECISIONS.md` (D-059, D-081, D-150, D-158), the repo (`games/fantasy/`; the old recorder stays on branch `fantasy` @ `a60da0b` as the reference). **Last updated:** 30 Nov 2026 (staked from vault week 6; money section; runbook `Fantasy-RUNBOOK.md`); earlier versions in git history and `../archive/2026-11-04b/games/FantasyProducers.md`.
> **Legend:** ✅ verified · 💬 from a chat · 👤 owner · ❓ unknown

## Purpose
Fantasy football for block producers: draft five producers under a salary cap, captain one, and score daily on how reliably they sign their blocks. Weekly Rival adds a friendly head-to-head challenge on top. It must feel inviting, professional and fun, and explain every number in plain words (D-059).

## Gameplay
- **Team (game 4):** pick 5 different producers from the week's price list, costing **100 or less** (more only if the five cheapest cost more); the first is captain (double points). A team carries on until changed. Picks lock 5 minutes before each UTC day; teams can be planned up to 7 days ahead. 💬
- **One change a day:** swap one producer, or move the captain's armband to a producer already on the team. A producer swapped in may also become captain as part of that same swap, from whichever producer wore the armband (FC-22, 👤 11 Nov). Monday's team may be any valid team. A pick that breaks a rule is ignored and the previous team plays. Late joiners score 0 for earlier days. 💬
- **Picks are public on chain before the lock** for the first week(s), and the Terms say so (👤 11 Nov). Hidden-until-lock picks (FC-14) go in as soon as the Picks contract supports them. 👤
- **Prices:** a write-once price list, published **Saturday 00:00 UTC (Friday 7 PM ET)** before the week and never changed (FC-9). The pool is every producer that passes the VHP Ruler's **80% form gate** (`entry`) on the last form day's card (👤 11 Nov). Form = the producer's credited ÷ expected blocks over the 7 UTC days from the Friday to the Thursday before the list (void days left out). Price = 20 + 1.5 × (form − the pool's median form), rounded half up, between 8 and 40; no form → 20. Each week starts fresh; last week's team carries into Monday only if it fits the new list. 💬
- **Weekly Rival (game 5):** one challenge a week, changeable until the week's first lock; anyone can challenge you. 💬

## Scoring
- **Measured by the VHP Ruler** (RULE_VERSION 4), one daily card per UTC day: each producer's `credited` and `expected` blocks. A producer's day = **100 × credited ÷ expected, at most 150** (👤 11 Nov; was 130); the captain counts double. Kept in hundredths on the kit (15000 = 150.00). 💬
- **Void only for a VHP move:** a producer whose VHP leaves the ruler's daily band (−12% / +50%) is void **that day only**: it scores 0 and that day is left out of its form. 👤 11 Nov
- **A flagged day** (the ruler's data for it had a bad or rebuilt hour) waits until Tuesday 00:00 UTC after the week; if still flagged, it counts 0 for every team, so the week still finishes and pays (👤 12 Nov). In the price list a flagged form day is left out of everyone's form; if all 7 are flagged the price list waits. 👤
- **No ruler card for a day** (the ruler's data never reached it): after 48 hours the day counts 0 for every team, recorded and alerted (👤 13 Nov; needs the kit's fallback hook, until then pending).
- **Ties:** the earlier final team wins (👤 13 Nov).
- **A quiet or offline day is not a void:** it scores what it earned (possibly 0) and counts in its form, so the price reflects downtime. A listed producer is never out of the game for any other reason. 👤 11 Nov
- A week's score is the sum of its 6 play days (Monday–Saturday). **Sunday fun round:** the Saturday team plays on; it counts on Today and All time only (D-150). 💬
- **Timing:** `../standards/WEEK_CYCLE.md`; on the kit, final from Mon 00:00 UTC after the week-end re-read on both nodes (`GAME_KIT.md`). 💬
- **Rival:** a match counts when both players are staked and both scored; records only. 💬

## Rewards
- **Staked:** D-152 (the top 30% of Fantasy stakers with at least 1 point; a tie across the line goes to who reached the score first). Vault values dense 255 → 1. 💬
- **Free play:** a Free play board; **no free VHP prize** until the owner switches it on (free-prize switch OFF, D-081). 💬
- **Weekly Rival and All time:** records only, no prize. 💬

## Money (vault game 4) ✅ 30 Nov
- **Vault game:** 4 "Fantasy Producers", staked, season 1. `game-add 4` sent Fri 20 Nov; `game-apply 4` sent **Tue 24 Nov, 6:32 PM ET**, so game 4 earns from **vault week 6 (from Sun 29 Nov, 7 PM ET)**. Weeks 4 and 5 were free play and paid nothing.
- **Free prize for game 4: OFF** (prize-settings `games.4`: off from vault week 3). The Free play board pays no VHP; the owner's switch (`npm run prizes -- …`, dry run first) is the only way to turn it on, and it takes effect the following week.
- **Results file that moves money:** `games-data:fantasy/vault/W<n>.json` in KnodeGames2 (`vaultGames.4` in `game-data/deployment.json`). The recorder writes it once week n is final (from Mon 00:00 UTC after the week, two runs an hour apart agreeing).
- **Deadline:** the file must exist by **Wednesday 7 PM ET after the week** (Thu 00:00 UTC), before the vault bot settles the week.
- **A week that pays nothing (Vault's text, `claude/vault/VOID-WEEK-TEXT.md`):** a week pays nothing when it has no valid results by its deadline, when its results name no winners, or when the owner voids it. Then its share of that week's rewards rolls into Fantasy's next week; its free prize (off for game 4) would go back to the shared pool; stakes stay where they are and count for the next week by themselves (each player's lowest stake in that week); nobody is paid by mistake, and nobody needs to do anything. The vault bot does it.
  - Held or late week: "Fantasy Producers week N's results weren't ready by the deadline (Wednesday 7 PM ET), so week N pays no one. Its rewards carry into Fantasy Producers' week N+1. Your stake stays in and counts for week N+1."
  - No staked winners: "No staked player qualified in Fantasy Producers week N, so its staked rewards carry into week N+1."
- **What it pays (owner view):** free play pays nothing; staked players at or above the vault's minimum (1 VHP) share Fantasy's part of the vault's weekly reward by place on the Staked board (the top 30% with at least 1 point, D-152).
- **Stopping:** `npm run bot -- game-stop 4` (dry run first, Vault's step) ends new earning weeks; stakes stay withdrawable.

## Dependencies
- **Shared Game Kit:** PR #261 (Phase 1), then **kit Phase 1b** (the ruler source: `vhp-data` read-only as `ctx.vhp`, a kit wrapper for `vhp-ruler.js`, the publish check's inline copy of the ruler's scoring). 💬
- **VHP Ruler:** PR #260 (merged), PR #262 (void-band length classes, so a UTC day keeps the daily band), and **G6** (a row on every day's card for every listed producer, whatever its activity in the 6 hours before the day). 💬
- **Picks contract:** register games 4 (list of 5, daily rounds) and 5 (one address, weekly), 48 h wait; a sponsor row for `pick` (limit 1.3 Mana, to measure). 💬
- **Vault:** `game-add 4 "Fantasy Producers" --staked --free --season 1`, free-prize switch OFF; `vaultGames.4` with its `boardCap`. 💬
- **Switches:** `FANTASY_ENABLED`; `FANTASY_RULER_FROM_WEEK` = the first live week (the practice week is the shadow week). 💬

## Current status (30 Nov)
- **Live on the Shared Game Kit** since #266 (the kit port), with day parts (`"parts": "d"`), `"firstWeek": 4` and `"status": "live"`. `FANTASY_ENABLED` is on in KnodeGames2. Weeks 4 and 5 are final (`fantasy/W004/`, `fantasy/W005/`); the week 6 price list is published (`fantasy/inputs/W6.json`). 💬
- **Weeks (owner, 20 Nov, replaces D-174):** week 4 (Sun 15 – Sun 22 Nov) free test; week 5 (Sun 22 – Sun 29 Nov) free play, starting with no teams; **week 6 (from Sun 29 Nov, 7 PM ET) is the first staked week**. Week 5 teams carry into week 6. 💬
- **Page:** standard page (#140: box, hero, the basketball court #127; "For the curious" and "Rules and how points work" closed rows), platform (vault) week numbers everywhere (#51), full transaction id and koinosscan link after a save (#41), "Captain: double points" (#194, D-957). 💬
- **Not yet:** a live "this week so far" board (design with Architecture and Ruler, Fri 4 Dec); a Fantasy entry on the Leaderboard and Results pages (Hub); a real-data replay of weeks 4–5 (Architecture's tool, Mon 7 Dec). 💬
- **Ruler:** mode A, version 4 (D-175). When the kit passes `ctx.ruler` (`{ mode?: "B"|"C"|"D", version?: 5 }`, only non-default keys), Fantasy carries it into every card and checks the card's version; unset is byte for byte as before. 💬
- **Capacity:** the kit's per-part size caps (#61) let a week go final at 10,000 weekly wallets; above them a week holds (safe) and an alert names it (sim archived at `ruler/sims/archive/fantasy/capacity.ts`). 💬
- **Runbook:** `Fantasy-RUNBOOK.md` (what to do when something fails). 💬

## Status before 16 Nov (11 Nov)
- **The kit port is built in PR #266** (12 Nov): the rules (`games/fantasy/math.js`), the kit module (`recorder.ts`, `ruler-view.ts`) on kit Phase 1b's ruler source (#267, merged) and the planned `ctx.blockAt` (G7), the page (`fantasy.html`/`.js`/`.css`) on the kit's files, the rendered workflow jobs, the `vaultGames.4.kit` pin, and tests (end to end on the real ruler). Until G7 merges it makes no price list and decides no day (nothing is guessed). 💬
- **Still open:** the kit's conformance sample for a ruler game (needs G7 in the runtime), the #B-10 failing tests (the owner's zip), per-producer day scores on the page (kit G8). 💬
- PR #188 (old recorder) is closed unmerged; branch `fantasy` @ `a60da0b` is kept as the reference. 💬

## Known issues
- The "biggest producers only" edge (+28 points a day in the 14-day sim): several small producers sign below their share. Watch it in the practice week; if it stays, weight form more in the price.
- Score time for D-152 ties: when the team in force was picked (never before the week started), so between equal weeks the team picked earlier wins. Built as recommended; ❓ owner to confirm.
- The page can't show each producer's day score yet: the kit publishes only each card's sha256 (kit G8 asked).

## Future plans
Launch path: kit Phase 1b → G6 and #262 → this port PR (Repo Lens) → one practice (shadow) week → Picks registration of games 4 and 5 → vault `game-add 4` → `FANTASY_ENABLED`, `games.json`, menus. Open question for the owner: a Telegram reminder as well as the on-page one? Producer names are shared across games (Koinos @names, D-030).
