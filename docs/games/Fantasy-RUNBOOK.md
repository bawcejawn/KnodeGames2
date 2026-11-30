# Fantasy Producers: runbook ("it failed: do this")

Plain steps for the owner. Times are ET. Nothing here sends a chain transaction; chain steps are always Vault's, dry run first. Never paste keys or `.env` values anywhere. Where a step says "Variables": GitHub → KnodeGames2 → Settings → Secrets and variables → Actions → **Variables**.

## The weekly clock
- **Fri 7 PM:** next week's price list (`games-data` → `fantasy/inputs/W<n>.json`) can appear; due before **Sun 1 PM**.
- **Sun 6:55 PM:** the last lock of the week (each day locks 5 minutes before 7 PM).
- **Sun 7 PM:** the week ends; within about an hour `fantasy/W<NNN>/` and `board.json` show it as final.
- **By Wed 7 PM:** `fantasy/vault/W<n>.json` must exist (staked weeks, from week 6).

## 1. The price list is missing (alert from Sun 1 PM, or no `inputs/W<n>.json` on Saturday)
1. GitHub → Actions → **"KnodeGames recorders (kit games)"**: are runs green every half hour? If they stopped, tell Architecture (the Worker starts them).
2. Open the latest red run → "Record Fantasy Producers (kit)". If it says a node answered with a page ("invalid json … <html>"), it is a node problem: the kit retries; wait for the next run. If 3 runs in a row fail the same way, tell Architecture (spare node).
3. Do not switch Fantasy off; that stops the price list for good.

## 2. A week is held (HOLD alert email)
1. The alert names the week and, if it can be released, the exact `FANTASY_RELEASE` value. Set **exactly that value** in Variables, then wait for the next run.
2. Never leave `FANTASY_HOLD_WEEKS` holding a week past **Wednesday 7 PM** after it (the vault deadline). If unsure, ask the Fantasy chat with the alert text.
3. If an old week is stuck and blocks the next one ("week n waits on week n−1"), the Fantasy chat gives a `FANTASY_RESET_FROM_WEEK` value; set it only on that advice.

## 3. A week stays "pending" (not final) for more than 3 hours after Sunday 7 PM
Two runs an hour apart must agree before a week is final. If runs are failing, see 1. If they are green but nothing moves, tell the Fantasy chat (it reads the run's notes).

## 4. The vault file is missing on Wednesday
- At **Wed 7 PM** with no `fantasy/vault/W<n>.json`: nothing is lost. Week n pays no one; its rewards carry into Fantasy's week n+1, and stakes stay in and count for week n+1 (Vault's text). The vault bot does it. Tell Vault and the Fantasy chat.

## 5. The page shows no team sheet, prices or board
1. Check `games-data/fantasy/` has `inputs/W<this week>.json` and `board.json`.
2. If the files are there, it is the page: tell the Fantasy chat which phone and browser, with a screenshot.

## 6. Saving a team fails
- "Not enough Mana" or "Sponsor" in the message: the sponsor ran low; players with their own Mana still save. Tell Block X/Vault (sponsor).
- "Cancelled": the player said no in the wallet.
- Anything else: screenshot to the Fantasy chat; the full transaction id and koinosscan link are in the dialog after a save.

## 7. Pausing Fantasy
Set `FANTASY_ENABLED` = `false` in Variables (never delete it). Stakes are untouched and stay withdrawable. To stop earning weeks as well: Vault's `npm run bot -- game-stop 4` (dry run first).

## Who to tell
Fantasy chat (game, page, recorder notes) · Architecture (runs, nodes, the kit) · Vault (money, deadlines, sponsor) · Library (everything else).
