// {{name}}: the game's own part of the recorder, a GameModule (.ai/standards/GAME_KIT.md §2). The shared game kit
// (kit/) runs it: two-node reads, stakes, the clock, pending → final, holds, boards, the vault file and alerts.
// Rules: no network except through `read`, no clock except ctx.now, no files, no randomness, no environment.
// `npm run game:check -- {{slug}}` runs the kit's conformance suite on this module.
// Not decided YET (ruler data, a block not yet irreversible): throw NotYet, never a plain Error (a plain Error stops the
// whole run). Optional hooks the kit offers (see kit/recorder/types.ts): inputsFor (inputs published before picks open),
// carryIn/nextState (carried state), weekExtras, partCols (parts games), scheduleFor (rolling games). game.json options:
// liveWeek / liveBoard (an open copy of this week), parts, seasonWeeks (+ the season's first-week stake rule, K1b),
// freshnessHours (recorder health target, default 3), shadow (publish only to kit-shadow while it is compared).
import { PENDING, VOID, NotYet, type GameModule, type Round } from "../../kit/recorder/types.ts";
import { dayOf } from "../../kit/recorder/clock.ts";

type MyPick = unknown;     // the pick's shape on chain
type MyResult = unknown;   // a decided round's result

export const game: GameModule<MyPick, MyResult> = {
  slug: "{{slug}}",
  picks: { source: "picks-contract", gameId: 0 },   // {{picks-contract | race-picks | vault-answers | none}}
  roundsFor(week, ctx): Round[] {
    // Every round counting for the week: { id, day: dayOf(locksAt), locksAt, resolvesAt }. Pure.
    void week; void ctx; void dayOf;
    throw new Error("roundsFor: not built yet");
  },
  async resultOf(round, read) {
    // Read the chain only through `read`; PENDING until decided, VOID if nothing scores.
    void round; void read; void PENDING; void VOID; void NotYet;
    throw new Error("resultOf: not built yet");
  },
  scoreRound(round, picks, result) {
    // Points for EVERY wallet that picked (0 included), with the scoring pick's time. Use math.js.
    void round; void picks; void result;
    throw new Error("scoreRound: not built yet");
  },
};
