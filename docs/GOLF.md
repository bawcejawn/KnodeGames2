# Block Golf: how it works and how to turn it on

Block Golf is a golf course made of every other Knode Games game. Each live game is a par-4 hole, and a player's place on
that game's weekly leaderboard sets their strokes. There is nothing to pick, so Block Golf has **no contract, no picks and
costs players no Mana**. It only reads the results the other games already publish.

Rules: `golf-math.js` (the page and the recorder both run it). Week names on the page and in `npm run golf -- status` follow `weeks.js`
(D-063: vault week 4, from Mon 16 Nov, is "Week 1"; vault week 3, from Mon 9 Nov, is the "Test week" and pays nothing). Decisions: D-056 (rules), D-081 / D-082 (Free play board,
prize switch), D-125 / D-129 (weekly rhythm), D-138 (launch order). Game file: `docs/games/BlockGolf.md`.

## Free to play only (D-586, owner, Sat 21 Nov 2026)
Block Golf scores every game, and there isn't enough Mana for everyone to play every game, so **Block Golf is free to play only**: no staking, not a vault game, no prizes.
- **From vault week 5 (`FREE_FROM_WEEK` in `bot/games/golf.ts`) every week is free:** the practice rule (everyone who scored is in the field, one place per wallet, 3 make a hole), one board, nobody "staked", nobody kept off the free list, and **no vault file** (game 6 is stopped on chain; Vault, M-331: its files are never read). A week from 5 that was recorded as staked but isn't final is scored again as free. Final weeks never change.
- **`GOLF_STAKED_FROM_WEEK` stays 5 as a label.** `index.json` keeps `"stakedFromWeek": 5` because the publish job refuses any change to it once set: **never change or delete the variable** (every Golf publish would be refused).
- **Page:** no stake badge and nothing that invites staking. A wallet that still has stake in Block Golf sees the stake panel, which offers only Withdraw (game 6 stopped). `games.json`: Golf `kinds: ["free"]`.
- The Clubhouse's `staked` feature (staking in any game) is a platform feature and stays.

## The pieces

| Piece | File | What it does |
|---|---|---|
| Rules | `golf-math.js` | Place → strokes, the mulligan, points, places. |
| Recorder | `bot/games/golf.ts` | Every hour: builds every player's scorecard from each game's results and writes `games-data/golf/`. Reads only; holds no key. |
| Mainnet workflow | `.github/workflows/golf.yml` | Runs the recorder every hour (GitHub's :57 timer, and the Worker at :07 or :37 when none ran in 50 minutes; own queue `knode-golf`); its publish job pushes only `games-data/golf`. On while `GOLF_ENABLED` = `true`. |
| Page | `golf.html`, `golf.js`, `golf.css` | The shared box, your scorecard, holes you haven't played, links to the Results tab and the leaderboard, two closed rows ("For the curious", "Rules"), and the stake panel (Withdraw only) for a wallet that still has stake in game 6. |
| Listing | `games.json` → `golf` | `"status": "live"`, `kinds: ["free"]`, `"results": true` (the Results tab); the board's columns and `free.byPlace` (medals by Golf's places). |

## How a game becomes a hole

