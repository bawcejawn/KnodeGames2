// More or Fewer CARDS (D-1094, owner 2 Dec): a different card for every player, up to 10 an hour, windows from about
// 100 blocks to a day. Pure functions: no network, no clock, no randomness of its own, no files; whole numbers only.
// The resolver (recorder) and the page both use this one file, so a card a player sees is the card that is scored.
// The recipe: claude/newgames/CARD-MODE-OU-CONFIG-2026-12-02.md (v2.2). Security rules S-1 .. S-5 are marked inline.
//
// - Picks game 20 (kind 3: 1 = More, 2 = Fewer), round_size 6 minutes, lead 5 minutes, ahead 3 hours, max_changes 0,
//   max_picks_per_day 50. Card k (1..10) answered in UTC hour h is sent as round (h + 2) * 10 + k (Review R-379-1: all 10 cards of an hour lock
//   inside one vault week; card 10 starts exactly 3 h after the hour, the contract's 'ahead').
// - S-2 seed: sha256("wallet|h|k|blockId"), blockId = the first irreversible block of hour h (nobody can know a card before
//   its hour starts; anyone can rebuild it after). sha256 is passed in (the Ruler's pure one: KRuler.sha256).
// - S-1 window: fixed by the round's time, never by the answer: the first block at or after T(round), for L blocks.
//   An answer counts only if its block is before the round locks (T - 5 min).
// - S-4 order: per wallet and hour, card k counts only if cards 1..k-1 were answered no later (by block height); at most 10.
// - D-1096: our own nodes are on the cards like any producer (the Ruler's producers file has no exceptions).

export const CARD_GAME = 20;
export const CARDS_PER_HOUR = 10;
export const ROUND_MS = 360000;                 // 6 minutes: 10 rounds an hour
export const HOUR_MS = 3600000;
export const LEAD_MS = 300000;                  // the contract minimum: an answer must be in 5 minutes before T(round)
export const AHEAD_HOURS = 2;                   // card k of hour h plays in hour h + 2
export const L_MIN = 100;                       // shortest window (blocks)
export const L_MAX = 28800;                     // longest window: about a day
export const SHORT_BELOW = 1200;                // windows under ~1 hour only for busy producers (Security S-3 b)
export const MIN_EXPECTED = 2n;                 // a window must expect at least 2 blocks (Ruler)
export const FORM_CAP = 1040000n;               // form capped at 104% (Ruler)
export const M = 1000000n;
export const MORE = 1, FEWER = 2;

const isAddr = (a) => typeof a === "string" && /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(a);
const digits = (s) => typeof s === "string" && /^[0-9]{1,30}$/.test(s);
const u64 = (d, off) => { let n = 0n; for (let i = 0; i < 8; i++) n = (n << 8n) | BigInt(d[off + i]); return n; };

/** The Picks round for card k (1..10) answered in UTC hour h (h = whole hours since 1970). */
export function roundOf(h, k) {
  if (!Number.isSafeInteger(h) || h < 0) throw new Error("hour must be a whole number");
  if (!Number.isInteger(k) || k < 1 || k > CARDS_PER_HOUR) throw new Error("card number must be 1 to 10");
  return (h + AHEAD_HOURS) * CARDS_PER_HOUR + k;
}
/** Card k and hour h back from a round (null if the round isn't a card round). */
export function cardOfRound(r) {
  if (!Number.isSafeInteger(r) || r < 1) return null;
  const h = Math.floor((r - 1) / CARDS_PER_HOUR) - AHEAD_HOURS, k = ((r - 1) % CARDS_PER_HOUR) + 1;
  return h < 0 ? null : { h, k };
}
/** The round's time T (ms): its window starts at the first block at or after T (S-1). */
export const roundTime = (r) => r * ROUND_MS;
/** The round locks LEAD before T: an answer recorded later is void (S-1). */
export const lockTime = (r) => roundTime(r) - LEAD_MS;

/** The shortest fair window for a producer (Ruler): expect at least 2 blocks. share and form are millionths (decimal text). */
export function minWindow(row) {
  const share = BigInt(row.share), form = BigInt(row.form), f = form < FORM_CAP ? form : FORM_CAP;
  if (share <= 0n || f <= 0n) return null;
  const need = (MIN_EXPECTED * M * M + share * f - 1n) / (share * f);   // ceil(2e12 / (share × form))
  const lmin = need < BigInt(L_MIN) ? BigInt(L_MIN) : need;
  return lmin > BigInt(L_MAX) ? null : Number(lmin);
}
/** The producers a card can be about: in the Ruler's producers file and able to expect 2 blocks within a day (Ruler, D-1094).
 *  Sorted by address so every reader picks the same one. Our own nodes are included (D-1096). */
