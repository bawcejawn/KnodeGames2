/** Who Signs Block X: Within 5 / Within 10 scoring core (Picks games 18 and 19). Pure: no network, no files.
 *  Inputs as proposed to the Ruler (claude/blockx/TO-RULER-WITHIN-N-INPUTS-2026-11-30.md, items 1–5), pending its yes:
 *  1. field = the card's `entry: true` producers; s = floor(k·1e6 / Σk); top = floor(kTop·1e6 / Σk), kTop as coreOf finds it.
 *  2. cap = 120 in a ruler ON week, else the old rule's cap.
 *  3. a producer not on the card or without entry scores 0.
 *  4. hit = the producer signs at least one of X … X+N−1; void follows the exact target (all three kinds void together).
 *  5. the card is the target's own card (the exact pick's).
 *  Ruler: all five YES (claude/ruler/TO-BLOCKX-WITHIN-N-INPUTS-ANSWER-2026-12-01.md).
 *  Units: an exact right pick is 100 × multiplier points (pts10 = 1000 × multiplier × credit); the worth is thousandths of
 *  that base, so pts10 = floor(worth × credit ÷ 1,000,000) with the PICKED producer's own credit at block X (millionths; Ruler,
 *  TO-BLOCKX-WITHIN-CREDIT-ANSWER-2026-12-01: the entry's `credits`). */
import * as RR from "../blockx-ruler.ts";
import { createRequire } from "node:module";
const W = createRequire(import.meta.url)("../../web/within-worth.js");

const Mn = 1000000n;
export type WithinResult = { hit: boolean; worth: number; pts10: number; why: string | null };

/** Shares in ppm on a card's entry field: { s, top } for producer a, or null when a has no entry. */
export function sharesOf(card: any, a: string): { s: number; top: number } | null {
  const field = (card?.producers || []).filter((p: any) => p.entry === true);
  const all = field.reduce((t: bigint, p: any) => t + BigInt(p.k), 0n);
  const p = field.find((x: any) => x.a === a);
  if (!p || all <= 0n || BigInt(p.k) <= 0n) return null;
  const { kTop } = RR.coreOf(card);
  const s = (BigInt(p.k) * Mn) / all, top = (kTop * Mn) / all;
  return { s: Number(s), top: Number(top < s ? s : top) };   // top ≥ yours (a producer above the core's top keeps its own share)
}

/** A within-N pick on `producer` for target X: signers[0] = X's signer, signers[1..] = X+1 … (at least n entries). */
export function scoreWithin(card: any, producer: string, signers: string[], n: 5 | 10, cap: number, targetVoid = false, credit: bigint = Mn): WithinResult {
  if (targetVoid) return { hit: false, worth: 0, pts10: 0, why: "the target is void" };
  if (typeof credit !== "bigint" || credit < 0n || credit > Mn) throw new Error("within: credit must be 0 … 1,000,000 (millionths)");
  if (!Array.isArray(signers) || signers.length < n) throw new Error(`within ${n}: need ${n} signers, got ${signers?.length}`);
  const hit = signers.slice(0, n).includes(producer);
  if (!hit) return { hit: false, worth: 0, pts10: 0, why: null };
  const sh = sharesOf(card, producer);
  if (!sh) return { hit: true, worth: 0, pts10: 0, why: "the producer has no entry on the card" };
  const worth = W.worthThousandths(sh.s, sh.top, n, cap);
  return { hit: true, worth, pts10: Number((BigInt(worth) * credit) / Mn), why: null };
}
