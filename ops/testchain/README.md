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
