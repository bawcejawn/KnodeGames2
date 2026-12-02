/* Who Signs Block X: "within 5" and "within 10" worth (Picks games 18 and 19; D-292, D-298, D-318/319/321; proposal v4,
 * claude/blockx/WITHIN-N-PROPOSAL-2026-11-19.md). Pure math, integers only (BigInt), no network, no page. The page, the
 * recorder and Combo import this one file; the publish check has a Python twin (bot/within_worth.py) that must agree
 * byte for byte (tests/audit/blockx-within-worth.test.mjs).
 *
 * A right exact pick scores m = min(cap, top ÷ yours) points. Its average per pick is share × m. A within-N pick is right
 * when the producer signs at least once in blocks X … X+N−1, which happens with chance 1 − (1 − share)^N, so to give f of
 * the exact pick's average it is worth  f × share × m ÷ chance  =  f × min(S, cap × s) ÷ (1 − (1 − s)^N)  (s and S are
 * the shares of the producer and of the top, in parts per million). Result: THOUSANDTHS of the base point (×0.203 =
 * 203 thousandths), which the board reads as tenths of a point (20.3 points). Clamped to [floor, cap × 1000].
 *
 * Inputs are what the exact pick's card gives (the Ruler's R-1: the same card, the same top and size, fixed before the
 * lock); turning a card into s_ppm and S_ppm is the recorder's job, not this file's.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KWithin = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const PPM = 1000000n;
  /** f as a fraction (D-318/D-319) and the floor in thousandths (D-321), per N. */
  const RULES = Object.freeze({ 5: Object.freeze({ fNum: 7n, fDen: 10n, floor: 100n }), 10: Object.freeze({ fNum: 1n, fDen: 2n, floor: 50n }) });
  const isInt = (v) => typeof v === "bigint" || (typeof v === "number" && Number.isSafeInteger(v));

  /**
   * Worth of a right within-N pick, in thousandths of the base point (a Number, a safe integer).
   * sPpm: the producer's share in ppm (1 … 999,999); topPpm: the top producer's share in ppm (≥ sPpm); n: 5 or 10;
   * cap: the exact pick's cap (5 old rule, 120 ruler). Throws on anything else (never guesses).
   */
  function worthThousandths(sPpm, topPpm, n, cap) {
    const rule = RULES[n];
    if (!rule) throw new Error("within: n must be 5 or 10");
    if (![sPpm, topPpm, cap].every(isInt)) throw new Error("within: integer inputs only");
    const s = BigInt(sPpm), S = BigInt(topPpm), c = BigInt(cap);
    if (s < 1n || s >= PPM || S < s || S >= PPM || c < 1n) throw new Error("within: shares must be 1 … 999,999 ppm with top ≥ yours, cap ≥ 1");
    const num = S < c * s ? S : c * s;                       // min(S, cap × s) in ppm
    const N = BigInt(n), D = PPM ** N, Q = (PPM - s) ** N;   // chance = (D − Q) ÷ D
    // 1000 × f × num × D ÷ ((D − Q) × PPM), rounded half up
    const top = 1000n * rule.fNum * num * D, bottom = rule.fDen * (D - Q) * PPM;
    let w = (2n * top + bottom) / (2n * bottom);
    const max = c * 1000n;
    if (w < rule.floor) w = rule.floor;
    if (w > max) w = max;
    return Number(w);
  }
  /** The blocks a within-N pick on target x covers: x … x+n−1. */
  function window(x, n) {
    if (!Number.isSafeInteger(x) || x < 0 || !RULES[n]) throw new Error("within: bad window");
    return { from: x, to: x + n - 1 };
  }
  return Object.freeze({ RULES, worthThousandths, window });
});
