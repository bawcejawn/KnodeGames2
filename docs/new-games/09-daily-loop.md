# 9. The Daily Card: build spec

| | |
|---|---|
| Slug and page | `daily-card` · lives on the Home page (`web/index.html`) and at `web/daily-card.html` (same card, a short URL for share links) |
| Branch for Claude Code | `game/daily-card` |
| Size | L in total, shipped in two phases (Phase 1 is about M: the shell on the games that already exist) |
| Picks game | **None of its own.** The Daily Card is a hub: it reads open rounds from the other games and sends first picks through the shared `send-picks.js` batch. Streak, the week ribbon, the producer album, and friend links are saved in this browser for guests (and later can be kept with a connected wallet). Confirm in repo whether one signature can already batch first picks from more than one Picks game. |
| Picks a day | The card itself adds no extra pick type. A typical evening on the card is about 8–12 sponsored first picks, leaving room in the 40-Mana day for anyone who wants to "play the rest" (more Block X rows or more Block Clock laps). |
| Reuses | `web/js/lib/send-picks.js`, `web/mana.js`, `web/games.js`, `web/weeks.js`, `web/games.json`, each game's pick and board helpers, the existing Home page chrome |

This spec sits beside the eight game specs in this folder. It does not replace them. Build Phase 1 against the games that are already live, so the evening stops being a tour of five pages even before the new games ship. Plug each of the eight in as it goes live.

## 1. Pitch and player fantasy
**Tonight's picks, on one screen, in under two minutes.** After the 7 PM ET Mana reset, you open Knode and see one Daily Card: last night's results, a gentle streak, how many first picks you have left, and every decision that matters today. You make the calls, tap **Send my N picks** once, and you're done. If you want more, **Play the rest** is there — it is never required to keep the streak.

The fantasy: **an evening sports card**, like checking the day's slate, not a homework list of separate websites. The two bots, Nightfall (`12QQJvFTzb9626W7FRCVboHdbJ3hsSaj9i`) and Vexa (`1J5njvbMiWcw5n2Mf4dLch6d5AdfuzrMuE`), found that filling every open slot was possible, but hopping from Race to Block X to More or Fewer to Last Node to Fantasy made the night feel like work. The Card is the fix.

## 2. Player flow, screen by screen (exact UI copy)

**Screen A: first visit (not signed in)**
- Home hero stays short: "Tonight's card is ready." Sub: "Free picks on the Koinos chain. One screen, under two minutes."
- Buttons: **Play free** · **How it works**
- Small print: "Free to play. No fees, ever. A first pick is paid by Knode's Mana sponsor."

**Screen B: the Daily Card (signed in), at or after 7 PM ET, or any time before the day's locks**
- Title: **Tonight's card**
- Status strip: "Week 6 · Monday · 28 of 40 first picks left · resets 7 PM ET"
- Streak strip: "6-day streak · 1 shield left this week" (if no streak: "Play tonight's card to start a streak.")
- **Last night** card (no action): "Your captain finished 2nd ✓ +6. Block Clock: so close — 2 seconds over the line. Thesis: +1 (you backed Armana in Race and Captain's Call)." If nothing has resolved yet: "Results will show here when the first rounds finish."
- **Already set this week** (read-only on the card): "Anchor: @jgapool · Fantasy team saved · Cup club: Armana." Each name is a link to that game if the player wants to change it there. If one is missing: a one-line **Set this week** button that jumps to that game (Fantasy, The Anchor, and My Club are weekly, not daily).
- **Today's calls**, one row each, only for rounds that are actually open. Exact row labels:
  - "Captain's Call — who's today's captain?"
  - "Comeback Kid — who beats their own form today?"
  - "Salary Puzzle — Quick lineup" (a suggested legal team, which the player can edit; tapping the row opens the three slots)
  - "VHP Tide — will total VHP rise or fall today?"
  - "Fairway — holes 4, 5 and 6" (three compact number inputs)
  - "Producer Cup — today's matches"
  - "Producer Race — the 1:00 AM ET race" (or whichever race is the next open one)
  - "Who Signs Block X — the next open block"
  - "More or Fewer — the next open game"
  - "Block Clock — the next lap" (one lap only)
  - "Last Node Standing — today's pick" (only if a pick is still open)
  - "Daily Questions — today's questions" (only if they are posted)
  - "Today's extra — Name this 7-day chart" (the surprise challenge; a **Skip** button sits on the row)
- Under the rows, one quiet Thesis hint when it applies: "Armana is on your Race and your Captain's Call. If she has a scoring day in either game, you also earn a Thesis point."
- Friend strip, only if a friendly rivalry is on: "You're 14–11 vs Vexa this week." Button: **Share a friendly match**.
- Week ribbon: seven small nodes, "4 of 7 days played this week · a weekly title at 5, a gold title at 7." Titles are cosmetic only.
- Producer album teaser: "11 of 16 Cup producers stamped this month."
- Sticky bar, above the phone tab bar: **Send my 9 picks** · Hint: "A first pick is free: Knode's Mana sponsor pays. Changes aren't sponsored, and they aren't made from this card."
- A text link under the bar: **Play the rest** — "More Block X blocks, more Block Clock laps, and the full game pages. Optional. Your streak is safe either way."

