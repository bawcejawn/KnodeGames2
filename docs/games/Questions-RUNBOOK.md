# Daily Questions: runbook ("it failed: do this")

Plain steps for the owner. Times are ET. Nothing here sends a chain transaction. Chain steps are always Vault's, with a dry run first. Never paste keys or `.env` values anywhere. Rules and money: [Questions.md](Questions.md).

## The weekly clock
- **Mon to Sat, 7 AM and 7 PM:** a round of 4 questions opens; it closes 12 hours later.
- **Sun 7 PM:** the week ends.
- **By Wed 7 PM:** `games-data` → `questions/vault/W<n>.json` must exist. From Thu 00:00 UTC (Wed 7 PM ET) plus 24 hours after it's posted, the week is final and players can collect on the Stake page.

## 1. A round didn't appear (no questions 15 minutes after 7 AM or 7 PM)
1. Open the site's Daily Questions page and reload once. If the questions are there, it was only the page or the cache; nothing to do.
2. GitHub → Actions → **"Knode Games bot"**: is there a run that started at :48 for this round? It should be green.
   - **No run:** the Worker didn't start it. Tell Architecture (`kg-dispatch-2`).
   - **A red run:** open it and copy the first red line to the Questions chat.
3. Don't run anything on chain yourself. A missed round is shown on the page as missed ("the bot was down"), and nobody loses points for it.

## 2. "Run failed: Knode Games bot" says a question is still unresolved after 6 hours
1. Copy the email's line (it names the question and its number) to the Questions chat and to Vault.
2. Only if Vault says so: pause deposits and void the question. Vault writes the exact PowerShell lines; you run them with a dry run first and paste the output back.

## 3. "Daily Questions … held, not published" (recorder alert)
1. The email names the week. GitHub → Actions → **"KnodeGames recorders"** (`games.yml`): is the next hourly run (at :47) green? A one-off read error often clears by itself on the next run.
2. If it stays red for 3 runs in a row, send the first red line to the Questions chat.
3. Never edit files on the `games-data` branch by hand.

## 4. The vault file is missing on Wednesday
- At **Wed 7 PM** with no `questions/vault/W<n>.json`: nothing is lost. Week n pays no one. Its rewards carry into Daily Questions' week n+1, the free prize goes back into next week's rewards, and stakes stay in and count for week n+1. Nobody needs to do anything (Vault's rule).
- Before Wed 7 PM: tell the Questions chat; the recorder may still post it.

## 5. Players say "could not be checked against the chain" or answers fail
1. Ask for the exact words on screen and the phone or browser.
2. "Could not be checked…": a read node didn't answer. Reloading usually fixes it (the page falls back to a second node). If many players see it, tell Architecture (read nodes).
3. "Your last action is still being added…": they tapped faster than the chain saved the last answer. Waiting a few seconds and tapping again works. If it keeps happening, tell Hub (`KWallet.send`).

## 6. A result looks wrong
1. Don't change anything. Send the question number and what the player expected to the Questions chat and to Vault.
2. Corrections are possible for 24 hours after a week's results are posted (two close delays). Only Vault prepares that step.
