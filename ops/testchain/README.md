# Private test chain (D-1102)

A brand-new Koinos chain on the owner's PC: its own genesis and throwaway key, a block every 5 seconds from block 1,
no peers, no sync. KOIN (with Mana) is set up like mainnet, and three test wallets are funded (rich 1000, spare 100,
poor 10 KOIN). Made for checks the frozen public testnet can't do (Seed Sponsor v4: `get_account_rc` inside `authorize`).

```powershell
cd C:\knodegames2
powershell -ExecutionPolicy Bypass -File ops\testchain\testchain.ps1 start
powershell -ExecutionPolicy Bypass -File ops\testchain\testchain.ps1 status
powershell -ExecutionPolicy Bypass -File ops\testchain\testchain.ps1 stop
powershell -ExecutionPolicy Bypass -File ops\testchain\testchain.ps1 reset
```

- Folder `C:\kg-testchain`, Docker project `kg-testchain`, RPC `http://127.0.0.1:8180`. Only 127.0.0.1; no P2P service.
- It refuses the live nodes' folders (`C:\kpred-node`, `C:\kpred-desk-node`, `C:\koinos-personal`, `C:\kpred-testnet`),
  their Docker projects, and busy ports. It never reads a `.env`. Every key is throwaway and stays in `C:\kg-testchain\keys`.
- Same Koinos versions as the live nodes (the commit pinned in `ops/node/setup-node.ps1`), so Docker reuses the images.
- The KOIN contract file comes from the npm package `@roamin/local-koinos@0.4.16` (MIT) and is checked by SHA-256 in
  `tools/testchain.ts`. It is a testing build: on this chain only, KOIN's own key can mint.
- Chats never run it. The owner does.

## Stress harness (task #54; PR1 = the base)
After the test chain is bootstrapped:
```powershell
cd C:\knodegames2
cd contracts\picks; npm ci; cd ..\..                       # once: the contracts' pinned toolchain
node contracts\testtoken\scripts\build.cjs                 # test-only token (tVHP); prints its sha256
node node_modules\tsx\dist\cli.mjs tools/testchain-scenarios.ts deploy
node node_modules\tsx\dist\cli.mjs tools/testchain-scenarios.ts run all
```
- `deploy`: the name service (our contracts find KOIN/VHP by name) and tVHP, our test-only KCS-4 token with
  approve/allowance (the test chain's KOIN build has none), registered as "vhp"; funds rich/spare/poor with tVHP. Safe to re-run.
- `run`: one `SCENARIO <name>: PASS|FAIL|CHECK — why` line each. Paste the block to the owning chat.
- `upload <contract>`: uploads `contracts/<name>/build/release/contract.wasm` (sha-checked against contracts/hashes.json) from a new test key.
- `contracts/testtoken` is test-only: never on mainnet, not in contracts/hashes.json.

### Picks on the test chain (task #54 PR2)
Picks hard-codes its owner and a 48 h wait, so the test chain runs its audited TEST build (owner = the test chain's
genesis wallet, 2-minute wait, 24 h expiry; exactly 3 lines changed, checked by the build script):
```powershell
cd C:\knodegames2
cd contracts\picks; npm ci --ignore-scripts; npm test; cd ..\..
$owner = node node_modules\tsx\dist\cli.mjs tools/testchain-scenarios.ts owner-address
node contracts\picks\scripts\build-testnet-v2.cjs --owner $owner --timelock-min 2
node node_modules\tsx\dist\cli.mjs tools/testchain-scenarios.ts upload picks
```
`upload picks` accepts only that test build (manifest matches, made from today's audited Picks, owner is a test wallet,
wait ≤ 10 min). Race needs no test build (no wait; owner set at first setup). Vault and Desk waits are init settings.