**Screen C: confirm**
- "Send your 9 first picks?" A one-line list of each call. **Send** · **Cancel**
- If one row is still blank: "3 calls aren't filled yet. Send the 6 you chose, or go back." Never force a full card. A partial send still counts as "played today" for the streak.

**Screen D: sent**
- "Picks sent — 9 first picks are in. Your 7-day streak is safe for today."
- "Come back when the first result lands, around 8 PM ET" (use the soonest real resolve time of the calls just sent; never invent a countdown). An **Add to calendar** link is optional.
- If a near-miss from earlier in the day is already known, show it here too: "This morning's Clock lap: so close — 2 seconds over the line."

**Screen E: Play the rest**
- Title: **Play the rest**
- "Your streak is already safe today. These are optional first picks, still paid by the sponsor if you have Mana left."
- Remaining open Block X blocks, later Block Clock laps, a link to the full Salary Puzzle, and the usual game pages.
- The same "N of 40 first picks left · resets 7 PM ET" meter stays visible.

**Screen F: a missed day (honest, not punishing)**
- If the player returns after missing a day, and a shield is left: "You missed yesterday. Use your weekly streak shield to keep the 6-day streak?" Buttons: **Use shield** · **Let the streak reset**. Either way, points, stamps, and titles already earned stay. There is no other penalty.
- If no shield is left: "The streak resets to 0, and you can start a new one tonight. Nothing you already earned is taken away."

**Errors (exact copy)**
- Locked row: "That round has locked. It wasn't included in this send."
- Mana cap: "You've used today's 40 free first-pick Mana. New first picks open at 7 PM ET. Nothing else was sent."
- One game failed to read: "Couldn't check your current Captain's Call, so that row wasn't sent. The other 8 picks went through. Try Captain's Call again in a moment."
- Wallet cancelled: "Cancelled in your wallet. Nothing was sent."
- Guest backup (only after a first successful send, never before): the existing guest backup message, once.

**How it works (short page, linked from Screen A)**
- "One card, once a day, usually after 7 PM ET. Make the calls you want, send them together, and you're done in under two minutes."
- "A first pick is free. Changing a pick, on that game's own page, uses your own Mana. Guests can't change picks."
- "Your streak grows when you send at least one first pick from the card. One missed day a week can be covered by a streak shield. We never take away points you already earned."
- "Thesis points are a small extra line when you back the same producer in more than one game and that producer actually scores. Each game still scores on its own. There is no extra reward for getting the whole card right."

## 3. Rules and scoring

**Played today (streak).** Sending at least one first pick from the Daily Card after the day's Mana reset (00:00 UTC = 7:00 PM ET) marks the UTC day as played. Opening the site with no send does not count. "Play the rest" picks also count if the player never opened the card, so a person who only plays Race still keeps the streak. The flame is cosmetic plus a title (see the week ribbon). It never changes game points.

**Streak shield.** Each week (Monday 00:00 UTC, the same turn as `web/weeks.js`) the player gets **one** shield. Using it covers exactly one missed UTC day. Unused shields do not stack into the next week. Shields never cost Mana or money, and they cannot be bought.

**No punishments.** A broken streak does not remove points, stamps, ribbons, or titles already earned. There are no fake timers, no "last chance" lies, no pay-to-keep-a-streak, and no dark-pattern urgency. Lock times are the real lock times of the underlying games.

**The card does not rescore the other games.** Captain's Call, Fantasy, Race, the Cup, and the rest keep the scoring in their own specs. The Daily Card adds only two extra lines, both free and cosmetic-or-small:

