# Sponsor v4: PR body (draft)

Status: draft for the v4 PR, due by Tue 15 Dec. Opened by Seed Sponsor after the owner's testnet check (Thu 3 Dec).
Reviewers: RL5 (contract), Vault (Mana safety), RL4 (site), RL1 (tool). Upload: Sat 19 Dec 11 AM ET by the owner; fallback Sat 26 Dec.

## What changes for players
- **A wallet with 25 Mana or more of its own pays for itself.** The site already does this (`selfPayMin` 25). v4 makes the contract enforce it.
- **Each wallet has an allowance that refills over 24 hours** (default 60 Mana) instead of a fixed daily reset. The current caps also stay: 4.5 a send, 40 a day, 280 a week.
- **Withdrawals are always sponsored first.** The pace and the reserve never block a transaction that only withdraws.

## What changes for the owner
- **Hourly pace** (default 10% of the sponsor's Mana an hour) replaces the fixed 5,000-a-day total while it is on.
- **Reserve** (default 2,000 Mana): the sponsor stops paying for picks below it and keeps the rest for withdrawals.
- **Pause list:** pause one wallet for up to 30 days, at most 100 at a time. Uses the sponsor's own key.
- **New tool commands** (`npm run sponsor -- …`): `config --v4-defaults`, `--self-pay`, `--wallet-mana`, `--pace`, `--reserve`, `pause` / `unpause`. `status` gets four v4 lines. Every command is a dry run unless `--send`.

## What does NOT change
- The live allow-list, the per-action limits, the 1 to 10 operations a send, the KOIN in the sponsor.
- v3 builds stay valid. The tool only treats a build as v4 when its hash is in `V4_BUILDS` (empty until the upload; the testnet trial hash is testnet-only).

## Files
- `contracts/sponsor/assembly/Sponsor.ts`, `proto/sponsor.proto`, ABI: config fields 16–19, `bucket`, `pause_record`, `set_pause` / `clear_pause` / `get_pause`, and `would_pay` field 7 `left_wallet`.
- Tests: four new `Sponsor.v4-*.spec.ts` files (33 tests; 236/236 in all). Every rule was checked by mutation: removing it makes a test fail.
- `bot/sponsor.ts` + `tests/audit/sponsor.v4-tool.test.ts` (13 tests).
- `contracts/sponsor/README.md` (Sponsor v4 section) and `docs/capacity/SPONSOR-V4-RUNBOOK-DRAFT.md`.

## Two small fixes on main carried in this PR
- `docs/blockx/SPONSOR-TESTNET.md` and the tool: the testnet settings path is `ops/testnet/config/sponsor.json`. The old path broke `--testnet` only.
- `contracts/sponsor/assembly/__tests__/picks_proto.ts` refreshed from the Picks build. Without it, `npm run check` fails "the tests' copy of the Picks decoder is current" after a fresh Picks build.

## Before the merge
- [ ] Owner's testnet check (runbook steps 1–8): sponsored at 0 Mana, self-paid after a top-up, `mana-report --testnet` clean.
- [ ] Build hash written into `V4_BUILDS` and `contracts/hashes.json` from a clean build; the same hash on two builds.
- [ ] RL5, Vault, RL4, RL1 GO / OK on the head.

## Rollback
Re-upload the v3 build (hash in `contracts/hashes.json`). v4's new storage spaces (4–7, 98) are ignored by v3, and v3's settings are untouched by v4.
