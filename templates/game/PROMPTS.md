# {{name}}: the five build prompts (KIT-MIGRATION-PLAN §9, D-1071)
The Library pastes one prompt a day into the game's chat. Each is one day's work, reviewed the same day.
`npm run game:new -- {{slug}} --id {{id}} --name "{{name}}"` printed these with the game's names filled in.

## Prompt 1: rules and chain (no PR yet)
Fill `games/{{slug}}/INTAKE.md` sections 1 and 2 (rules in plain words, the Picks shape, the vault slot) and copy it to the project as `claude/{{slug}}/INTAKE.md`. Fill every `{{…}}` in `games/{{slug}}/game.json`. Ask the Library for the decision numbers, Vault for the slot, and Repo Lens 5 for the Picks shape. Open no PR yet.

## Prompt 2: math (PR 1)
Write `games/{{slug}}/math.js` (pure rules, no clock, no network) and `games/{{slug}}/tests/math.test.mjs`. Cover the week edges (Mon 00:00 UTC, the last round), Sunday, an empty roster and a void round. Open PR 1 and ask Repo Lens 5.

## Prompt 3: recorder (PR 2)
Write `games/{{slug}}/recorder.ts` (the GameModule: `roundsFor`, `inputsFor` if needed, `resultOf`, `scoreRound`) and `games/{{slug}}/tests/recorder.test.ts` on the kit's `Replay` with the fake nodes (`kit/testing/`). "Not yet" is `NotYet`. Measure the run time on real data. Run `npm run kit:render` and `npm run game:check -- {{slug}}` until green. Open PR 2 and ask Repo Lens 5 and Vault.

## Prompt 4: page (PR 3)
Build `web/{{slug}}.html` and `web/{{slug}}.js` from the shared parts (`KWallet.send`, the progress line, the plain-words list, the polish kit's card flow if it is a card game). Add the `web/games.json` entry and the CSP line, and run `node tools/site-nav.mjs`. Check it at 320 and 390 px, light and dark. Open PR 3 and ask Hub or UI Hub, RL3 and RL4.

## Prompt 5: docs, owner steps and the shadow (PR 4)
Write `docs/games/{{Title}}.md`, a WEEK_CYCLE row, the runbook, the admin cards and the owner's dated steps (announce, apply, switch on), each with a dry run. Open PR 4. Then set `"shadow": true` for the first weeks (KIT-MIGRATION-PLAN §3). After two clean weeks (`npm run kit:compare`), open the switch PR per SWITCH-PR-CHECKLIST.md.
