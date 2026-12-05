// More or Fewer cards (D-1094): the recipe and Security rules S-1 .. S-5, pinned. Run: node --test games/overunder/tests/cards.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import "../../../ruler/vhp-ruler.js";
import * as C from "../cards.js";

const R = globalThis.KRuler;
const sha256 = R.sha256;
const A = (i) => `1${"ABCDEFGHJKLMNPQRSTUVWXYZ"[i % 24]}${"x".repeat(20)}${String(i).padStart(6, "1").replace(/0/g, "2")}`.slice(0, 34);
const W1 = "1DAHmrJhXzbzjK8jPf5HFtTwBQ3wXbbBrd", W2 = "1LMV8EjWwR1T6rJ6xgcUmq2RRwYq7WRFmd";
const OWN = "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr";
// share and form in millionths, as the Ruler's p/producers.json writes them (#281)
const FILE = { v: 1, asOfBlock: 41500000, producers: [
  { a: OWN, share: "120000", form: "1000000", listed: true },          // our own node: on the cards (D-1096)
  { a: A(1), share: "300000", form: "980000", listed: true },          // busy: Lmin 100
  { a: A(2), share: "1000", form: "1000000", listed: true },           // small: Lmin 2,000 (no short windows)
  { a: A(3), share: "50", form: "900000", listed: true },              // too small: Lmin above a day -> not eligible
  { a: A(4), share: "200000", form: "1000000", listed: false },        // not listed but fills 2 blocks in a day -> eligible (Ruler)
  { a: A(6), share: "40", form: "1000000", listed: false },            // not listed and can't expect 2 in a day -> not eligible
  { a: A(5), share: "100000", form: "2000000", listed: true },         // form capped at 104%
] };
const BLOCK = "0x" + "ab".repeat(32);

test("the Ruler's sha256 matches node:crypto (the seed every reader uses)", () => {
  const s = `${W1}|500000|3|${BLOCK}`;
  assert.equal(Buffer.from(sha256(s)).toString("hex"), crypto.createHash("sha256").update(s).digest("hex"));
});

test("round mapping: card k of hour h is round (h+2)*10 + k; plays 2 hours later; locks 5 minutes before", () => {
  assert.equal(C.roundOf(500000, 1), 5000021); assert.equal(C.roundOf(500000, 10), 5000030);
  assert.deepEqual(C.cardOfRound(5000030), { h: 500000, k: 10 });
  assert.deepEqual(C.cardOfRound(5000021), { h: 500000, k: 1 });
  assert.equal(C.cardOfRound(0), null);
  for (let r = 5000011; r <= 5000040; r++) assert.equal(C.roundOf(C.cardOfRound(r).h, C.cardOfRound(r).k), r);
  const r = C.roundOf(500000, 4);
  assert.equal(C.roundTime(r), (500000 + 2) * 3600000 + 4 * 360000);
  assert.equal(C.lockTime(r), C.roundTime(r) - 300000);
  assert.equal(C.roundTime(C.roundOf(500000, 10)) - 500000 * 3600000, 3 * 3600000, "card 10 starts exactly at the contract's 3-hour 'ahead'");
  // R-379-1: an hour's 10 cards lock inside one UTC hour (h+2), so never on both sides of a week boundary
  for (let k = 1; k <= 10; k++) assert.equal(Math.floor(C.lockTime(C.roundOf(500000, k)) / 3600000), 500002);
  assert.throws(() => C.roundOf(500000, 11)); assert.throws(() => C.roundOf(500000, 0));
});

test("eligibility: any producer in the file that can expect 2 blocks within a day ('listed' doesn't gate it: Ruler on #314); sorted; our own node included (D-1096)", () => {
  const e = C.eligible(FILE);
  assert.deepEqual(e.map((r) => r.a), [OWN, A(1), A(2), A(4), A(5)].sort());
  assert.ok(!e.some((r) => r.a === A(6)), "can't expect 2 in a day");
  assert.ok(e.some((r) => r.a === OWN));
  assert.equal(e.find((r) => r.a === A(1)).lmin, 100);
  assert.equal(e.find((r) => r.a === A(2)).lmin, 2000);    // ceil(2e12 / (1000 × 1e6))
  assert.equal(C.minWindow({ share: "50", form: "900000" }), null);
});

test("S-2: a card depends on wallet, hour, card number and the hour's block id; the same inputs give the same card", () => {
  const base = { wallet: W1, h: 500000, k: 1, blockId: BLOCK, producers: FILE, asOfBlock: FILE.asOfBlock, sha256 };
  const c1 = C.card(base), c2 = C.card(base);
  assert.deepEqual(c1, c2, "a reload shows the same card");
  const differs = (o) => JSON.stringify(C.card({ ...base, ...o })) !== JSON.stringify(c1);
  const n = [{ wallet: W2 }, { k: 2 }, { h: 500001 }, { blockId: "0x" + "cd".repeat(32) }].filter(differs).length;
  assert.ok(n >= 3, "different players / cards / hours / seeds give different cards");
});

test("windows run 100 blocks to a day; short windows (under 1,200) only for producers whose Lmin is 100 (S-3 b)", () => {
  let short = 0, long = 0;
  for (let i = 0; i < 400; i++) {
    const c = C.card({ wallet: i % 2 ? W1 : W2, h: 500000 + i, k: (i % 10) + 1, blockId: BLOCK, producers: FILE, sha256 });
    assert.ok(c.blocks >= 100 && c.blocks <= 28800);
    const p = C.eligible(FILE).find((r) => r.a === c.producer);
    if (c.blocks < 1200) { short++; assert.equal(p.lmin, 100); }
    if (c.blocks > 14400) long++;
    assert.ok(c.blocks >= p.lmin);
  }
  assert.ok(short > 0 && long > 0, "both short and day-long windows happen");
});

