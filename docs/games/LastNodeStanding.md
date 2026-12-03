# Last Node Standing (game 13)

> **Last updated:** Tue 1 Dec 2026 by the Last Node chat (DoD-4/5/6). Replaces the 5 Nov version, which described the old handicap rules and a paused branch. Rules file: `web/lastnode-math.js` (the page and the recorder run the same file).

## What it is
A daily elimination race among Koinos block producers ("nodes"). Every hour the unluckiest node still standing is knocked out; players ride a node they think will last. Free to play; staked players share the game's weekly rewards.

## The event
- **One event a day**, starting 14:00 UTC (9 AM ET), first cut at 15:00 UTC, one cut every hour until one node is left (about 9 hours with 10 nodes). Picks open 24 hours before and lock at 13:50 UTC; the page sends until 13:49.
- **Field:** the VHP ruler's field card from the hour before 10:00 UTC the day before: producers with entry (at least 10 expected blocks an hour and a steady 14-day record), the biggest 23 by VHP.
- **The cut:** each hour the ruler measures every node's luck (blocks signed against what its VHP expects, compared with the whole network, so size doesn't matter). The standing node with the worst luck is cut; equal luck: the larger address. A node whose VHP leaves the hour's band (down more than 5%, up more than 25%) is void and cut that hour, as is a node without entry.
- **Week-7 rule (AB-076, owner D3 option B, #145):** from vault week 7 (Mon 7 Dec 00:00 UTC), a void or no-entry node that still has its luck can't end the event by itself. If cutting it would leave at most one node, it joins that hour's luck cut and only the lowest luck goes. `FINAL_LUCK_FROM_WEEK = 7`.
- **Timing:** the ruler's card for an hour lands 1 to 2.5 hours after the hour (D-921). The page says "Next cut soon" and "waiting for the ruler's data" until then, and "late" after about 3 hours.

## Picks and points
- A start node plus an optional backup (one Picks transaction). The backup takes over automatically at the first cut of your node, if it's still standing (one jump per event).
- **Points:** 1 for each cut your node survives, plus 5 for riding the winner without jumping, or 3 after a jump. Board order: points, then rides, then fewer jumps; exact ties share.
- **Void event:** if every remaining node goes out in the same hour, there is no winner and no one scores that event.

## Rewards
- **Staked board:** wallets with at least 1 VHP staked in game 13 that week share the game's weekly part by the standard rules.
- **Free play board:** everyone else, guests included (D-957). The top two win 2 VHP and 1 VHP **when the free prize is on**.
- **Free-prize switch** (`prize-settings` branch, `free-prizes.json`): game 13 is **off through week 6 and on from week 7** (set Mon 30 Nov). The page reads the same switch, so its prize line changes by itself.
- **Results file:** `games-data/lastnode/vault/W<week>.json`. A void day scores nobody.

## Watch-and-hold
- A suspicious week (watch-and-hold) is published as `vault/HOLD-W<week>.json` instead of being paid. The recorder's error says how to release it after review: `gh variable set LASTNODE_RELEASE_WEEKS --body "<week>"`.
- **Known gap (AB-068, fix in Audit-fix's PR G):** the recorder does not yet write `vault/RELEASE-W<week>.json`, which the vault bot needs to lift a hold. Until PR G merges, **a held Last Node week rolls over**: its bucket stays in the game and pays nobody that week; no money is lost. PR G also adds the results seal to `lastnode.yml`.

## How it runs
- **Recorder:** `.github/workflows/lastnode.yml`, every 20 minutes (`2,22,42 * * * *`) plus the Cloudflare Worker trigger; publishes to `games-data/lastnode/` (`D<date>.json`, `index.json`, `board.json`, `vault/`).
- **Data:** ruler cards on `vhp-data` (`h/<block-hour>.json`); the page reads through the `data.knodegames.com` mirror.
- **Kit move (batch 1):** replay weeks 5 and 6; shadow from Mon 7 Dec (weeks 7 and 8, the first weeks of the week-7 rule); switch Wed 23 Dec after 7 PM ET. The old recorder publishes until the switch.

## If something goes wrong (runbook)
| What you see | What it means | What to do |
|---|---|---|
| Page: "waiting for the ruler's data" | Normal: the hour's card lands 1 to 2.5 h after the hour | Nothing. |
| Page: "late" (after about 3 h) | The ruler card is overdue | Tell the Ruler chat and the Last Node chat. Don't edit scores by hand. |
| A red "Last Node" run in Actions | The recorder or its publish check refused | Open the run, copy the red line to the Last Node chat. Don't re-run all jobs. |
| Red run: "HELD for your review" | Watch-and-hold flagged last week | Review with Vault first. Until PR G merges a release can't pay out (the week rolls over). |
| Free-prize line wrong on the page | The switch and the page disagree | Run `npm run prizes -- list` (read-only) and send the output to the Last Node chat. |

**Turning the free prize on or off** (owner, with Vault reading; never Sun 6:30 to Mon 7:30 PM ET): `npm run prizes -- list`, then a preview `npm run prizes -- on 13` (or `off 13`), then after Vault's OK `npm run prizes -- on 13 --send --from <week>`. The full steps are in `claude/lastnode/DRYRUN-LASTNODE-PRIZE-2026-12-01.md`.

## The page (DoD-4)
Title and clock, then **Your run** (the pick area) on the first screen, then the arena (the leader, your node, the node at risk and the 4 nearest the cut; "Show all" for the rest), then the Scouting report, leaderboard and How it works, folded. "Copy my race" share text once a run is over (#235).
