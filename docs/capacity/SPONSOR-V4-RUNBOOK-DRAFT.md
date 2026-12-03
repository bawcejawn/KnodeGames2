DRAFT (Seed Sponsor, Wed 2 Dec 2026, 5:00 AM ET; exact testnet lines 10:30 AM; final check by Wed 9 PM). Not for use yet: the exact lines are finished by Wed 2 Dec 9 PM ET. Nothing here touches mainnet before Sat 19 Dec.

# Sponsor v4: testnet check (Thu 3 Dec) and upload (Sat 19 Dec)

## What the Thursday check must prove
- **The question:** inside the sponsor's `authorize` (the moment the chain asks "will you pay?"), can the contract read a wallet's own Mana with `get_account_rc`? v4's self-pay rule rests on this. Everything else in v4 is tested offline (236 contract tests, 103 tool tests).
- **Pass:**
  - (a) a pick from a NEW testnet wallet (0 Mana of its own) is paid by the test sponsor;
  - (b) a pick from a testnet wallet holding at least 25 Mana is refused with `SPONSOR: this wallet has its own Mana, so it pays for itself`, and the page then sends it with the wallet's own Mana.
- **Fail:** (a) refused with any chain error. Then v4 drops the self-pay rule; the other rules read only the sponsor's own Mana (checked by (c)).
- **(c):** with `--pace 10` on, a pick is paid, so the sponsor can read its own Mana in `authorize`.

## UPDATE Thu 3 Dec: the testnet is stalled, so use the private TEST CHAIN instead (D-1102)
The Koinos Foundation testnet has made no block since 23 Nov (Library, 10:50 AM). Do NOT run the testnet lines below. The same question is answered on Architecture's private test chain (#363, runbook `claude/architecture/TESTCHAIN-RUNBOOK-2026-12-03.md`). That chain has its own throwaway keys, and its Mana comes from KOIN like mainnet.

**When:** after #363 is merged and the test chain is started (its runbook steps 0–3, about 20 minutes the first time).

**Owner lines (PowerShell; the TEST chain only; nothing touches mainnet):**
1. Get this branch and build the v4 trial:
   ```powershell
   cd C:\knodegames2
   git fetch origin seedsponsor/sponsor-v4
   git switch seedsponsor/sponsor-v4
   cd contracts\sponsor; npm ci --ignore-scripts; npm test; npm run check; cd ..\..
   ```
   Must show: `236 passed` (or more), then `All offline checks passed.`
2. Dry run (reads only):
   ```powershell
   npx tsx tools/sponsor-testchain.ts C:\kg-testchain
   ```
   Must show: `RPC http://127.0.0.1:8180  chain id … (test chain, not mainnet)`, `OK    build is the v4 trial (d079d3399ef9…)`, the three wallets' Mana (sponsor about 100, rich about 1000, poor about 10), then `Dry run only`.
3. Run it on the test chain:
   ```powershell
   npx tsx tools/sponsor-testchain.ts C:\kg-testchain --send
   ```
   Must show these lines, then `ALL PASS`:
   - `OK    sponsor v4 uploaded on the spare wallet`
   - `OK    settings: …`
   - `PASS  would_pay rich (1000 Mana): "this wallet has its own Mana, so it pays for itself"`
   - `PASS  would_pay poor (10 Mana): "the sponsor's Mana is at its reserve, so only withdrawals are paid now"`
   - `PASS  rich sends with the sponsor as payer: refused: … has its own Mana, so it pays for itself …`
   
   Paste everything from `TEST-CHAIN CHECK` down to Seed Sponsor. No key ever appears in it.
4. Back to main: `git switch main`.

**If the last line says CHECK, not PASS:** the send was refused, but the node's error text doesn't name the reason. Seed Sponsor reads the pasted error. Either rule holds:
- A refusal with no "insufficient"/"privilege" error means authorize ran and refused. The would_pay PASS lines show it's the own-Mana rule.
- An error saying the call isn't allowed means get_account_rc can't run inside authorize. Then v4 uploads with self-pay OFF (`self_pay_mana = 0`), per Vault.

## Blockers
1. ~~The testnet addresses~~ **RESOLVED (Wed 2 Dec 8:15 AM):** they are in the repo, `ops/testnet/config/sponsor.json` (game = the Vault v6 test copy `1MXay5…`, Picks `12xNet…`, VHP, KOIN, chain id, rpc). The tool looked in the old repo's `testnet/sponsor.json`, so every `--testnet` sponsor command failed. Fixed on the v4 branch (TESTNET_SPONSOR). `keys --testnet` still exists (it writes a new test sponsor wallet into `.env.testnet`, never printed).
2. **The testnet page:** `ops/testnet/blockx-testnet.html` + `testnet-wallet.js` already ask the sponsor named in `ops/testnet/config/blockx.json` (`"sponsor"`) to pay for picks, with a fallback to the wallet's own Mana. `upload --testnet --send` writes that address in. To do: the open-and-click steps (how the owner serves the page locally), by Wed 9 PM.
3. **The v4 trial build** is pinned for TESTNET only: `SPONSOR_V4_TRIAL` = `d079d3399ef9b923a72f518de9d9557ba5ab4e62b0bbf6705a250b70de0d7cee`. On the testnet it counts as v3 too (Picks row, per-action limits, vault switch), since v4 is built on the v3 guest fix. Mainnet never accepts it.
- **The v3 trial guide** (`docs/blockx/SPONSOR-TESTNET.md`) has the steps for test KOIN from the faucet bot, the sponsor wallet and the page. The v4 lines follow it.