test("the line is the Ruler's median half-line (odd halves, no ties), from L × share × form (form capped at 104%)", () => {
  for (const e of ["0", "149999", "150000", "2500000", "1150000", "987654321"]) assert.equal(C.lineHalves(e), R.medianLineHalves(e));
  for (let i = 0; i < 50; i++) {
    const c = C.card({ wallet: W1, h: 600000 + i, k: 1, blockId: BLOCK, producers: FILE, sha256 });
    assert.equal(c.lineHalves % 2, 1);
    const p = FILE.producers.find((r) => r.a === c.producer), f = BigInt(p.form) < 1040000n ? BigInt(p.form) : 1040000n;
    assert.equal(c.expected, ((BigInt(c.blocks) * BigInt(p.share) * f) / 1000000n).toString());
  }
});

test("S-1: the window starts at the first block at or after the round's time, never at the answer", () => {
  const c = C.card({ wallet: W1, h: 500000, k: 5, blockId: BLOCK, producers: FILE, sha256 });
  const at = (ms) => 41600000 + Math.ceil((ms - 1795000000000) / 3000);
  const w = C.windowOf(c, at);
  assert.equal(w.from, at(c.startsAt)); assert.equal(w.to - w.from + 1, c.blocks);
});

test("S-1 + S-4: late answers, skipped cards, second answers and non-card rounds are void; in-order answers count", () => {
  const h = 500000, r = (k) => C.roundOf(h, k), ok = (k) => C.lockTime(r(k)) - 60000;
  const rows = C.judgeAnswers([
    { round: r(1), number: 1, height: 100, time: ok(1) },
    { round: r(2), number: 2, height: 101, time: ok(2) },
    { round: r(4), number: 1, height: 102, time: ok(4) },     // card 3 missing -> void
    { round: r(3), number: 1, height: 103, time: ok(3) },     // after card 4 by height but card 3 itself is in order -> counts
    { round: r(5), number: 1, height: 104, time: C.lockTime(r(5)) },   // at the lock -> void
    { round: r(1), number: 2, height: 105, time: ok(1) },     // second answer for card 1 -> void
    { round: r(6), number: 3, height: 106, time: ok(6) },     // not More or Fewer -> void
    { round: 7, number: 1, height: 107, time: 0 },            // round of hour -2 -> not a card round
  ]);
  const get = (k, height) => rows.find((x) => x.k === k && (height === undefined || rows.indexOf(x) >= 0));
  assert.equal(rows.filter((x) => x.counts).map((x) => x.k).sort().join(","), "1,2,3");
  assert.match(rows.find((x) => x.k === 4).why, /card 3 wasn't answered first/);
  assert.match(rows.find((x) => x.k === 5).why, /after the card locked/);
  assert.equal(rows.filter((x) => x.k === 1 && !x.counts)[0].why, "not the first answer for this card");
  assert.match(rows.find((x) => x.k === 6).why, /not More or Fewer/);
  assert.ok(rows.some((x) => x.why === "not a card round"));
  void get;
});

test("Security note: a void (late) card doesn't unlock the next card", () => {
  const h = 500001, r = (k) => C.roundOf(h, k);
  const rows = C.judgeAnswers([
    { round: r(1), number: 1, height: 200, time: C.lockTime(r(1)) },        // late -> void
    { round: r(2), number: 2, height: 201, time: C.lockTime(r(2)) - 60000 }, // card 1 never counted -> void
  ]);
  assert.equal(rows.filter((x) => x.counts).length, 0);
  assert.match(rows.find((x) => x.k === 2).why, /card 1 wasn't answered first/);
});

test("at most 10 cards an hour: card numbers above 10 can't exist (round mapping)", () => {
  const rounds = new Set(); for (let k = 1; k <= 10; k++) rounds.add(C.roundOf(500000, k));
  assert.equal(rounds.size, 10);
  assert.deepEqual(C.cardOfRound(C.roundOf(500000, 10) + 1), { h: 500001, k: 1 }, "the next round is the next hour's card 1");
});

test("score: More is right when the producer signs more than the line, Fewer otherwise; never a tie", () => {
  const c = { lineHalves: 9 };   // line 4.5
  assert.equal(C.score(c, C.MORE, 5), 1); assert.equal(C.score(c, C.FEWER, 5), 0);
  assert.equal(C.score(c, C.MORE, 4), 0); assert.equal(C.score(c, C.FEWER, 4), 1);
});

test("a malformed producers file or seed is refused (never a made-up card)", () => {
  assert.throws(() => C.eligible(null)); assert.throws(() => C.eligible({}));
  assert.throws(() => C.card({ wallet: W1, h: 1, k: 1, blockId: "abc", producers: FILE, sha256 }));
  assert.throws(() => C.card({ wallet: "nope", h: 1, k: 1, blockId: BLOCK, producers: FILE, sha256 }));
  const empty = C.card({ wallet: W1, h: 1, k: 1, blockId: BLOCK, producers: { producers: [] }, sha256 });
  assert.ok(empty.void);
});
