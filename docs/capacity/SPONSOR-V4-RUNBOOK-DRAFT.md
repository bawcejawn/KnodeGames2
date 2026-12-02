DRAFT (Seed Sponsor, Wed 2 Dec 2026, 5:00 AM ET; updated 8:15 AM). Not for use yet: the exact lines are finished by Wed 2 Dec 9 PM ET. Nothing here touches mainnet before Sat 19 Dec.

# Sponsor v4: testnet check (Thu 3 Dec) and upload (Sat 19 Dec)

## What the Thursday check must prove
- **The question:** inside the sponsor's `authorize` (the moment the chain asks "will you pay?"), can the contract read a wallet's own Mana with `get_account_rc`? v4's self-pay rule rests on this. Everything else in v4 is tested offline (236 contract tests, 103 tool tests).
- **Pass:**
  - (a) a pick from a NEW testnet wallet (0 Mana of its own) is paid by the test sponsor;
  - (b) a pick from a testnet wallet holding at least 25 Mana is refused with `SPONSOR: this wallet has its own Mana, so it pays for itself`, and the page then sends it with the wallet's own Mana.
- **Fail:** (a) refused with any chain error. Then v4 drops the self-pay rule; the other rules read only the sponsor's own Mana (checked by (c)).
- **(c):** with `--pace 10` on, a pick is paid, so the sponsor can read its own Mana in `authorize`.

## Blockers
1. ~~The testnet addresses~~ **RESOLVED (Wed 2 Dec 8:15 AM):** they are in the repo, `ops/testnet/config/sponsor.json` (game = the Vault v6 test copy `1MXay5…`, Picks `12xNet…`, VHP, KOIN, chain id, rpc). The tool looked in the old repo's `testnet/sponsor.json`, so every `--testnet` sponsor command failed. Fixed on the v4 branch (TESTNET_SPONSOR). `keys --testnet` still exists (it writes a new test sponsor wallet into `.env.testnet`, never printed).
2. **The testnet page:** `ops/testnet/blockx-testnet.html` + `testnet-wallet.js` already ask the sponsor named in `ops/testnet/config/blockx.json` (`"sponsor"`) to pay for picks, with a fallback to the wallet's own Mana. `upload --testnet --send` writes that address in. To do: the open-and-click steps (how the owner serves the page locally), by Wed 9 PM.
3. **The v4 trial build** is pinned for TESTNET only: `SPONSOR_V4_TRIAL` = `d079d3399ef9b923a72f518de9d9557ba5ab4e62b0bbf6705a250b70de0d7cee`. On the testnet it counts as v3 too (Picks row, per-action limits, vault switch), since v4 is built on the v3 guest fix. Mainnet never accepts it.
- **The v3 trial guide** (`docs/blockx/SPONSOR-TESTNET.md`) has the steps for test KOIN from the faucet bot, the sponsor wallet and the page. The v4 lines follow it.

## Owner lines, Thu 3 Dec (shape; exact text by Wed 9 PM)
PowerShell, one at a time. TESTNET only: every sponsor line carries `--testnet` and uses `.env.testnet` (test keys, no real funds).
```
cd C:\knodegames2
git fetch origin
git switch seedsponsor/sponsor-v4
git pull
npm ci
cd contracts\sponsor
npm ci --ignore-scripts
npm test
certutil -hashfile build\release\contract.wasm SHA256
cd ..\..
npm run sponsor -- keys --testnet
npm run sponsor -- status --testnet
npm run sponsor -- upload --testnet
npm run sponsor -- upload --testnet --send
npm run sponsor -- config --testnet --v4-defaults
npm run sponsor -- config --testnet --v4-defaults --send
npm run sponsor -- status --testnet
git switch main
```
**What each must show** (to be filled in exactly):
- `npm test`: `[Tests]: 236 / 236` and `✔ Pass!`.
- `certutil`: the hash `d079d339…0d7cee`.
- `keys --testnet`: a new testnet sponsor address (never the key), plus the faucet step.
- `upload --testnet` (dry run): the v4 hash, and "Mana has … needs …" with "has" above "needs".
- `config` (dry run): four v4 lines, `Self-pay` 25, `Per wallet` 60, `Hourly pace` 10%, `Reserve` 2,000.
- The last `status`: those four lines and `Switched ON`.
Then on the testnet page: (a) and (b) above, in a private window. Paste the results to Seed Sponsor.

## Upload day, Sat 19 Dec 11 AM ET (mainnet; summary, full lines before then)
- **Before:** reviews GO (RL5 contract, Vault Mana safety, RL4 site, RL1 tool); testnet trial (Thu 17 Dec) passed; v4 hash pinned in `V4_BUILDS` and `hashes.json` on main; KOIN top-up to 50,000.
- **Steps:**
  1. `git switch main`, `git pull`, `npm ci`, `npm run sponsor -- status`.
  2. `npm run sponsor -- upload` (dry run) → paste to Vault → only on Vault's OK, `upload --send`.
  3. `npm run sponsor -- config --v4-defaults` (dry run) → Vault OK → `--send`.
  4. `npm run sponsor -- status`.
- **Rollback:** `npm run sponsor -- config --self-pay 0 --wallet-mana 0 --pace 0 --reserve 0 --send` (v3 behaviour on v4 code), or `npm run sponsor -- disable --send` (stop at once). The v3 build `b84e1add…` stays pinned.
