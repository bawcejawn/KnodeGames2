// More or Fewer CARDS (game 20, free play, points only; D-1094, D-1096): the kit's part of the per-player cards.
// Every player gets their own cards: card k (1..10) of hour h is built from sha256(wallet|h|k|id of the first irreversible
// block of hour h) and the Ruler's pinned producers file p/h/<n>.json, n = floor(seedHeight / 1,200) - 2. Card k of hour h
// is Picks round (h + 2) x 10 + k (all 10 lock inside hour h + 2, so inside one vault week): one kit round per Picks round, 10 an hour, each starting at T(round) = round x 6 min.
// Picks 1 = More, 2 = Fewer; no changes. 1 point per card called right; void cards score nothing.
// Every rule is in ../overunder/cards.js and cards-resolve.js (pure, tested there). This file only gathers the inputs:
// - ctx.picksOf(roundId): the same wallet's answers to cards 1..10 of the hour (S-4: in order, first answer counts);
// - ctx.blockAt(ms) + ctx.blockIdAt(height): the seed block of hour h (S-2) and the window's first block (S-1);
// - ctx.vhp.producersAt(n) (#369): the pinned producers file; null = void "no data", never guessed;
// - ctx.vhp.signedCount(producer, from, to) (#322): blocks signed in the window; NotYet = still pending.
// ASKED (New Games → Architecture, REPLY-NEWGAMES-369): ctx.picksOf and ctx.blockIdAt. Until the kit has them, every
// round stays PENDING (never a guess) and the run says why.
import { PENDING, VOID, NotYet, type GameModule, type Round, type Score, type Pick } from "../../kit/recorder/types.ts";
import type { RawPick } from "../../kit/recorder/sources/picks-contract.ts";
import { rulerLib } from "../../kit/recorder/sources/vhp-ruler.ts";
import { dayOf } from "../../kit/recorder/clock.ts";
import * as C from "./math.js";
import { WEEK0, WEEK_MS } from "../overunder/math.js";

const DAY = 86_400_000;
/** A card's window is at most 28,800 blocks (about a day at 3 s); a round is due a day and an hour after it starts. */
export const RESOLVE_AFTER_MS = DAY + C.HOUR_MS;
const idOf = (r: number) => `c${r}`;

/** The week's rounds: every card round whose lock (T(r) - 5 min, T(r) = r x 6 min) falls in the week (KC-30: a round's
 *  day is dayOf(locksAt), inside its week). */
export function cardRounds(span: { start: number; end: number }): Round[] {
  const out: Round[] = [];
  for (let r = Math.ceil((span.start + C.LEAD_MS) / C.ROUND_MS); C.lockTime(r) < span.end; r++) {
    if (!C.cardOfRound(r) || C.lockTime(r) < span.start) continue;
    const t = C.roundTime(r);
    out.push({ id: idOf(r), day: dayOf(C.lockTime(r)), locksAt: C.lockTime(r), resolvesAt: t + RESOLVE_AFTER_MS, pickRound: r });
  }
  return out;
}

type Row = { status: "scored" | "void" | "pending"; why: string; points?: number; producer?: string; blocks?: number; line?: number; signed?: number };
export type CardsResult = { h: number; k: number; rows: Record<string, Row> };

const answerOf = (p: Pick<RawPick>, round: number) => {
  const o: any = p.pick ?? {};
  return { wallet: p.wallet, round, number: Number(o.number), height: Number(o.height), time: Number(o.time ?? p.at) };
};