## Owner lines, Thu 3 Dec (TESTNET only; test KOIN only; nothing touches mainnet)
Every sponsor line has `--testnet`. The tool refuses if the node isn't the Koinos Foundation testnet. Keys stay in `.env.testnet` and are never printed. Paste Seed Sponsor the output of steps 3, 5 and 7 (no keys ever appear in them).

**Step 1. The v4 branch** (PowerShell, one line at a time)
```
cd C:\knodegames2
git fetch origin
git switch seedsponsor/sponsor-v4
git pull
npm ci
```
Must show: `Switched to branch 'seedsponsor/sponsor-v4'` (or "Already on"), then `added … packages`.

**Step 2. Build and test the v4 contract**
```
cd C:\knodegames2\contracts\picks
npm ci --ignore-scripts
npm run build
cd C:\knodegames2\contracts\sponsor
npm ci --ignore-scripts
npm test
npm run check
certutil -hashfile build\release\contract.wasm SHA256
cd C:\knodegames2
```
Must show:
- `npm test`: `[Tests]: 236 / 236` and `[Result]: ✔ Pass!`;
- `npm run check`: `All offline checks passed.`;
- `certutil`: `d079d3399ef9b923a72f518de9d9557ba5ab4e62b0bbf6705a250b70de0d7cee` (spaces between pairs are fine).
If the hash differs, stop and paste it to Seed Sponsor.

**Step 3. A testnet sponsor wallet** (skip if `.env.testnet` already has `SPONSOR_WIF` from the v3 trial)
```
npm run sponsor -- keys --testnet
```
Must show: `Added SPONSOR_WIF (new) to .env.testnet. The testnet sponsor wallet is: 1…`. In Telegram, send `/faucet <that address>` to @KoinosTestnetFaucetBot (100 test KOIN a claim). The upload needs about 17 Mana, so one claim is enough.

**Step 4. Upload v4 to the testnet** (dry run first)
```
npm run sponsor -- status --testnet
npm run sponsor -- upload --testnet
```
Must show: the hash `d079d339…`, and `Mana  has …, the upload needs about …`, with "has" bigger than "needs". Then:
```
npm run sponsor -- upload --testnet --send
```
Must show: `✔` and a transaction id. It also writes the sponsor's address into `ops/testnet/config/blockx.json` (that's how the test page knows to ask it).

**Step 5. The owner's v4 settings, then switch on**
```
npm run sponsor -- config --testnet --v4-defaults
npm run sponsor -- config --testnet --v4-defaults --send
npm run sponsor -- enable --testnet --send
npm run sponsor -- status --testnet
```
The `status` must show: `Switched ON`, the Picks `pick` row, and four v4 lines:
- `Self-pay       a wallet with 25 Mana or more of its own pays itself`
- `Per wallet     60 Mana, refilled over 24 hours`
- `Hourly pace    at most 10% of the sponsor's own Mana an hour …`
- `Reserve        below 2000 Mana only withdrawals are paid`
Testnet note: the test sponsor holds far less than 2,000 Mana, so with the reserve on it would refuse every pick. For the check, set the reserve to 0 (the reserve has its own offline tests):
```
npm run sponsor -- config --testnet --reserve 0 --send
```

**Step 6. The test page** (leave this window running)
```
npm run testnet-site -- --record
```
Must show: `Block X testnet page:  http://127.0.0.1:8350/blockx-testnet.html…`

**Step 7. The two picks**
- **(a) No Mana → the sponsor pays.** Open `http://127.0.0.1:8350/blockx-testnet.html` in a **private window**. It's a brand-new test wallet with 0 test KOIN. Press **Play free** and make one pick. It must go through, with the wallet still at 0 test KOIN. If it fails with any chain error, stop: that is the result Seed Sponsor needs (paste the page's message).
- **(b) 25+ Mana → the wallet pays itself.** In that same private window, copy the test wallet's address from the page and send `/faucet <address>` to the faucet bot (100 test KOIN = 100 Mana). When the page shows the test KOIN, make one more pick. It must go through, and the wallet's test Mana goes down a little (it paid itself).
- In a **second** PowerShell window:
```
cd C:\knodegames2
npm run sponsor -- mana-report --testnet
npm run sponsor -- status --testnet
```
Must show: `mana-report` lists pick (a) as sponsored and does **not** list pick (b). `status` shows today's use above 0.

**Step 8. Back to main** (Ctrl+C in the first window to stop the test page)
```
cd C:\knodegames2
git switch main
```

## Upload day, Sat 19 Dec 11 AM ET (mainnet; summary, full lines before then)
- **Before:** reviews GO (RL5 contract, Vault Mana safety, RL4 site, RL1 tool); testnet trial (Thu 17 Dec) passed; v4 hash pinned in `V4_BUILDS` and `hashes.json` on main; KOIN top-up to 50,000.
- **Steps:**
  1. `git switch main`, `git pull`, `npm ci`, `npm run sponsor -- status`.
  2. `npm run sponsor -- upload` (dry run) → paste to Vault → only on Vault's OK, `upload --send`.
  3. `npm run sponsor -- config --v4-defaults` (dry run) → Vault OK → `--send`.
  4. `npm run sponsor -- status`.
- **Rollback:** `npm run sponsor -- config --self-pay 0 --wallet-mana 0 --pace 0 --reserve 0 --send` (v3 behaviour on v4 code), or `npm run sponsor -- disable --send` (stop at once). The v3 build `b84e1add…` stays pinned.
