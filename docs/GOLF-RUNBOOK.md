# Block Golf runbook: it failed, do this

For the owner. Block Golf moves no money and holds no key, so nothing here is urgent for funds. A late Golf week only means scorecards show later. The rules are in `docs/games/BlockGolf.md`; the design is in `docs/GOLF.md`.

Every PowerShell block starts in the owner's folder and checks the branch, because several chats share it. Every step only reads. Never paste keys or `.env` values anywhere, and never change or delete the GitHub variable `GOLF_STAKED_FROM_WEEK` (it must stay `5`).

## 1. Look first: what does Golf say about itself?
```powershell
cd C:\knodegames2
git branch --show-current
git pull
npm run golf -- status
```
**It must show:**
- the course (Daily Questions, Producer Race, Who Signs Block X, Producer Bracket, Clubhouse);
- the last two weeks, each "in play", "results being checked", "waiting for its second matching run" or "FINAL";
- for each hole, why it is waiting.

**If it says "Couldn't read Block Golf's published files":** GitHub or your connection is down. Try again in 10 minutes.

## 2. The page or the Results tab looks old
1. Open GitHub → Actions → "Block Golf recorder". The newest run must be **green and less than about 70 minutes old**. Runs start at about :07 or :37 past the hour (the Worker starts them).
2. **No run for more than 2 hours:**
   - Check GitHub → Settings → Secrets and variables → Actions → **Variables**: `GOLF_ENABLED` must be `true`.
   - Check Cloudflare → Workers → `kg-dispatch` → Logs. Its line for `golf.yml` must say "started one" or "already ran in the last 50 minutes".
   - Tell the Golf chat (or the Library) which of the two is wrong.
3. **The run is green but the page is old:** the site may not be published yet. The website is published only when someone runs "Publish the website" (`pages.yml`). Tell the Library. Don't run it yourself unless the Library says so.

## 3. A run is red
1. Open the red run, then the red step. Copy the **last 30 lines of the log**. Logs hold no keys: the record job has no secrets.
2. Send them to the Golf chat.
3. Nothing else is needed: the next hourly run tries again, and nothing was published from the red run.

The common causes, and what Golf does:

| The log says | What it means | Who acts |
|---|---|---|
| "the last run's files are there but its index.json can't be read" | Golf refused to start over. This is on purpose. | Golf chat |
| "couldn't use the <game> results this run" | That game's published file was unreadable this hour. The hole waits; nothing is scored on part of a field. | That game's chat; Golf retries every hour |
| a push to games-data failed after retries | Another recorder pushed at the same moment | Nobody: the next run publishes |
| the publish check refused a file | Golf wrote something the check doesn't allow; nothing was published | Golf chat |

## 4. A week isn't going final
- **The normal wait:** a week goes final from Monday 00:00 UTC (Sunday 7 PM ET), once every hole's game is final and two runs an hour apart agree. Daily Questions often finishes on Monday morning.
- **The 60 h rule:** a hole still not final **60 hours after the week ends** (Wednesday 7 AM ET) is skipped for everyone, by itself. You don't need to do anything.
- **A void game** (for example Bracket week 6) is skipped by itself too.

## 5. Hold a week from going final
You don't need this normally, because Golf pays nothing.
- **To hold:** GitHub → Settings → Secrets and variables → Actions → Variables → `GOLF_HOLD_WEEKS` = the week number (for example `7`, or `7,8`).
- **To release:** delete the variable, or remove the week from it.

## 6. Turn Golf off
GitHub → Settings → Secrets and variables → Actions → Variables → `GOLF_ENABLED` = `false`. The page keeps showing the last published files. Set it back to `true` to restart; it carries on from its own files.

## 7. Restart game 6 in the vault (only after the kit switch, D-1036)
This is a chain step, so it is the owner's own, with Vault. It is not needed for Golf to run: Golf is free to play and writes no vault file.
1. **After Golf's kit switch (Wed 30 Dec), the owner withdraws his 10 VHP from game 6.** Then `npm run bot -- games` must show game 6 with **0 VHP staked** (anyone's stake, not only the owner's) and **not active**. If it still shows active, the owner first runs `npm run bot -- game-stop 6` as a dry run, Vault checks it, then sends it; the game earns through that week.
2. **The owner runs `npm run bot -- game-add 6 "Block Golf" --free` as a dry run.** It must show `propose_game` with `"staked":false,"free_prize":true` and the 48-hour notice. Vault checks it, then the owner sends it. Never `--staked`.
3. **48 hours later, and within 7 days, the owner runs `npm run bot -- game-apply 6` as a dry run.** It must say which week game 6 earns from. Vault checks it, then the owner sends it. Not Mon 7 AM to Wed 7 PM ET (payout close), never Sun 6:30 to 7:30 PM ET.
4. The free prize itself stays off until the owner switches it on (`npm run prizes -- on 6`, with Vault).

Why: the vault refuses an announce on a running game ("deactivate it first"), refuses `--free` only while **any** stake is in game 6, and the restart only happens with `game-apply` after the 48-hour notice (it expires after 7 days).

## 8. Who to tell
| Problem | Chat |
|---|---|
| Golf's own run, files or page | Golf |
| One game's hole is unreadable | that game's chat (and Golf) |
| The Worker, the queues, the kit | Architecture |
| The website not published | the Library |