/** Turn one round into rows by wallet. Throws NotYet while any input isn't there yet (the round stays pending). */
export async function resultOfCards(round: Round, ctx: any, sha256: (s: string) => Uint8Array): Promise<CardsResult | typeof PENDING | typeof VOID> {
  const r = Number(round.pickRound), c = C.cardOfRound(r);
  if (!c) return VOID;
  if (!Array.isArray(ctx?.picks)) throw new NotYet("More or Fewer cards: the kit didn't hand over this round's picks (card mode)");
  const mine: Pick<RawPick>[] = ctx.picks;
  if (!mine.length) return VOID;                                                       // nobody answered this card number
  if (typeof ctx?.picksOf !== "function" || typeof ctx?.blockIdAt !== "function") throw new NotYet("More or Fewer cards: the kit doesn't give picksOf / blockIdAt yet");
  if (!ctx.vhp || typeof ctx.blockAt !== "function") throw new NotYet("More or Fewer cards: no ruler data or block clock yet");
  // S-4: the wallet's answers to every card of hour h (in order, first answer counts). Only wallets in this round matter.
  const wallets = new Set(mine.map((p) => p.wallet));
  const answers: any[] = [];
  for (let k = 1; k <= C.CARDS_PER_HOUR; k++) {
    const rk = C.roundOf(c.h, k);
    const list: Pick<RawPick>[] = k === c.k ? mine : (ctx.picksOf(idOf(rk)) ?? []);
    for (const p of list) if (wallets.has(p.wallet)) answers.push(answerOf(p, rk));
  }
  // S-2: the seed block (first irreversible block at or after the hour's start); its height picks the producers file.
  const seedHeight: number = await ctx.blockAt(c.h * C.HOUR_MS);
  const seedId: string = await ctx.blockIdAt(seedHeight);
  const n = C.fileHourOf(seedHeight);
  const file = ctx.vhp.producersAt(n);                                                  // NotYet until past due; null = no data
  const files = new Map<number, any>(file ? [[n, file]] : []);
  // S-1: every card of this round starts at the first block at or after T(round), whatever the answer time.
  const startsAt = C.roundTime(r);
  const b0: number = await ctx.blockAt(startsAt);
  const signedIn = (a: string, from: number, to: number) => {
    try { return ctx.vhp.signedCount(a, from, to); } catch (e) { if (e instanceof NotYet) return null; throw e; }
  };
  const rows = C.resolveCards({
    answers, seeds: new Map([[c.h, { id: seedId, height: seedHeight }]]), files,
    firstBlockAtOrAfter: (ms: number) => (ms === startsAt ? b0 : null), signedIn, sha256,
  }).filter((x: any) => x.round === r);
  const out: Record<string, Row> = {};
  for (const x of rows as any[]) {
    if (x.status === "pending") return PENDING;
    out[x.wallet] = x.status === "scored"
      ? { status: "scored", why: "scored", points: x.points, producer: x.card.producer, blocks: x.card.blocks, line: x.card.line, signed: x.signed }
      : { status: "void", why: x.why, ...(x.card ? { producer: x.card.producer } : {}) };
  }
  return { h: c.h, k: c.k, rows: out };
}

/** NK-19: a score time lies inside the vault week; an answer for the week's first rounds can be made before it starts. */
export function scoreCards(round: Round, picks: Pick<RawPick>[], result: CardsResult): Score {
  const t = C.roundTime(Number(round.pickRound)), weekStart = WEEK0 + Math.floor((t - WEEK0) / WEEK_MS) * WEEK_MS;
  const out: Score = new Map();
  for (const p of picks) {
    const row = result.rows[p.wallet];
    const points = row && row.status === "scored" ? (row.points as number) : 0;
    out.set(p.wallet, { points, at: points > 0 ? Math.max(p.at, weekStart) : 0 });
  }
  return out;
}

/** The seed hash as bytes: the Ruler's own KRuler.sha256 (the page and every reader use the same one). */
const sha256 = (s: string): Uint8Array => rulerLib().sha256(s);

export const game: GameModule<RawPick, CardsResult, unknown> = {
  slug: "overunder-cards",
  picks: { source: "picks-contract", gameId: C.CARD_GAME },
  roundsFor(week) { return cardRounds(week); },
  // A NotYet (an input not there yet) goes to the kit, which keeps the round PENDING and says why in the run log.
  async resultOf(round, _read, _inputs, ctx) { return resultOfCards(round, ctx, sha256); },
  scoreRound(round: Round, picks: Pick<RawPick>[], result: CardsResult): Score { return scoreCards(round, picks, result); },
};
