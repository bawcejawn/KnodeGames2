# More or Fewer Cards (game 20, free play)

Every player gets their own cards: up to 10 an hour, each one producer, a window of 100 to 28,800 blocks and a line in half blocks. Players pick More (1) or Fewer (2) on the Picks contract (game 20), one answer per card, no changes. 1 point per card called right; void cards score nothing. Points only, no prize (D-1096) until the owner decides otherwise after two clean weeks.

- **Rules (the one home):** `games/overunder/cards.js` (the card recipe, Security S-1..S-4) and `games/overunder/cards-resolve.js` (one hour's answers to scored cards); `math.js` here re-exports them. Plain words: `docs/games/MoreOrFewerCards.md`.
- **Recorder:** `recorder.ts` only gathers the inputs (kit card mode: `ctx.picks`, `ctx.vhp.producersAt`, `ctx.vhp.signedCount`).
- **Settings:** `game.json` (free only; `resultNeedsPicks`; status `building`, so the recorder stays off until `OVERUNDER_CARDS_ENABLED` is `true`).
- **Owner chat:** New Games.
