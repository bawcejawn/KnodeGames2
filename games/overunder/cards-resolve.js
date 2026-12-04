// More or Fewer CARDS, part 2 core: turn one day's game-20 answers into scored cards. Pure: every input is passed in.
// The kit's recorder (Architecture's resultNeedsPicks + signer index) supplies the inputs; this file only decides.
// Ruler condition (REVIEW-RULER-PR314): a card of hour h is built from the pinned producers file p/h/<n(h)>.json,
// n(h) = floor(seedHeight / 1,200) - 2. A missing file, seed or window makes the card VOID ("no data"), never guessed.
import * as C from "./cards.js";

export const BLOCKS_PER_FILE_HOUR = 1200;
/** Which pinned producers file a card of hour h uses (Ruler). */
export const fileHourOf = (seedHeight) => Math.floor(seedHeight / BLOCKS_PER_FILE_HOUR) - 2;

/**
 * answers: [{ wallet, round, number, height, time }]                         (game-20 picks, as read from the chain)
 * seeds:   Map h -> { id, height }                                           (first irreversible block of each hour)
 * files:   Map n -> producers file (p/h/<n>.json)                            (missing = void)
 * firstBlockAtOrAfter(ms) -> height | null;  signedIn(addr, from, to) -> count | null (null = window not complete yet)
 * Returns rows: { wallet, round, h, k, status: "scored"|"void"|"pending", why, card?, signed?, points? }
 */
export function resolveCards({ answers, seeds, files, firstBlockAtOrAfter, signedIn, sha256 }) {
  const byWallet = new Map();
  for (const a of answers || []) {
    if (!a || typeof a.wallet !== "string") continue;
    if (!byWallet.has(a.wallet)) byWallet.set(a.wallet, []);
    byWallet.get(a.wallet).push(a);
  }
  const out = [];
  for (const [wallet, list] of [...byWallet].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    for (const j of C.judgeAnswers(list).sort((x, y) => x.i - y.i)) {
      const a = list[j.i];
      const row = { wallet, round: a.round, h: j.h, k: j.k };
      if (!j.counts) { out.push({ ...row, status: "void", why: j.why }); continue; }
      const seed = seeds.get(j.h);
      if (!seed || typeof seed.id !== "string" || !Number.isSafeInteger(seed.height)) { out.push({ ...row, status: "void", why: "no data: seed block" }); continue; }
      const file = files.get(fileHourOf(seed.height));
      if (!file) { out.push({ ...row, status: "void", why: "no data: producers file" }); continue; }
      let card;
      try { card = C.card({ wallet, h: j.h, k: j.k, blockId: seed.id, producers: file, asOfBlock: file.asOfBlock, sha256 }); }
      catch { out.push({ ...row, status: "void", why: "no data: bad producers file" }); continue; }
      if (card.void) { out.push({ ...row, status: "void", why: card.void }); continue; }
      const w = C.windowOf(card, firstBlockAtOrAfter);
      if (!w) { out.push({ ...row, status: "pending", why: "window not started", card }); continue; }
      const signed = signedIn(card.producer, w.from, w.to);
      if (signed === null || signed === undefined) { out.push({ ...row, status: "pending", why: "window not finished", card }); continue; }
      out.push({ ...row, status: "scored", why: "scored", card, window: w, signed, points: C.score(card, a.number, signed) });
    }
  }
  return out;
}
