# {{name}} ({{slug}}, vault game {{id}}): intake
Fill this first (Repo Lens 5's NEW-GAME-INTAKE-CHECKLIST v1.1), and tick each line in the PR that does it. Plain words.
Copy it to the project as `claude/{{slug}}/INTAKE.md` so the reviewers see it.

## 1. The idea (owner and Library)
- [ ] How to play, in two lines:
- [ ] What it pays (free, staked or both), in one line:
- [ ] What decides a round, and when, one sentence each:
- [ ] The decision numbers for these rules (from the Library only):

## 2. Chain side (Vault, Repo Lens 5)
- [ ] Vault game id {{id}}: a free slot confirmed with Vault (12 games until v6.2, then 24/32).
- [ ] The results file that moves money: `games-data:{{slug}}/vault/W<n>.json`; payout rule; vault values; Vault's OK on the words.
- [ ] Free-prize switch and void-week rule, written down.
- [ ] Picks game (if players pick on chain): id, round size, offset, lead, ahead, numbers, picks per day (50, D-1095), max changes, lock mode; a `bot/picks.ts` test pinning every field.
- [ ] No contract change needed (or: the change, through the contract checklist first).

## 3. Recorder (the kit)
- [ ] `game.json` valid (`npm run game:check -- {{slug}}`), `math.js` pure, `recorder.ts` a GameModule.
- [ ] Week edges tested: a pick in the first hours after Mon 00:00 UTC, and the last round of the week.
- [ ] "Not yet" is `NotYet`, never a plain Error.
- [ ] Write-once files recount the same after a rule change (or a pinned "as published" entry).
- [ ] The conformance sample covers week edges, Sunday, no players, a void round.
- [ ] Run time measured on real data (well inside the 30-minute job), with liveWeek on if used.
- [ ] Workflow only from `npm run kit:render`.

## 4. Page (Hub, UI Hub, Speed)
- [ ] `web/{{slug}}.html` + `.js` from the shared parts; sends only through `KWallet.send`; plain failure words.
- [ ] Plain words (never ×, payout, wager, odds, pot, bet); empty, loading and error states; 320/390 px, light and dark.
- [ ] CSP line, `web/games.json` entry, menus with `node tools/site-nav.mjs`; a "TEST" label until it pays.
- [ ] A failed chain read never looks like "no pick yet".

## 5. Freshness and alerts
- [ ] The board's target age; `freshnessHours` in game.json if not the default 3.
- [ ] One plain alert naming the game and week for a late, held, void or never-published run, tested with the real run rhythm.

## 6. Docs and owner steps
- [ ] `docs/games/{{Title}}.md`, a WEEK_CYCLE row, a runbook.
- [ ] Admin cards for its switches; the owner's steps in order with ET times, each with a dry run.

## 7. Shadow before it pays
- [ ] `"shadow": true` for the first weeks, `npm run kit:compare` clean; then the switch PR (SWITCH-PR-CHECKLIST).
