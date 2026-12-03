# Shared Game Kit (`kit/`)

One implementation of the recorder rules every Knode Games game follows (`.ai/standards/RECORDER_STANDARD.md`), so a game
supplies only its own rounds, results and scoring. The standard is `.ai/standards/GAME_KIT.md` (D-146, D-158, D-160).
Owner: the Architecture chat. Games never edit `kit/` (D-035): they ask through the owner.

**Holds no keys, signs nothing, sends nothing.** It reads the chain on two nodes and writes files that the publish job checks.
The publish job runs no repository code: its check (`publish/check.inline.mjs`) and, for ruler games, the whole
`vhp_ruler.py` are written into the workflow byte for byte, and tests keep those copies equal to the files.

## Where it stands (12 Nov 2026)
| Piece | PR | State |
|---|---|---|
| Core: two-node reads, open → pending → final week, holds, boards, payout (D-152, D-159), vault file, publish check | #210 | merged 9 Nov (Repo Lens #F-5 GO) |
| Phase 1 (Fantasy): FC-13 clock cap, FC-26 earning weeks, all-time board and medals, carried state (FC-5), picks sources + `weekExtras`, `ctx.published`, write-once inputs file (FC-9) | #261 | merged 11 Nov (#G-13, #G-14 GO) |
| Phase 1b: the VHP ruler as a source (`ctx.vhp`), card lists, the publish job rebuilding every card with the embedded `vhp_ruler.py` (G3), `cardPerRound` | #267 | merged 12 Nov (#G-24, #G-26 GO) |
| `ctx.blockAt` / `lastPickBlock` (G7), `game:check` for every Phase 1 / 1b hook, the Fantasy-shaped fixture, render tests that survive `main` moving | this PR | see the PR |

**No game runs on the kit yet.** Fantasy (games 4 and 5) is the first (PR #266, the Fantasy chat), then new games (Last Node,
Combo, Survivor). Games already live on their own recorders (Block X, the Race, Daily Questions, Bracket, Golf) stay there
unless the owner decides to move one (GAME_KIT §6: replay, two shadow weeks with zero differences, then a switch PR).

