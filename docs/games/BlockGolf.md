# Block Golf (game 6)

> **Last updated:** Mon 30 Nov 2026 (Golf chat). The full design is in `../GOLF.md`; the "it failed: do this" steps are in `../GOLF-RUNBOOK.md`.
> **Decisions:** D-056 (rules), D-586 (free to play only), D-125 and D-129 (the weekly rhythm), D-1021 and D-1035 (the kit move), D-1036 (the game 6 restart).

## In two lines
- **How to play:** nothing to pick. Play the other Knode Games games as usual, and your place on each game's weekly leaderboard becomes your strokes on that hole.
- **What it pays:** nothing. Block Golf is free to play, with one weekly board and no VHP prizes (D-586).

## Purpose
Block Golf is a course made of the other games. Every live game is a par-4 hole, and the Clubhouse is one more. It rewards playing across Knode Games. It has no contract, no picks and no stake of its own, and it costs players no Mana.

## The course (week 6, Mon 30 Nov)
Daily Questions, Producer Race, Who Signs Block X, Producer Bracket (from week 6) and the Clubhouse (from week 6).
- A new game joins the Monday after it goes live.
- A kit game joins when its chat adds `"golf": "standard"` to `web/games.json`.
- Combo has its own reader planned before its first final week.

## Scoring (`web/golf-math.js`, run by the page and the recorder)
- **Strokes by place** (players who scored the same share the middle place):

  | Place | Strokes |
  |---|---|
  | 1st | 1 |
  | top 5% | 2 |
  | top 25% | 3 |
  | top 65% | 4 |
  | top 90% | 5 |
  | the rest, or played but scored nothing | 6 |
  | didn't play (a lost ball) | 7 |

- **The field:** everyone who scored on that game that week, one place per wallet. A hole needs at least 3 players who scored; otherwise it's skipped for everyone.
- **The Clubhouse:** how many different Knode Games features a wallet has used. Each feature is earned once, the first week it's seen, and kept for good.
- **The mulligan:** your worst hole is dropped each week.
- **Points:** 7 for each counted hole, minus your strokes.
- **The board:** the lowest score tops it. Ties go to more points, then fewer lost balls, then more holes under par, then the best hole.

## The week
- Monday to Monday, UTC. Sunday is review day.
- A week goes final from Monday 00:00 UTC, once every hole's game is final and two runs an hour apart agree.
- A hole still not final 60 hours after the week ends is skipped for everyone, never guessed. A void week of another game (for example Bracket week 6) skips that hole.

## Money
- **No money moves.** Game 6 is stopped on chain. Golf writes no vault file from week 5 (`FREE_FROM_WEEK` = 5).
- **`GOLF_STAKED_FROM_WEEK` stays 5.** It's only a label now, but changing or deleting it makes every publish refused.
- **The owner's old stake in game 6** can be withdrawn any time, on the Golf page or the Stake page.
- **The free prize stays off until after the kit switch** (D-1021, D-1036). Then the owner withdraws his 10 VHP from game 6 (no stake may be left in it, and it must not be active), runs `npm run bot -- game-add 6 "Block Golf" --free` as a dry run, Vault checks it, and the owner sends it; 48 hours later (within 7 days) `npm run bot -- game-apply 6` the same way. The exact steps are in `../GOLF-RUNBOOK.md` section 7.

## Where it runs
| Piece | File |
|---|---|
| Recorder | `bot/games/golf.ts` (hourly). It reads only and holds no key. |
| Workflow | `.github/workflows/golf.yml`. GitHub's :57 timer rarely fires; the Worker (`ops/cloudflare/kg-dispatch-worker.js`) starts it at :07 and :37 if none ran in 50 minutes. It has its own queue, `knode-golf`. |
| Files | `games-data/golf/`: `index.json`, `W###.json`, `board.json`, `clubhouse.json` |
| Page | `web/golf.html`, `golf.js`, `golf.css`; the Results tab in `web/results.js` (the `golf` adapter) |

## Moving to the kit (batch 2)
- **Plan:** `claude/golf/GOLF-KIT-MODULE-DESIGN-2026-11-30.md`.
- **Steps:**
  1. Replay weeks 2 to 5 (Thu 3 Dec).
  2. Two shadow weeks with 0 differences, in its own queue at :07. Weeks starting Mon 14 Dec and Mon 21 Dec (D-1035).
  3. The switch on Wed 30 Dec after 7 PM ET, in batch 2 with Block X and Combo. Before it, Architecture's kit PR B6 (opens Fri 4 Dec) merges between Wed 9 Dec after 7:30 PM and Sat 12 Dec 6 PM.
  4. The old recorder is deleted one clean week later.
- Golf keeps its own file format; the kit writes it.

## Known issues
- **Small fields:** many holes have fewer than 3 scorers, so they're skipped.
- **Race features:** the Race's Clubhouse features (5+ days, a second race type) wait for the Race chat.
- **The Stake page** still lists Block Golf. That's harmless: deposits are refused on chain.
