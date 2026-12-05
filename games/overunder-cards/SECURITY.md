# More or Fewer Cards: security checklist

| Check | Answer |
|---|---|
| Holds tokens? | No. Free play, points only (D-1096); games never hold tokens. |
| Keys used by the recorder | None (read-only). |
| Chain data read, and from which two nodes | The Picks contract (game 20, one Picks round per card number and hour) and the block clock (heights and the seed block's id), on the kit's two nodes; the Ruler's `vhp-data` branch (pinned producers files `p/h/<n>.json` and the signer index), read-only. The kit holds the run when the nodes disagree. |
| Files it writes | `games-data` branch, `overunder-cards/`: week files, `board.json`, `alltime.json`, HOLD files. Nothing on `main`. |
| Workflow permissions | The kit's generated `record-overunder-cards` job: `contents: read`; the shared publish job pushes only the data branch. Off unless `OVERUNDER_CARDS_ENABLED` is `true`. |
| What a wrong run can do at worst | Publish wrong points on a free board. No prize is paid from this game. |
| What stops it | Security S-1 (window starts at the round's own time; answers at or after the lock are void), S-2 (seed = sha256(wallet, hour, card, first irreversible block of the hour): nobody knows a card before its hour), S-3b (short windows only for busy producers), S-4 (cards in order, first answer counts, More/Fewer only; a void card doesn't unlock the next). A missing producers file, seed or signer count leaves the card void or pending, never guessed. Two-node agreement; the publish check. |
| Sponsor rows and their measured Mana | The shared Picks `pick` row (1.3). |
| Handicap source (only the VHP ruler) | The Ruler's pinned producers file (share, 14-day form capped at 104%); the line is the half-block median of blocks x share x form. |
| Accepted risks | D-1096: our own nodes are on cards under the same rules (flagged openly; S-3c flag file is a follow-up). Picks are public on chain before the lock. |