## Files
| Folder | What |
|---|---|
| `recorder/types.ts` | the `GameModule` a game implements (`games/<slug>/recorder.ts`), its contexts, `PENDING` / `VOID` / `NotYet` |
| `recorder/runtime.ts` | one hourly run of one game: clock → inputs → carried state → rounds → picks and stakes on both nodes → results → week file → board, all-time, vault file |
| `recorder/clock.ts` | vault weeks, the round's day (`dayOf`), Sunday, results due (Thu 00:00), chain time |
| `recorder/nodes.ts` | two-node reads (`agree`), read budgets, retries on network errors only, a read-only koilib node (vault, other contracts, `head`, `blockTime`) |
| `recorder/sources/` | `vault-answers` (game 1), `vault-stakes`, `picks-contract`, `race-picks`, `published` (other kit games' finals), `vhp-ruler` (`ctx.vhp`), `block-at` (`ctx.blockAt`, `lastPickBlock`) |
| `recorder/store.ts` | last run's files (refuses without the fetch mark or with an unreadable file), writes under the 2 MB cap |
| `recorder/lifecycle.ts` | open → pending → final (Mon 00:00, re-read, two runs ≥ 1 h apart), holds and releases |
| `recorder/boards.ts`, `payout.ts`, `vaultfile.ts`, `alerts.ts` | board.json, the paid set and vault values, the vault file, alerts |
| `recorder/manifest.ts`, `recorder/cli.ts` | a game's settings from its `game.json`; `npm run kit -- <slug>` |
| `publish/check.inline.mjs` | the publish job's check AND the week tally the recorder uses (one copy); imports only `node:fs/path/crypto` |
| `publish/render.mjs` | renders a data branch's kit jobs (record jobs, the ruler step, the publish job); `npm run kit:render` writes them into the kit's own workflow file `kit-<host>.yml` (today `kit-games.yml`, hourly at :57, sharing `games.yml`'s concurrency group). Since Mon 16 Nov 2026 they are no longer inside `games.yml`: with them it passed GitHub's 500 KB limit (`tests/audit/workflow-size.test.mjs` fails above 450 KB) |
| `testing/` | fake nodes and clock, hour-by-hour replay through the real publish check, the conformance suite, the ruler test chain, the `kit-example` and `kit-ruler-example` fixtures |
| `tests/` | the kit's own tests (run by `npm run test:audit` through `tests/audit/kit-suite.test.ts`) |

## How one hour works
1. **Clock.** `now` = the lower of the two nodes' chain times, capped at the runner's clock (FC-13); stalled or far-apart nodes stop the run.
2. **Inputs.** A game with an inputs file (FC-9) makes next week's `inputs/W<w>.json` inside its window before the week opens, on both nodes. The ended week is scored on its published file and recounted; a recount that differs holds the week.
3. **Carried state** (FC-5). The week before must be final; its `next` passes through `carryIn`. A missing week file stops the chain unless it's the game's first week or the owner sets `<SLUG>_RESET_FROM_WEEK` (G13-1).
4. **Rounds, picks, stakes.** `roundsFor`; picks from the Picks contract for every `pickRound` (and extra sources for `weekExtras`); stakes from the vault for every wallet that picked or carries a state. Both nodes must agree.
5. **Results.** `resultOf` per round on both nodes, with `ctx.vhp` (ruler cards) and `ctx.blockAt` (a block at a UTC time). `NotYet` = pending; a difference between the nodes = pending with an alert. Ruler games need a card per decided round (`cardPerRound`).
6. **Files.** The week file (rows for every wallet, hash over everything that decides money), board.json, alltime.json, the vault file only for a week the game earns in the vault (FC-26), HOLD files when a final week reads differently.
7. **Publish job.** Rebuilds every new ruler card from the published `vhp-data` with the embedded `vhp_ruler.py` (G3), then the inline check: shapes, write-once, recounts, the hour after the pending copy, the results window. Anything wrong is held with an alert; other games still publish.

## Key decisions
| Decision | What it means |
|---|---|
| D-146, D-158, D-160 | One shared kit; every new game launches on it; the kit core shipped alone |
| D-152, D-159 | Paid set and free places are computed once, here |
| D-135 | Final only after a 2 h stability wait (an hour after the pending copy could be published) |
| FC-9 (owner, 6 Nov) | Inputs (Fantasy's price list) are a write-once file, never game code in the publish job |
| G3 (owner + Ruler chat, 11–12 Nov) | The publish job embeds the whole `vhp_ruler.py` and rebuilds every new card; published files aren't rebuilt again |
| G13-1 | A gap in a game's weeks never silently resets carried state |
| `cardPerRound` (Library, 12 Nov) | On by default for ruler games; no extra pin |
| G7 (Block X + Fantasy, 12 Nov) | A time-locked round's last pick block is `blockAt(lock) − 1` (`lastPickBlock`) |
| Rolling rounds (D-342 to D-370, Over/Under; draft Fri 20 Nov) | game.json `rolling` { roundMin, gameMin, leadMin, scheduleFromMin, scheduleToMin, cancelAfterMin }: a round every roundMin on the vault's grid (id `r#####`), counted for the week and UTC day it STARTS in; a write-once `schedule/r#####.json` made between scheduleFromMin and scheduleToMin before each start (`scheduleFor`, both nodes; `ctx.schedules` holds the earlier ones); no published schedule by cancelAfterMin before the start = cancelled for everyone (void), queue unchanged (D-344). Up to 3 days ahead (VS's daily roster). A ruler game's schedule lists its `cards`, rebuilt by the publish job (R-5). **`ctx.schedules` can lack the one or two most recent rounds' files** (round n's window ends before round n−1's file is certain to be published), so `scheduleFor` must not depend on the previous round's file (Repo Lens 5 KR-1). `rollingRounds` is in `recorder/clock.ts` (a game may import it); fixture `testing/example-rolling`. A game without `rolling` is byte for byte as before (Vault K-2 and K-2b, `rolling-golden.k2*.test.ts`) |

## Capacity (CAPACITY_STANDARD)
Rule 2 is built (every run warns past 60% of the 2 MB publish cap). Rule 3 holds (page loops and the 1.9 MB write cap
throw; only display boards trim, and they say how much). Rule 4 (compact, split files) is the next kit PR. See GAME_KIT §5a.

**B2 (Sun 22 Nov):**
- **Parts weeks.** A `parts` game's week is published as `W<NNN>/`, each part under kit/parts' 2 MB cap. So its whole week has its own limit, `MAX_PARTS_WEEK_BYTES` (16 MiB), instead of the one-file 1.9 MB / 2 MB. The recorder stops at 95% of it and warns at 60% and 85%. Every real file, a plain `W<NNN>.json` included, keeps the 2 MB cap. Fantasy's sim writes and publishes every file at 5,000, 9,000 and 10,000 players.
- **Seasons (`seasonWeeks`, B3).** A season game's week file names its season's first week (`season`). In the season's later weeks it also names the first week's stakers (`firstStaked`, sorted): only they can have staked rows or the staked board that season (K1b, D-212); the publish check rebuilds the list from the first week's file. The season's stakers are peak ≥ min with voided ignored (AB-070, D-1015): a mid-season withdrawal keeps the board, though a voided wallet is still not paid that week. `resultOf` and `inputsFor` get `ctx.decided`: the season's published rounds by id, `"card"` or `"fallback"` (K9).
- **Open copy stakes (`liveWeek`, B3).** The open copy doesn't read the week's stakes (the vault's are read only after the week ends): every wallet has a zero stake and the file says `stakesUnread: true`. Nothing is paid from an open copy.
- **`liveBoard`.** For a staked weekly game without `liveWeek`, game.json `"liveBoard": true` makes every run also write `live.json` = `{ v: 1, updated, live }`. `live` is this week's board rows from the rounds decided so far, in the same shape as `board.json`'s `lastWeek`, with `final: false`.
  - It is display only: no open week file, no vault file, nothing in `alltime.json`, and it is not in the vault's kit pin.
  - The publish check takes it only for a `liveBoard` game, only for this week by its own clock, and not stamped in the future. It can't recompute the rows, because the open week isn't published.

## Known gaps (none block Fantasy's port)
- The ruler's optional `include` (G6) and `mode` card settings aren't in the kit's strict card settings yet: they join with the Ruler PRs that bring them (until then such a card fails closed).
- A ruler game can't decide a round without a card except by `cardPerRound: false` (GAME_KIT §3).
- The publish job's card rebuild hasn't been timed on the real `vhp-data` (about 30 days); 15 days of made-up data took about 4 s. Watch the first Fantasy publish runs (10-minute job limit).
- On Windows (Node 24) a few bash-only tests skip, and the symlink part of one publish test skips when Windows refuses symlinks. CI is Linux.

## Changing the kit
Repo Lens on every change; tests with every change; `npm run kit:render` after a change to `publish/` or to `vhp_ruler.py`
(a test fails if a committed workflow differs). One PR at a time; `git add` with explicit paths; tell the Library first.