export function eligible(file) {
  if (!file || typeof file !== "object" || !Array.isArray(file.producers)) throw new Error("producers file is missing or malformed");
  const out = [];
  for (const r of file.producers) {
    if (!r || !isAddr(r.a) || !digits(r.share) || !digits(r.form)) continue;   // in the file = signed in the last 28,800 blocks; minWindow keeps "more than 2 a day" (D-1094)
    const lmin = minWindow(r);
    if (lmin !== null) out.push({ a: r.a, share: r.share, form: r.form, lmin });
  }
  return out.sort((x, y) => (x.a < y.a ? -1 : x.a > y.a ? 1 : 0));
}
/** The Poisson median half-line (the Ruler's medianLineHalves): halves of a block, always odd, so a count can't tie. */
export function lineHalves(expectedMillionths) {
  const e = BigInt(expectedMillionths);
  return e < 150000n ? 1n : 2n * ((e - 150000n) / M) + 1n;
}

/** One player's card (S-2): the same inputs always give the same card. sha256(bytes|string) -> Uint8Array(32). */
export function card({ wallet, h, k, blockId, producers, asOfBlock, sha256 }) {
  if (!isAddr(wallet)) throw new Error("wallet must be a Koinos address");
  if (typeof blockId !== "string" || !/^0x[0-9a-f]{2,}$/.test(blockId)) throw new Error("blockId must be lowercase 0x-hex");
  if (typeof sha256 !== "function") throw new Error("sha256 is required");
  const round = roundOf(h, k), list = eligible(producers);
  if (!list.length) return { round, h, k, void: "no producer can fill a window today" };
  const d = sha256(`${wallet}|${h}|${k}|${blockId}`);
  const p = list[Number(u64(d, 0) % BigInt(list.length))];
  const lo = p.lmin <= L_MIN ? L_MIN : Math.max(p.lmin, SHORT_BELOW);      // S-3 b: short windows only for busy producers
  const L = lo + Number(u64(d, 8) % BigInt(L_MAX - lo + 1));
  const f = BigInt(p.form) < FORM_CAP ? BigInt(p.form) : FORM_CAP;
  const expected = (BigInt(L) * BigInt(p.share) * f) / M;                  // millionths of a block
  const halves = lineHalves(expected);
  return { round, h, k, producer: p.a, blocks: L, expected: expected.toString(10), lineHalves: Number(halves), line: Number(halves) / 2,
    startsAt: roundTime(round), locksAt: lockTime(round), asOfBlock: asOfBlock == null ? null : asOfBlock, seedBlock: blockId };
}

/** S-4 + S-1: which of one wallet's game-20 answers count. answers: [{ round, number, height, time }] (time = the block's ms).
 *  Returns one row per answer: { i (its index in `answers`), round, k, h, counts, why }. Void answers are not errors: they just don't score. */
export function judgeAnswers(answers) {
  const byHour = new Map(), out = [];
  (answers || []).forEach((a, i) => {
    const c = cardOfRound(Number(a && a.round));
    if (!c) { out.push({ i, round: a && a.round, counts: false, why: "not a card round" }); return; }
    if (!byHour.has(c.h)) byHour.set(c.h, []);
    byHour.get(c.h).push({ ...a, ...c, i });
  });
  for (const list of byHour.values()) {
    list.sort((x, y) => x.k - y.k || x.height - y.height);
    const seen = new Set();   // cards that already had an answer (first answer counts)
    const ok = new Map();     // k -> height of a card's first answer that counts (Security note: only these unlock k+1)
    for (const a of list) {
      let why = null;
      if (a.number !== MORE && a.number !== FEWER) why = "not More or Fewer";
      else if (seen.has(a.k)) why = "not the first answer for this card";
      else if (!Number.isSafeInteger(a.time) || a.time >= lockTime(a.round)) why = "recorded after the card locked";
      else {
        for (let j = 1; j < a.k; j++) if (!ok.has(j) || ok.get(j) > a.height) { why = `card ${j} wasn't answered first`; break; }
      }
      seen.add(a.k);
      if (why === null) ok.set(a.k, a.height);
      out.push({ i: a.i, round: a.round, h: a.h, k: a.k, counts: why === null, why: why || "counts" });
    }
  }
  return out;
}

/** The window (S-1): the first block at or after T(round) and the L blocks from it. firstBlockAtOrAfter(ms) -> height. */
export function windowOf(c, firstBlockAtOrAfter) {
  const b0 = firstBlockAtOrAfter(c.startsAt);
  if (!Number.isSafeInteger(b0)) return null;
  return { from: b0, to: b0 + c.blocks - 1 };
}
/** Score: 1 point when the answer is right. signed = the producer's blocks in the window. */
export function score(c, answer, signed) {
  if (!Number.isSafeInteger(signed) || signed < 0) throw new Error("signed must be a whole number");
  const more = signed * 2 > c.lineHalves;                                   // the line is a half, so no ties
  return (answer === MORE) === more ? 1 : 0;
}