1. The game is marked `"status": "live"` in `games.json`.
2. `bot/games/golf.ts` has a reader for it (today: `questions`, `race`, `blockx`). Last Node, Fantasy, Bracket, Survivor
   and the other games add theirs when they launch, with a test (Survivor's should recompute the standings at the
   week's last season day with `survivor-math.js`, not keep a snapshot: audit H4). **Or the standard reader:** a game
   that publishes the shared board at `games-data/<id>/board.json` (Block X's shape, with `lastWeek.final`) adds
   `"golf": "standard"` to its `games.json` entry and needs no reader of its own. It is opt-in on purpose: a game's
   board is trusted as a hole only after its own chat and Repo Lens say so. Its id must be a plain lower-case name of at
   most 24 characters (the workflow and the recorder both refuse anything else; Repo Lens G92-2). **Each opt-in is its
   own small PR with its own Repo Lens round**, which checks that the game's board says `final` no earlier than its own
   payout file is final, with no hold or correction possible after that (Repo Lens #G-92 check 4, as the Race's #G-3), and it must be in `COURSE_ORDER` in `golf-math.js`. A kit board that has `cut` rows left out, is not `complete`, or lists a wallet twice is a failed read, never scored.
   **Producer Bracket** has its own reader: it reads the week file `games-data/bracket/W<week>.json` (`points` = `[wallet, pts, champion, correct]`), never `board.json` (capped at 1,000 rows a side, with no flag). Only `status: "final"` scores; `void` and `none` skip the hole for everyone; `waiting`, `open`, `locked` and anything unknown wait. It joins from vault week 6 (Mon 30 Nov) (`JOIN_FROM` in `bot/games/golf.ts`).
3. It plays from the **Monday after** it went live, so nobody loses strokes on a game that didn't exist all week.

What each hole waits for (a hole is final only when its game's own week is final):

| Hole | Read from | Final when |
|---|---|---|
| Daily Questions | the game contract, on two nodes that must agree | the week is closed and every question resolved. Every wallet that answered at least one question has played the hole; with no correct answer it scores 6 strokes, not a lost ball (owner, 28 Oct and 6 Nov). |
| Producer Race | `race-data/board.json` and `race-data/vault/W<w>.json` | every race is final **and** the Race's own vault file for the week is final (its two-run check, chain re-check and `RACE_HOLD_WEEKS`; Repo Lens G-3). A Race week you hold past 60 hours makes Golf skip the Race hole for everyone that week (Repo Lens I-2). |
| Who Signs Block X | `games-data/blockx/board.json` (v 1), or that board plus the week's parts folder (v 2) | its `lastWeek.final` (set after Block X's own two-run check and week-end re-read); in v 2 the week's parts folder must also be final. |

**Boards in KG parts (`v: 2`; `claude/blockx/BLOCKX-BOARD-PARTS-SHAPE-2026-11-13.md`, `kit/parts`).** Block X's board
moves to parts in its parts PR (target Sat 21 Nov); the standard reader reads the same shape. `board.json` then keeps
only the top 100 rows of each list, for pages. **Golf never scores those rows.** It reads the list's folder
`games-data/<id>/<parts>/` and uses the 16 player shards `p/0`–`p/f` only, after these checks: `checkParts` passes
(manifest, every part's size and SHA-256, the part-set hash, no links or extra files); the manifest's hash equals the
list's `hash`; a final list has a final manifest; the folder holds exactly `top` and the 16 shards; each wallet appears
once and in its right shard; and the total equals the list's `players`. Anything else, or a board version other than 1
or 2, is a failed read (said aloud in the run's problems), never a hole scored on part of its field. The workflow takes
the folders of the board's `week` and `lastWeek` lists (plain files only).

**Block X's `pts10` (within-N tenths, Block X D-313).** When every row of the week's Block X list (v 1 rows, or a v 2 `pts10` column typed `i`) has a whole-number `pts10` from 0, Golf scores the Block X hole on `pts10` instead of `pts`, so players tied on `pts` but apart on `pts10` are no longer tied. With no `pts10` anywhere, nothing changes. `pts10` on only some rows, or one that isn't a whole number from 0, is a failed read. Golf scores by rank, so an old week's `pts10 = pts x 10` gives the same strokes.

No contract, vault or sponsor change is needed to add a hole. A game with the shared board adds one line to `games.json`; any other game's build adds its reader and a test.

## The Clubhouse hole (owner, 6 Nov; accumulating, owner 15 Nov)

The Clubhouse is one more hole, the same weight as a game hole. It's scored by how many **different** Knode Games features a wallet has used. Plan: `claude/golf/CLUBHOUSE-BUILD-PLAN-2026-11-15.md`.

- **Accumulating.** A feature is earned once, the first week Golf sees it, and kept for good. Doing it again adds nothing, so spamming can't help.
- **Who plays it:** the week's players, meaning wallets on any of that week's game holes. A wallet that played no game that week has no Clubhouse row, so features alone never make a scorecard or a payout.
- **Strokes** come from the features earned by the end of the week, on a fixed ladder (`golf-math.js` `CLUB_LADDER`): 0 = 7 (lost ball), 1 = 6, 2 = 5, 3 or 4 = 4 (par), 5 or 6 = 3, 7 or 8 = 2, 9 or more = 1. It doesn't depend on other players, so it's never skipped for a small field. The mulligan can drop it.
- **The record** is `games-data:golf/clubhouse.json`: wallet → feature → the vault week it was first seen.
  - It only grows. The publish job refuses a run that removes or restamps a feature, or stamps a new one with any week but this one (or last week, at the turn of the week).
  - Every new feature is stamped with the current week, so a week that has ended can't gain a feature, and its Clubhouse hole is final as soon as the week is over.
  - The publish job checks that each week's Clubhouse rows are exactly the record's counts, and re-scores the hole by the ladder.
- **Features read today** (`CLUB_FEATURES`, plus one per game):

  | Feature | Source |
  |---|---|
  | `play-<game>` (played that game) | Golf's own hole rows, this week and last |
  | `all-games` (played every game hole of a week, at least 2) | last week's final file |
  | `blockx-3-days` (Block X picks on 3+ days) | Block X board `days` (v 1 rows, or v 2 parts) |
  | `name` (has an @name) | names-data `names.json` nicknames |
  | `producer` (signed a block) | the newest 49 vhp-data hour files, each checked with `vhp-data.js` `checkHour` against the one before it (the oldest is only the first link). Signers = the distinct `addrs[sig[i]]`, not `addrs` itself, and not `tail.sig` (Ruler chat, 15 Nov) |
  | `swap` (used the swap desk) | desk `get_recent` (its newest 20) on both nodes. More than 20 swaps since the last run is reported. |
  | `staked`, `two-games`, `claimed` | vault `get_game_player` for every staked game, on both nodes, for at most 20 players a run (the players still missing one of the three) |

- **A feature that can't be read** in a run is said aloud in the run's problems and tried again the next run. It never removes anything already earned, and never holds a week.
- **Joins** at vault week 6 at the earliest (`JOIN_FROM.clubhouse`), like a new game: the Monday after it's first seen.
- **From a wallet's own transactions** (`account_history.get_account_history`, served by `api.koinos.io`, owner's check, 15 Nov), read on two nodes that must agree: `api.koinos.io` and the main node (`GOLF_HISTORY_RPC` / `GOLF_HISTORY_RPC_CHECK` override; `GOLF_HISTORY_RPC=off` turns these off). Only transaction entries count, never block entries, and never a reverted one; the operation must act for this wallet.

  | Feature | The operation |
  |---|---|
  | `burn` (burned KOIN for VHP; Get VHP is the same, Swap desk chat 15 Nov) | PoB `159myq5YUhhoVWu3wsHKHiJYKPKGUrGiyv` `burn` (entry `0x859facc5`) with `burn_address` = the wallet, for 1 VHP or more (D-244) |
  | `producer-key` (registered a producer key) | PoB `register_public_key` (entry `0x53192be1`) with `producer` = the wallet. Counted in the first run where the wallet also has `producer` (signed a block; kept or seen that run; D-244). A registration read earlier is kept in `clubhouse.json` `keys` (sorted wallets, can only grow), so it still counts when the first block comes (Repo Lens #K-3 K3-1) |
  | `move-stake` (moved stake between games) | the vault's `move_stake` (entry `2082901609`) with `player` = the wallet |

  Up to 10 players a run (those still missing one of the three), each read forward from where the last run stopped (`clubhouse.json` `hist`: the next history number per wallet, which can only grow), at most 3 pages of 100 a run.
- **Still to add:** played on 5+ days, and a second race type (they need a field from the Race chat). Each one adds a line to `CLUB_FEATURES`, a reader and a test.

## The week (D-125, D-129; the one home for timing is `.ai/standards/WEEK_CYCLE.md`)

- Block Golf has no rounds of its own. Each hole is that game's **weekly** board, which already leaves out Sunday fun
  rounds, so Sunday never counts in Golf either.
- **Pending** until the week ends (Monday 00:00 UTC), Sunday's review day included.
- **Final** no earlier than Monday 00:00 UTC, once every hole is final (or skipped), the run had no read problem, and
  **two runs at least an hour apart read exactly the same week**. The first such run stamps a fingerprint (`check` in
  the week file, over the holes, the cards and `notFree`); the next matching run makes the week final. Any change
  starts the check again.
- **Every hole is read again on every run** until the week is final (Repo Lens G-2), and in staked weeks the Block
  Golf stakes are read again for every wallet on the week's holes. A hole that was already final keeps its standings
  only when this run can't read it (a read error, a missing file, or a board that has moved past the week), so a later
  bad read never undoes it; a fresh reading that differs replaces it and restarts the check, and a game that no longer
  shows the week as final makes its hole wait.
- **A game's file that can't be read** (missing, not JSON, a link, over 20 MB) is reported on the run and holds the
  week (Repo Lens F-3); a hole already final keeps its standings, with a note. A week whose results keep changing from
  run to run is reported every hour from 48 hours after it ends (I-1), since it would otherwise roll over at Thursday's
  deadline.
- **The owner's hold:** the repository variable `GOLF_HOLD_WEEKS` (`5`, or `5,6`) keeps those weeks from going final,
  so no vault file is written and the vault bot waits. Remove the week to let it go final (the vault takes results
  until Thursday 00:00 UTC; after that the week rolls over). A value that isn't a plain list (`W5`, `5 6`) holds every
  week waiting to go final, until it's fixed.
- A hole whose game isn't final 60 hours after the week is skipped for everyone (never guessed); from 66 hours a read
  problem no longer holds the week, so its points reach the vault before the Thursday 00:00 UTC backstop.
- Daily Questions goes final later than the other games (about Tuesday 12:00 UTC until Vault v6.1's rule week), so in
  practice a Golf week goes final on Tuesday and claims open about 24 hours after the vault bot seals it; once Questions
  follows the shared rhythm (its rule week, Mon 16 Nov) Golf can go final on Monday. The recorder reads Questions
  straight from the game contract, which works before and after Vault v6.1. From the rule week the operator bot closes
  Questions weeks (D-127): if it stalls past 60 hours, the Questions hole is skipped for that week.
- A final week never changes.

## What the publish job checks

The publish job runs no repository code; its checks are inline in `golf.yml` and use its own clock:
- **Shape:** every file in the recorder's exact shape; only `golf/` files are pushed.
- **Clock (RECORDER_STANDARD §3.1):** no week from the future; no final week or vault file before the week ends; a
  `check` stamp only between the week's end and now.
- **Recompute (§4.1):** every scorecard is rebuilt from the published hole rows with a Python port of `golf-math.js`
  (strokes, places, the mulligan, points, order, Staked / Free play) and must match exactly; the port is
  differential-tested against `golf-math.js` on random weeks. The vault file's rows and `first`/`second` are rebuilt
  from the cards.
- **History:** a final week never changes; the list of weeks only grows; a game's joining week and the first staked
  week never change; and a week turns final only if the published file before it carried the `check` stamp of exactly
  that week, at least an hour old (Repo Lens G-5).

## The switches (GitHub repository variables)

| Variable | Value | What it does |
|---|---|---|
| `GOLF_ENABLED` | `true` | turns the hourly recorder on (`false`: off; the page keeps the last published files) |
| `GOLF_STAKED_FROM_WEEK` | `5` | **a label only since D-586. Never change or delete it**: `index.json` keeps `"stakedFromWeek": 5` and the publish job refuses any change |
| `GOLF_HOLD_WEEKS` | `7` or `7,8` | holds those weeks from going final; delete it, or remove the week, to release |

What to do when something fails: `GOLF-RUNBOOK.md`.

## Before D-586 (history)
Weeks 2 to 4 were practice weeks. Golf was registered as vault game 6 for staked weeks from week 5 (`game-add 6`, Thu 12 Nov), then made free to play only (D-586, Sat 21 Nov): game 6 is stopped on chain, no vault file is written from week 5, and the staked rules (fields weighted by VHP, `MIN_FIELD` 5 and `MIN_FIELD_VHP` 10, the Staked and Free play boards, `notFree`) no longer apply. The code for them stays in `golf.ts` and `golf-math.js` for the weeks before 5. A free prize comes back only after the kit switch: the owner first withdraws his 10 VHP from game 6, then the owner restarts it with `game-add 6 "Block Golf" --free` (dry run, checked by Vault, then sent by the owner) (D-1036; steps in `GOLF-RUNBOOK.md` section 7).

**The mulligan** (owner, 6 Nov; Repo Lens C13-L1): each week the worst hole of any kind is dropped, a missed game included. Playing a game never scores worse than skipping it.

## Running it on your PC (optional)

With the race and games files copied into two folders:

```powershell
cd C:\knodegames2
git branch --show-current
$env:RACE_DATA = "C:\temp\race-data"; $env:GAMES_DATA = "C:\temp\games-data"; $env:GOLF_OUT = "C:\temp\golf"
npm run golf
```

It prints each week's holes and how many scorecards it made. It only reads; it never sends a transaction.
