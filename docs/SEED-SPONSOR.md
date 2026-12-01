# Seed Sponsor: the owner's runbook

The Seed Sponsor page (`web/seed-sponsor.html`) lets anyone add VHP to the platform's Seed in one of two ways:
- **Donation:** it becomes seed, owned by the platform. The donor can never take it back. The seed owner can move it like any seed VHP, after the vault's 48-hour seed timelock (owner, M-820).
- **Support:** it stays the sponsor's. Only that wallet can withdraw it, any amount up to what it put in, at any time. That includes while the vault is paused and in the withdrawals-only build.

Nobody plays with these tokens. Their block rewards pay the weekly free prizes first (after the 5% fee); the rest goes to the players who stake. The sponsor gets none of them.

- **Plan and money rules:** `claude/vault/SEED-SPONSOR-PLAN-2026-11-25.md`.
- **Every word a sponsor sees:** `claude/seedsponsor/COUNSEL-TEXT-2026-11-29.md`.
- **The vault calls are part of vault v6.2:**
  - `seed_donate`, `support_deposit`, `support_withdraw`;
  - `set_sponsor_profile` (the sponsor's own nickname and tick);
  - owner only: `set_sponsor_hidden`, `set_min_sponsor`;
  - read: `get_sponsor`, `list_sponsors`.

**Rules for every step below:**
- Chats never send chain transactions. The owner sends, always after a dry run.
- Never paste keys, recovery words or `.env` values anywhere.
- No vault upload in the payout close (Mon 7 AM to Wed 7 PM ET), one upload a day, and nothing Sun 6:30 to 7:30 PM ET.

## 1. Where things stand
| Piece | What it does | State |
|---|---|---|
| The read-only page | Shows the Seed and the rules; Donate and Support say "coming soon" | live once #162 merges |
| The screens (PR B) | Donate, Support, Withdraw, your record; `window.KG.seedSponsor.live` ships `false` | into `main` after #162 (D-954) |
| The vault part (#172) | The Seed Sponsor calls | in `vault/v6.2`; upload Sat 12 Dec ET at the earliest |

## 2. Turning the buttons on (in this order)
1. **Vault v6.2 is uploaded** (Vault's checklist, `docs/V6.2.md`): rehearsal, public testnet, 48-hour notice, a dry run, the owner present.
2. **Check the vault answers** the Seed Sponsor calls. Open the Seed Sponsor page: the Seed total still shows, and "your record" appears for a wallet that has support. Or ask Vault for a read-only check.
3. **Counsel has read the page text** (`claude/seedsponsor/COUNSEL-TEXT-2026-11-29.md`). This is a hard gate (M-821).
4. **The switch:** Seed Sponsor prepares a one-line PR on the owner's word: `live: false` becomes `live: true` in `web/js/lib/config.js`. It needs a Repo Lens GO and green `ci`. The owner merges it, then publishes the website.
5. **First real use:** the owner (or a test wallet) supports 1,000 VHP, withdraws part of it, then the rest. Check the list shows the nickname and then drops it.

**Turning the buttons off again:** the same one line back to `false`, in a PR. Only Donate and Support go off. **Withdraw always stays**, whenever the vault answers (Vault review B-1, rule 1: withdraw any time).

## 3. Owner settings (after v6.2 is live)
Each is one vault call, dry run first, then sent by the owner. Vault adds the owner commands for these two calls to the vault tool before go-live; until then, ask Vault for the exact command.
- **The minimum** (`set_min_sponsor`, whole VHP, never 0):
  - 0 means the default, 1,000 VHP. A change applies to new deposits only; withdrawals never have a minimum.
  - Also change `minVhp` in `web/js/lib/config.js` in a PR, so the page's text matches before the chain is read. The page uses the vault's value once it reads it.
- **Hide a nickname** (`set_sponsor_hidden`, sponsor's address, true or false):
  - The page shows "Anonymous Donor" or "Anonymous Sponsor" instead.
  - The nickname is still on the chain: the record, `get_sponsor`, `list_sponsors` and the event.
  - The sponsor's own changes never un-hide it.

## 4. It failed: do this
| What you see | What it means | Do this |
|---|---|---|
| "Couldn't read the seed right now." | Both public nodes failed to answer | Refresh. If it lasts over an hour, tell Architecture (node health) |
| Buttons still "coming soon" after v6.2 | `live` is still `false`, or the vault doesn't answer `list_sponsors` | Check section 2, steps 2 and 4 |
| A sponsor says they can't withdraw | Usually their wallet has no Mana: Seed Sponsor sends always use the sponsor's own Mana (the Mana sponsor never pays) | Kondor's free Mana or a little KOIN fixes it. Withdraw works while paused and in the withdrawals-only build. If the vault refuses, send Vault the wallet's message (never a key) |
| "That is more than your support" | They asked for more than their record | Use "All of it" |
| VHP or KOIN was sent straight to the vault address | It isn't a gift or support: it's counted as that week's block rewards (5% fee, the rest paid to players) and can't be given back | Nothing to undo. The page warns against it in its own box |
| A rude nickname | | Section 3, hide it |
| Anything about the money | | Stop. Ask Vault before any chain step |

## 5. What the owner never needs to do
- Nothing weekly: Seed Sponsor has no weeks, no results file and no void week.
- No Mana sponsor setting: Seed Sponsor calls are never sponsored.