1. **Thesis points (small, published, not a combined set bonus).** If the same producer appears in two or more of the player's *active* picks — Captain's Call, Comeback Kid, Race (any open race), The Anchor, Fantasy or Salary Puzzle, Producer Cup club — and that producer has a *scoring result* that day in at least one of those games (for example a Captain's Call score, a Race place in the points, a Cup match win, or Fantasy day points above 0), the player earns **+1 Thesis point** for the day. If the producer is in three or more of those picks and scores in at least one, **+2** for the day. The daily cap is **+2**. Thesis points do **not** require the player to be right in every game, and there is **no** extra reward for filling or hitting the whole card. Official game boards stay unchanged; Thesis has its own tiny Today / This week line on the card and on the Leaders "Free play" week view. Worked example: Armana is the Race pick and the Captain; she finishes 2nd in Captain's Call (+6 there) and 4th in the Race (no Race points). Thesis: +1. If she had also been the Anchor, Thesis: +2, still not more.

2. **Week ribbon (cosmetic only).** Play 5 days in the UTC week: the title "Week 6 regular." Play all 7: the title "Week 6 gold." Titles are names and badges. They never change picks, points, or prizes.

**Producer album (cosmetic only).** A stamp is added for a producer when the player has a *successful* call on that producer (Captain's Call top 3, a Race place that scores, a correct Block X signature, a Cup match called correctly, and so on — each game's own success rule). Completing a published set (for example "all 16 producers in this week's Cup") grants a title. Stamps are never sold, never random, and never paid for.

**Today's extra (the surprise challenge).** Once per UTC day, the card shows one short, skippable skill call, chosen from a published rotation (examples: Name That Chart, Hot Hand, a one-hour Head-to-Head Heat between two producers). It is a first pick like any other, sponsor-paid, and it stays until that extra's own lock or until the player skips it. Skipping does not break the streak. The rotation is written in a schedule file; it is not rolled at open time, and it is not sold. If the extra's game is not built yet, Phase 1 uses a simple on-site extra: "Will the next 100 blocks be Faster or Slower than the recent pace?" (the same question as Block Clock, or a pointer to the next Block Clock lap if that game is live).

**Friend rivalry.** A player can copy a "Play me this week" link. A friend who opens it as a guest (or with a wallet) is paired for the current `KWeeks` week. Both play their own Daily Cards. A running "you're 14–11 vs __" bar compares *card points* for the week: the sum of that week's official points from the games on the card, plus Thesis. The winner gets only a title ("Led the week vs [name]"). No pot, no prize, no entry fee. Either player can end the pair at any time, which only hides the bar.

**Sunday.** Same site rule as every game: "Sunday is review day: results are checked and paid from Monday." Sunday UTC rounds are fun rounds and do not count on the week board. The week ribbon still treats a Sunday play as a day played for the cosmetic ribbon.

**Partial cards.** Any non-empty send counts as played today. Empty rows are skipped. The card never auto-fills a pick the player didn't choose, except the clearly labelled **Quick lineup** / **Use my Fantasy captain** / **Use my Anchor** helpers, which the player must tap.

## 4. On-chain data and how to read it
The Daily Card reads other games; it does not invent a new chain data source.
- **Open rounds and current picks:** each game's existing `get_pick` / open-round helper, through the same reads those pages already use. If a read fails, that row shows "Couldn't check this call" and is left out of the send (the More or Fewer rule: never treat a failed read as "no pick").
- **Results and near-misses:** published finals and live views already on those games (Race places, Block Clock lap time vs the line, Captain's Call day score, and so on). A near-miss is a result that did not score, but was inside a published band (for Block Clock, inside 2% but not a dead heat; for Fairway, one stroke from exact; for Captain's Call, 4th place). Confirm each band in that game's spec and math file; do not invent new ones.
- **Mana meter:** `web/mana.js` and the sponsor's per-wallet usage (`get_usage` / `would_pay`, confirm in repo). The card must show the same 40-a-day, 7 PM ET reset numbers the live site already confirmed.
- **Week labels:** `KWeeks.of(ms)` and `KWeeks.label(w)` only. Never hardcode a week number or date.
- **Sends:** only through `web/js/lib/send-picks.js` (`SP.plan`, `SP.confirm`, `SP.send`). First picks may be sponsored and batched. A change is never offered on the Daily Card (guests can't change picks; named wallets change on the game's own page, never sponsored).
- **Confirm in repo first:** can one `SP.send` include first picks for more than one Picks game under one signature? If yes, do that. If no, the confirm step still looks like one Send to the player, and the helper sends the operations in a short sequence with a single "Sending 2 of 9…" status. Never open a second confirm modal mid-way if the first already went through; report what landed and what is still open.

**How picks are recorded:** there is no new Picks contract for the Card itself. Each row writes to the game it belongs to, with that game's `game`, `round`, `producers` or `number`. Adding the Card must not require a new on-chain game id. Streak, shields, ribbons, album stamps, and friend pairs start in this browser (`localStorage` keyed to the current guest or wallet address). The page must say, in small print: "Your streak is saved in this browser. A connected wallet can keep it across devices (Phase 2, if the repo already has a place for small player prefs; if not, keep it in the browser and say so)." Never store a key. Never write streak data to a new contract in this job.

## 5. Sponsor Mana fit
A first pick on the card is paid by Knode's Mana sponsor, same as on the game pages. A typical card send is about 8–12 first picks, or about 10–16 Mana if a send costs about 1.3 (confirm with `bot/mana-limits.ts` before launch). That leaves room in the 40-a-day cap for Play the rest. The cap is shared across every game.

**Sponsor Mana rules (all games):** a first pick is paid by Knode's Mana sponsor. A change is never sponsored: it goes out alone on the player's own Mana, and guests can't change picks at all. Carl's cap is **40 free Mana per player per day, about 280 a week**, resetting at **00:00 UTC (7:00 PM ET)**; the site's code says "the sponsor counts by UTC day" (`web/mana.js`). The cap covers every game together, so the card must show the meter and must refuse a send that would go over, with the exact error in section 2. Confirm in repo: the repo's sponsor README still lists the older defaults (25 a day and 150 a week per wallet, about 1 Mana per transaction), so read the live caps with the sponsor's `would_pay`/config read, or from what `mana.html` shows. Confirm in repo too: the per-send Mana limit is in `game.json` `sponsor.actions[].manaLimit` (More or Fewer and VS use 1.3; the most allowed is 2.4, `SPONSOR_TX_CAP` in `tools/game-manifest.mjs`).

The Card itself has no change action and no extra sponsored send type.

## 6. Leaderboard, Block Golf, retention, share
- **Board:** a small "Daily Card" week line is enough: days played, Thesis points, card points (the sum already defined in Friend rivalry). Use `KBoard.create` if a board file is needed; otherwise the card and the friend bar are enough for Phase 1. `free: { show: 6, prize: "The Daily Card is free play and pays no prizes." }` if a board is shown. Free prizes stay **off**. Bot wallets Carl runs stay excluded from any prize by address.
- **Block Golf:** no new hole. The Card is a hub, not a scored game of its own. Do not add it to `COURSE_ORDER`.
- **Retention hooks (healthy only):** the 7 PM ET reset is the daily ritual; last night's results are on the card when you return; the streak flame and one weekly shield; the week ribbon titles; the producer album; a friend bar; a skippable today's extra; near-miss copy; a real "come back at" time after send. No points for filling the whole card. No loot boxes. No paid season pass — the ribbon is free.
- **Share card text:**
  - After send: "Tonight's Knode card is in — under two minutes. Play me this week: knodegames.com/daily-card.html?vs=…"
  - Result: "My captain finished 1st and I was 2 seconds short on the Clock. Free to play: knodegames.com"

## 7. Mobile and accessibility
The card is one column on phones. Rows are full-width, at least 44px tall (56px when the row includes a choice control). The sticky Send bar sits above the Games / Stake / Leaders / More tab bar, using `env(safe-area-inset-bottom)`. "Play the rest" is a text link, not a second sticky button. Friend and ribbon strips wrap; never `white-space: nowrap` across a row.
**Shared mobile rules (from the current site):** phones are up to 760px wide. The fixed bottom tab bar (Games / Stake / Leaders / More) is there, so the sticky "Send" bar must sit above it, using `env(safe-area-inset-bottom)`. Layouts are one column under 640px, `.wrap` is `min(1160px, 100% − 32px)`, and tap targets are at least 44px (the tab bar uses 52px). Use the tokens in `web/styles.css` `:root` (`--ink`, `--muted`, `--line`, `--violet`, `--mint`, `--rose`, `--sun`) and the shared `.btn`, `.card` and `.board` classes, plus `web/game-page.css`, instead of a big inline `<style>`. Keep every text a page builds as `textContent`, never HTML strings (a rule the repo's page tests check).
**Shared accessibility rules:** every choice is a real `<button>` with `aria-pressed`. Countdowns use `aria-live="polite"` and update at most once a minute for screen readers; the visible ticker can tick each second. Color is never the only signal: every result also gets a word or icon (✓ Right, ✗ Missed, ⏸ Void, or "so close"). Honor `prefers-reduced-motion`, with no flashes or slides. Every chart has a text summary under it. Everything works with a keyboard alone (Tab, Enter and Space), with a visible focus ring. Contrast is at least 4.5:1 in light and dark.

## 8. Edge cases and anti-abuse
- **A new game is not live yet.** Hide that row. The card must work with only the live games. Phase 1 is exactly this: Race, Block X (next block only), More or Fewer (next game only), Last Node if open, Fantasy as "already set," Daily Questions if posted, VS hidden or folded into the friend bar (VS is a test and a weak game).
- **Too many open rounds to fit two minutes.** The card shows only the *next* Race, the *next* Block X, the *next* More or Fewer, and *one* Block Clock lap. Everything else is Play the rest. This is the rule that stops the evening becoming a chore again.
- **Salary Puzzle on a 2-minute card.** The default control is **Quick lineup** (a legal suggested team using the same Best value idea as Fantasy). The player can edit before send. Never send a Quick lineup the player didn't tap.
- **Fairway holes that lock at different times.** Show only holes that are still open. If one of today's holes has locked, say so and leave it out of the send.
- **Browser storage wiped.** Same risk as a guest wallet. Copy: "Your streak is saved in this browser, with your guest account. If this browser forgets the guest, the streak resets. Your on-chain picks and points are unchanged."
- **Two guests, two streaks.** A streak is keyed to the current address. It must not leak from one guest to another on the same machine.
- **Friend link abuse.** A pair is one to one for the week, not a leaderboard of strangers. No rewards that could be farmed by many fake friends. Titles only.
- **Thesis farming.** The +1 / +2 cap and the "must actually score" rule stop a player from lining up the same weak producer everywhere for free points.
**Shared edge cases and anti-abuse (all games):**
- **Locks are on chain.** The contract refuses a pick at or after `target − lead`. The page also hides Send in the last 60 seconds, as More or Fewer does. A pick that lands late is the contract's "locked" error, shown as: "That round has locked. Nothing was sent."
- **Two nodes must agree.** The recorder decides only when both RPC nodes agree. A difference leaves the round pending, with an alert. If the VHP Ruler hasn't made a card in time, the game's own void rule applies, and a void round scores 0 for everyone. It is never guessed.
- **Many guest wallets (sybil).** The sponsor's per-wallet and network caps bound the cost. Free prizes stay **off** (`freePrizeDefault: "off"`) until Carl decides otherwise. Bot wallets Carl runs are excluded from any prize by address.
- **No information edge.** Every number a player sees before the lock is public and fixed in a write-once schedule file, or comes straight from the chain. The operator can't see picks before the lock in any way the public can't.
- **Producers playing their own game.** A producer could pick itself. Where a producer could change the outcome (go offline, move VHP), the game uses the VHP Ruler's credited blocks and its card rules (`cardVhp` and card credit, `docs/VHP-RULER.md`), which were built to stop that.
- **Sunday.** Rounds that start on Sunday UTC are fun rounds. They count on Today and All time, never on the week (`docs/standards/WEEK_CYCLE.md`), and the page shows the required line: "Sunday is review day: results are checked and paid from Monday."
- **Failed reads.** If a pick can't be read, nothing for that row is sent. If a data file fails its check, it is never shown.

## 9. Files to create or change
This is a hub, not a kit game. Do **not** run `npm run game:new` unless you discover in repo that a kit shell is the cleanest way to host the page. Prefer a Home-page module plus `web/daily-card.html` that reuses `send-picks.js`.

- `web/js/lib/daily-card.js` (or a path that matches repo conventions): collect open rows, plan the batch, streak / shield / ribbon / album / friend state, Thesis math.
- `web/js/lib/daily-card-math.js` plus `tests` (or `games/daily-card/tests/` if a kit folder is justified): Thesis +1/+2, streak shield, week ribbon, near-miss helpers. Worked examples in section 3 are tests.
- `web/index.html` / `web/index.js` (and the assemble-site sources of Home): when a guest or wallet is present, the Daily Card is the first thing on Home. Confirm in repo which file is the real Home source.
- `web/daily-card.html`, `web/daily-card.js`, `web/daily-card.css`: the short URL and share-link landing, same card as Home.
- `web/mana.js` and the game pages: add the shared "N of 40 first picks left · resets 7 PM ET" meter if it is not already there (this meter is also improvement #2 in the Monday note). Reuse one helper; do not draw three different meters.
- `web/games.json`: a Home/All-games card `{ "id": "daily-card", "name": "Tonight's card", "short": "Tonight's picks, on one screen.", "kinds": ["free"], "status": "preview", "href": "daily-card.html" }`. Confirm icon and accent with the existing tests.
- `tools/site-nav.mjs`: put "Tonight's card" first in the TOP Games menu and in the phone Play list, then run the rewrite command (confirm in the file header).
- `web/sitemap.xml`: add `daily-card.html`.
- `web/weeks.js`: **no change.**
- `docs/games/DailyCard.md`: the rules doc, in plain words, including the hard "what we will not do" list below.
- `docs/standards/WEEK_CYCLE.md`: a row for the Daily Card's streak / ribbon week, which follows the same Monday 00:00 UTC week.
- `docs/new-games/09-daily-loop.md`: save this spec in the repo on the branch.
- Tests: Thesis and shield cases; "next open Block X only"; a failed `get_pick` leaves that row out; a partial send still marks the day played; storage keyed to the address; no betting words in copy. Update `tests/audit/site.games-cards.test.mjs` and `tests/audit/site.game-icons.test.mjs` if they list games.
- **Do not edit** `kit/` or `contracts/`. Do not change another game's scoring math. Game pages may add a "Also on tonight's card" link, only if that is a one-line change listed in the pull request.

**What we will not do (write this in the rules doc):** no entry fees, wagers, odds language, player-funded prizes, loot boxes, or paid randomness; no paid season pass and no paid streak freeze; no taking away earned points; no fake timers or false urgency; no extra points for getting the whole card right; no auto-sent picks the player didn't choose; no keys or wallet addresses in code.

## 10. Claude Code prompt pack

**Before Prompt 1:** drag this file into the Claude Code chat, or paste it under the prompt.

**Prompt 1: build the shell on the games that already exist**
```text
Ground rules for this whole job (follow every one):
- Work only on a new branch named `game/daily-card`, made from the latest `main`. Never commit to `main`.
- Never push, open a pull request, merge, deploy, publish, or start any GitHub Actions workflow. When you finish, stop and ask me: "Ready to push branch game/daily-card?" Then wait for my yes.
- Never read, create, print, or use private keys, seed phrases, WIFs, `.env` files, tokens, or passwords. Never add or change contract source, contract addresses, or wallet addresses. Never run a command with `--send`, `--mainnet`, or `CONFIRM_MAINNET`, and never run `npm run picks`, `npm run sponsor`, `npm run vault`, or `npm run desk` (not even a dry run). On-chain steps, like adding a Picks game, are mine to do later.
- Nothing may cost money: no paid services, accounts, or APIs.
- No gambling anywhere: no entry fees, wagers, odds, player-funded prizes, loot boxes, or paid randomness. Don't use the words bet, wager, odds, parlay, jackpot, or gamble in this feature's text. Points come only from correct or close calls. Do not give extra points for getting a whole set of calls right. Do not take away points already earned. Do not add fake timers or false urgency.
- Don't guess repo facts. Wherever the spec says "confirm in repo", find the answer in the code and tell me what you found and where.
- Don't edit anything under `kit/` or `contracts/`, and don't change another game's scoring files unless the spec lists them.
- Run the site on this computer and test it before you finish.
- End your reply with three things: (1) a list of every file you added or changed, (2) the commands you ran and whether they passed, and (3) "How to check it worked": a short numbered checklist in plain beginner language that tells me what to open, what to click, and what I should see.

Job: build Phase 1 of "The Daily Card" in this repo (KnodeGames2) from the spec I attached (09-daily-loop.md). Phase 1 uses only games that are already live.
1. Create branch game/daily-card from the latest main. Save the spec as docs/new-games/09-daily-loop.md.
2. Read first: README.md, web/index.html, web/index.js, web/games.js, web/games.json, web/mana.js, web/js/lib/send-picks.js, web/weeks.js, web/blockx.js (or the Block X page), web/race.js, web/overunder.js, web/lastnode.js (or their real paths), docs/standards/WEEK_CYCLE.md, bot/picks.ts.
3. Tell me first, with file paths: (a) can send-picks.js batch first picks from more than one Picks game under one signature? (b) which file is the real Home page source after assemble-site? (c) how the live 40-a-day sponsor cap and 7 PM ET reset are read today? If a batch across games is not supported, use the fallback in section 4 of the spec and say so.
4. Build the Daily Card module and put it first on Home for a signed-in guest, plus web/daily-card.html as the short URL. Screens B–F and the exact copy in section 2, for these rows only when they are open: the next Producer Race, the next Block X block, the next More or Fewer game, Last Node Standing if a pick is still open, Daily Questions if they are posted, and Fantasy as an "already set this week" status. Hide VS as a card row (the friend bar comes in Prompt 2). "Play the rest" lists the remaining Block X blocks.
5. Add the Mana meter "N of 40 first picks left · resets 7 PM ET" on the card, and reuse the same helper on the Mana page if that page still shows 0 for a sponsored guest.
6. Add streak and one weekly shield, saved in this browser and keyed to the current address, with the exact missed-day copy. No new contract.
7. Every send goes through send-picks.js. No Change action on the card. A failed read of one row must not send that row and must not wipe the others.
8. Tests for: a partial send marks the day played; a failed get_pick leaves that row out; the card shows only the next Block X; streak storage is keyed to the address; no betting words in the copy.
Run the site locally and test it with a guest at 375px and desktop widths, then give me the list of changes and the how-to-check checklist.

How to run the site locally (confirm in repo; this is what README.md and docs/GO-LIVE.md say today):
1. `npm ci`
2. `npm run site` (this runs `tools/ci/assemble-site.mjs` and writes `dist-site/`, which is gitignored; never commit it)
3. `npx --yes http-server dist-site -p 8080 -c-1`, then open http://localhost:8080/ and http://localhost:8080/daily-card.html
4. Tests: `npm test`, `npm run lint`, and the new Daily Card tests you added (tell me the exact command).
```

**Prompt 2: wire the eight new games, Thesis, and the habit hooks**
```text
Ground rules for this whole job (follow every one):
- Work only on a new branch named `game/daily-card`, made from the latest `main`. Never commit to `main`.
- Never push, open a pull request, merge, deploy, publish, or start any GitHub Actions workflow. When you finish, stop and ask me: "Ready to push branch game/daily-card?" Then wait for my yes.
- Never read, create, print, or use private keys, seed phrases, WIFs, `.env` files, tokens, or passwords. Never add or change contract source, contract addresses, or wallet addresses. Never run a command with `--send`, `--mainnet`, or `CONFIRM_MAINNET`, and never run `npm run picks`, `npm run sponsor`, `npm run vault`, or `npm run desk` (not even a dry run). On-chain steps, like adding a Picks game, are mine to do later.
- Nothing may cost money: no paid services, accounts, or APIs.
- No gambling anywhere: no entry fees, wagers, odds, player-funded prizes, loot boxes, or paid randomness. Don't use the words bet, wager, odds, parlay, jackpot, or gamble in this feature's text. Points come only from correct or close calls. Do not give extra points for getting a whole set of calls right. Do not take away points already earned. Do not add fake timers or false urgency.
- Don't guess repo facts. Wherever the spec says "confirm in repo", find the answer in the code and tell me what you found and where.
- Don't edit anything under `kit/` or `contracts/`, and don't change another game's scoring files unless the spec lists them.
- Run the site on this computer and test it before you finish.
- End your reply with three things: (1) a list of every file you added or changed, (2) the commands you ran and whether they passed, and (3) "How to check it worked": a short numbered checklist in plain beginner language that tells me what to open, what to click, and what I should see.

Continue on branch game/daily-card with docs/new-games/09-daily-loop.md.
1. Add card rows, only when those games exist in this branch or on main: Captain's Call, Comeback Kid, Salary Puzzle (Quick lineup helper), VHP Tide, Fairway (open holes only), Producer Cup (today's matches plus "already set" My Club), The Anchor as "already set this week", and one Block Clock lap. If a game is not in the tree yet, hide the row and list which ones you skipped.
2. Implement Thesis points exactly as section 3: +1 or +2 a day, only when a lined-up producer actually scores, official boards unchanged, daily cap +2, with the worked example as a test.
3. Add the week ribbon titles, the producer album stamps, Today's extra (skippable, schedule-file rotation; if the extras are not built, point at the next Block Clock lap), near-miss copy, the "come back at" real time after send, and the friend-rivalry link and week bar (titles only).
4. Hook the shared Mana meter and "Play the rest" for leftover Block X rows and extra Block Clock laps.
5. Tests: the Thesis worked example; album stamps only on success; a skipped extra does not break the streak; a friend pair is one-to-one and title-only.
6. Run npm test, npm run lint, and the Daily Card tests. Run the site locally, fill a Phase-2 card with a guest, send a partial card, use a streak shield in a mocked missed-day state, and check 375px and desktop.
Then give me the list of changes, the test results, and the how-to-check checklist.

How to run the site locally (confirm in repo; this is what README.md and docs/GO-LIVE.md say today):
1. `npm ci`
2. `npm run site` (this runs `tools/ci/assemble-site.mjs` and writes `dist-site/`, which is gitignored; never commit it)
3. `npx --yes http-server dist-site -p 8080 -c-1`, then open http://localhost:8080/ and http://localhost:8080/daily-card.html
4. Tests: `npm test`, `npm run lint`, and the Daily Card tests you added (tell me the exact command).
```

**Prompt 3 (optional): polish and fix**
```text
Ground rules for this whole job (follow every one):
- Work only on a new branch named `game/daily-card`, made from the latest `main`. Never commit to `main`.
- Never push, open a pull request, merge, deploy, publish, or start any GitHub Actions workflow. When you finish, stop and ask me: "Ready to push branch game/daily-card?" Then wait for my yes.
- Never read, create, print, or use private keys, seed phrases, WIFs, `.env` files, tokens, or passwords. Never add or change contract source, contract addresses, or wallet addresses. Never run a command with `--send`, `--mainnet`, or `CONFIRM_MAINNET`, and never run `npm run picks`, `npm run sponsor`, `npm run vault`, or `npm run desk` (not even a dry run). On-chain steps, like adding a Picks game, are mine to do later.
- Nothing may cost money: no paid services, accounts, or APIs.
- No gambling anywhere: no entry fees, wagers, odds, player-funded prizes, loot boxes, or paid randomness. Don't use the words bet, wager, odds, parlay, jackpot, or gamble in this feature's text. Points come only from correct or close calls. Do not give extra points for getting a whole set of calls right. Do not take away points already earned. Do not add fake timers or false urgency.
- Don't guess repo facts. Wherever the spec says "confirm in repo", find the answer in the code and tell me what you found and where.
- Don't edit anything under `kit/` or `contracts/`, and don't change another game's scoring files unless the spec lists them.
- Run the site on this computer and test it before you finish.
- End your reply with three things: (1) a list of every file you added or changed, (2) the commands you ran and whether they passed, and (3) "How to check it worked": a short numbered checklist in plain beginner language that tells me what to open, what to click, and what I should see.

Continue on branch game/daily-card. Polish pass:
1. Check the copy word for word against section 2 of the spec, including errors, How it works, the missed-day shield, and "Sunday is review day: results are checked and paid from Monday."
2. Accessibility and mobile checks from section 7. The Send bar must sit above the tab bar. Rows must wrap on a 375px screen. No nowrap rows.
3. Performance: the card must not pull the Home first-load into another heavy RPC loop. Reuse cached reads the game pages already make. Tell me how many extra network calls a first card view adds.
4. Confirm there is no auto-send, no paid ribbon, no betting words, and no change action on the card.
Run all the tests again, then give me the list of changes and the how-to-check checklist.

How to run the site locally (confirm in repo; this is what README.md and docs/GO-LIVE.md say today):
1. `npm ci`
2. `npm run site` (this runs `tools/ci/assemble-site.mjs` and writes `dist-site/`, which is gitignored; never commit it)
3. `npx --yes http-server dist-site -p 8080 -c-1`, then open http://localhost:8080/ and http://localhost:8080/daily-card.html
4. Tests: `npm test`, `npm run lint`, and the Daily Card tests you added (tell me the exact command).
```

## 11. Acceptance checklist
- [ ] A signed-in guest opening Home (or `/daily-card.html`) sees tonight's card, can fill only the rows they want, and can send them in one confirm. A partial send still counts as played today.
- [ ] The card shows only the next Race, the next Block X, the next More or Fewer, and one Block Clock lap. Remaining Block X / Clock plays sit under Play the rest. Filling every slot is optional and is no longer required to "finish" the evening.
- [ ] "N of 40 first picks left · resets 7 PM ET" is visible and matches the sponsor's real cap. A send that would go over is refused with the exact error copy.
- [ ] Streak and one weekly shield work as written. Missing a day never deletes points, stamps, or titles already earned. No fake timers.
- [ ] Thesis is +1 or +2 only, only when a lined-up producer actually scores, and official game boards are unchanged. There is no bonus for hitting the whole card.
- [ ] Friend rivalry is a title only. Today's extra is skippable. The week ribbon and producer album are free cosmetics.
- [ ] Every send goes through `send-picks.js`. No Change on the card. No new contract, no keys, no push or deploy. No betting words.
- [ ] It works at 375px and on desktop, with the Send bar above the phone tab bar. Local tests and the how-to-check checklist are in the Claude Code reply.

## 12. Monday note for Carl (opinion, improvements, swaps)
This section is product advice, not build work. It records the updated view after Nightfall and Vexa filled every open slot (the weekly Race, all four six-hour races, every open Block X block, all four More or Fewer games, Last Node Standing, and both Fantasy lineups).

**Updated opinion.** Fantasy Producers is still the best *decision* on the site, and Producer Race is still the best *show*. That part did not change. What changed is the evening as a whole: making every first pick meant hopping across pages, waiting on confirms, and clicking through a long, samey Block X list. That is a chore, not a habit. A casual player would leave before the card was full. The highest-quality, easy-to-enjoy work is no longer "add more separate games." It is one Daily Card that takes under two minutes, then lets maximizers play the rest.

**Top 5 concrete improvements to the games that already exist**
1. **The Daily Card on Home** (this spec). One screen, one send, next-open-round only.
2. **A real Mana meter on every game.** "28 of 40 first picks left · resets 7 PM ET." Today a guest often sees Mana remaining 0 even while the sponsor is paying, so nobody can plan the evening.
3. **Block X: fewer equals, less wall.** Show why producers differ (recent blocks, missed blocks, hot or cold) and collapse the repeated lists. The card should take only the next block; the rest is Play the rest.
4. **Producer Race: stop the layout jumps and lag, and show human names instead of long hex addresses.** Put the weekly pick and the four six-hour races on one stable card so they can also batch cleanly.
5. **Honest result moments.** When a pick resolves, say "Called it" or "So close — 2 blocks short," and show the next real comeback time. Fix Block Golf's "Didn't play" line so the scorecard matches picks that already went in. Daily Questions should post on time, and a slow double-tap should not hit "invalid account nonce."

**Swaps.** Keep all eight chosen games. They still fit: Captain's Call, Comeback Kid, and Salary Puzzle extend Fantasy; The Anchor and the weekly Producer Cup give a season to care about; Block Clock is the quick "I was right" moment the long evening was missing; Fairway finally makes Golf a game you play. If you ever swap one to make the 2-minute loop even tighter, **VHP Tide is the weakest fit** — it is a network-wide stat, not a producer you already care about, and it is the hardest one to explain in a single row. **Head-to-Head Heat** would take its place: two producers, one hour, a clear rivalry, and it is also the right face for the friend bar. Do not also build Opening Bell or The Evening Card as separate games; the Daily Card is those ideas. Pace Car is covered enough by Block Clock plus More or Fewer.

**Suggested build order with this spec.** Phase 1 of the Daily Card can start as soon as you like, on the live games, even before the eight are finished — that is what removes today's chore. Keep the eight-game order in `ALL_GAMES.md` for the new titles. After Captain's Call (or in parallel with it, on this separate branch), wire the Card. Plug each new game into the card as it lands. Producer Cup stays last among the eight.
