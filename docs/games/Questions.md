# Daily Questions (game 1)

> **Last updated:** Tue 1 Dec 2026 (Questions chat; rewrite for DoD-6). Replaces the 5 Nov version. The rules for players are on the site: Rules › Daily Questions and "How rewards work for every game".
> **Legend:** ✅ checked in the repo or on chain · 💬 from a chat · 👤 owner decision. What happens when it fails: [Questions-RUNBOOK.md](Questions-RUNBOOK.md).

## What it is
The first Knode Games game: a few quick questions a day about what the Koinos chain will do next (which producer makes more blocks, how many blocks a group makes, and so on). Every right answer is a point on the week's board. It lives in the vault contract as **game 1** (`1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr`). Players answer with the vault's `answer` call, not the Picks contract. Since the rule week (Mon 16 Nov, week 4) it is paid **exactly like every other staked game** (owner, 25 Nov). ✅

## The week (times in ET)
- **Two rounds a day, Monday to Saturday:** 4 questions at **7 PM ET the evening before** (00:00 UTC) and 4 at **7 AM ET** (12:00 UTC). Each round's answers close 12 hours later. **48 questions a week**; no Sunday questions (owner, 14 Nov). ✅ `bot/bot.ts` `SCHEDULE` (`fromWeek: 3, minCap: 48`, rounds 0 and 12 UTC)
- A producer is in at most 7 questions a week (`--max-uses`, from `maxUsesPerWeek` 4 at 30 a week). ✅
- **Sunday is results day.** The week ends Sun 7 PM ET (Mon 00:00 UTC). ✅
- Files: `game-data:game-data/questions/W<NNN>-D<d>-00.json` (00:00 UTC round) and `W<NNN>-D<d>.json` (12:00 UTC round), listed in `game-data/index.json`. The page reads them through the data mirror (`data.knodegames.com`, kept 60 s; #193). ✅

## Scoring
- Every right answer is **1 point**. A question that is voided scores for nobody. **48 is the top score** in a normal week. ✅ (page rules, #163)
- **To be paid for a week you need at least 2 answers that week** (the contract's floor for game 1). ✅
- Each question's file must hash to the `params_hash` posted on chain for it, or the page won't offer it for answering. Outcomes are read from the chain, never from the file. ✅ `web/app.js` `checkFiles`
- A result is accepted on chain 60 blocks after the question's window ends. The bot resolves within about an hour (usually minutes). ✅

## Rewards (the shared paragraph, Vault's words, the same for every game)
> Each week the vault's block rewards go to the players. A flat 5% fee is taken first. Then the free prizes are paid: in each game with a free prize, 2 VHP to the best free player and 1 VHP to the second. The rest is split across the staked games by each game's share of the VHP staked that week. Inside each game, the top 30% of staked players with at least 1 point share that game's part: 40% by place and stake counted up to 10 VHP, 60% by place and full stake. The bot closes the week. Each game's results are posted by Thursday 00:00 UTC (Wednesday 7 PM ET) and are final 24 hours after they're posted. If a game has no staked winners, its part carries into that game's next week. The free prizes are still paid to its free players.

- **Daily Questions' free prize is ON** (`freePrizeDefault: "on"` in `games/questions/game.json`; from week 4, `QUESTIONS_PRIZES_FROM_WEEK`). ✅
- **Minimum stake:** 1 VHP, on the Stake page (`stake.html#g1`). A stake counts from the next week. Withdraw any time. ✅
- **Collecting:**
  - from week 4 on, on the **Stake page** with every game (`claim_game`);
  - rewards from weeks 0–3 (old contract path, settle and claim) are still collected on the **Daily Questions page** ("Rewards to collect"). ✅

## What moves money (DoD-5)
- **Vault game id:** 1. ✅ `games/questions/game.json` `vaultGameId`
- **The results file that pays:** `games-data:questions/vault/W<n>.json`. From week 6, its inputs are the KG parts v1 folder `games-data:questions/W<NNN>/` (16 player shards). `games-data:questions/board.json` keeps last week's final board (Staked rows only). ✅
- **Who writes it:** the Questions recorder (`games/questions/recorder.ts`, `math.js`, `parts.inline.mjs`), run by the hand-written steps in `.github/workflows/games.yml` (hourly at :47). Daily Questions isn't on the kit yet (batch 3: shadow from Mon 21 Dec, switch Wed 6 Jan about 8 PM ET after the 7 PM round, D-1023). ✅
- **Free-prize switch and owner steps:** the prize is on, and nothing is needed each week. Turning it off or on is a Vault step (dry run first) and is never done in the payout close (Mon 7 AM to Wed 7 PM ET).

## A week that pays nothing (Vault's words; DoD-5)
A game's week pays nothing when it has no valid results by its deadline, when its results name no winners, or when the owner voids it. Then:
- **its share of that week's rewards rolls into the same game's next week**;
- **its free prize (if the game has one switched on) goes back to the shared pool**, paid fee-free at the next close;
- **stakes stay where they are**, and count for the next week by themselves (each player's lowest stake in that week);
- nobody is paid by mistake, and nobody needs to do anything.

The results deadline is 3 days after the week ends: **Wednesday 7 PM ET** of the following week.
- Held or late: "Daily Questions week N's results weren't ready by the deadline (Wednesday 7 PM ET), so week N pays no one. Its rewards carry into Daily Questions' week N+1, and the free prize goes back into next week's rewards. Your stake stays in and counts for week N+1."
- No staked winners: "No staked player qualified in Daily Questions week N, so its staked rewards carry into week N+1. The free prize is still paid to the best free players, if the game has one."

## What a player sees when something is late
- **New round not here yet:** "New questions are on their way"; after 2 hours "The new questions are running late…". For 20 minutes after a round opens, the page looks every 20 s and also asks for the round's file by name (#182, #256). ✅
- **Result not in yet:** "Result in ~…" before it's due, "Result being posted" just after, and from 15 minutes after it was due "Result coming soon: the check is running late" (#208). ✅
- **Sending:** one send at a time and one retry on a "nonce" refusal, with "Waiting… / Sending… / Trying again… / Done ✓" on the card and plain error words (#182; moves into `KWallet.send` with #224 and #234). ✅

## Alerts (the owner gets an email)
- **Bot run failed** ("Run failed: Knode Games bot"), including a question still unresolved **6 hours** after its window ended (`LATE_RESULT_BLOCKS` 7,200). ✅ `bot/bot.ts`
- **Recorder failed, or a week held and not published:** the `questions-alert` job in `games.yml` fails, and the email names Daily Questions and the week. ✅

## Dependencies
- The vault contract (game 1), the vault bot (`bot.yml`: hourly at :07, plus release runs at 11:48 and 23:48 UTC that wait for the hour) and its wallet. The Cloudflare Worker `kg-dispatch-2` starts runs on time. ✅
- Read nodes: `koinos.armana.io`, falling back to `api.koinosblocks.com` (a second rpc was added, Library 30 Nov). 💬
- The Mana sponsor (answers row, 1.2 Mana) for guest and sponsored answers. ✅

## Open items
- Kit move (batch 3), replay from week 4 (weeks 0–3 were paid by the old path and have no results file to compare). Plan to Architecture Fri 4 Dec.
- Kondor and KOIN Vault answer tests with Hub's `KWallet.send` change (DoD-3).
