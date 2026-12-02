// More or Fewer cards, part 2 core: scoring a day's answers from pinned inputs; void, never guessed.
import { test } from "node:test";
import assert from "node:assert/strict";
import "../../../ruler/vhp-ruler.js";
import * as C from "../cards.js";
import { resolveCards, fileHourOf } from "../cards-resolve.js";

const sha256 = globalThis.KRuler.sha256;
const W1 = "1DAHmrJhXzbzjK8jPf5HFtTwBQ3wXbbBrd", W2 = "1LMV8EjWwR1T6rJ6xgcUmq2RRwYq7WRFmd";
const OWN = "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr";
const FILE = { v: 1, asOfBlock: 41519999, producers: [
  { a: OWN, share: "120000", form: "1000000" },
  { a: "1ABCxxxxxxxxxxxxxxxxxxxx111111", share: "300000", form: "980000" },
] };
const H = 500000, SEED = { id: "0x" + "ab".repeat(32), height: 41522400 };
const N = fileHourOf(SEED.height);
const T0 = 1795000000000, B0 = 41000000;
const firstBlockAtOrAfter = (ms) => B0 + Math.ceil((ms - T0) / 3000);
const TOP = 999999999;
const answerFor = (wallet, k, number, height) => ({ wallet, round: C.roundOf(H, k), number, height, time: C.lockTime(C.roundOf(H, k)) - 60000 });
const base = (o = {}) => ({ seeds: new Map([[H, SEED]]), files: new Map([[N, FILE]]), firstBlockAtOrAfter, sha256,
  signedIn: (a, from, to) => (to <= TOP ? Math.floor((to - from + 1) * (a === OWN ? 0.12 : 0.29)) : null), ...o });

test("pinned producers file: n(h) = floor(seedHeight / 1,200) - 2 (Ruler)", () => {
  assert.equal(fileHourOf(41522400), 34600); assert.equal(fileHourOf(41522399), 34599);
});

test("scored cards: the card rebuilt from the pinned inputs equals the page's card; points from the signer count", () => {
  const rows = resolveCards({ answers: [answerFor(W1, 1, C.MORE, 10), answerFor(W1, 2, C.FEWER, 11)], ...base() });
  assert.equal(rows.length, 2);
  for (const r of rows) {
    assert.equal(r.status, "scored");
    const page = C.card({ wallet: W1, h: H, k: r.k, blockId: SEED.id, producers: FILE, asOfBlock: FILE.asOfBlock, sha256 });
    assert.deepEqual(r.card, page, "the resolver scores the exact card the page showed");
    assert.equal(r.window.to - r.window.from + 1, page.blocks);
    assert.equal(r.points, C.score(page, r.k === 1 ? C.MORE : C.FEWER, r.signed));
  }
});

test("void, never guessed: no seed, no pinned file, a bad file; S-4 order and late answers void too", () => {
  const a = [answerFor(W1, 1, C.MORE, 10)];
  assert.equal(resolveCards({ answers: a, ...base({ seeds: new Map() }) })[0].why, "no data: seed block");
  assert.equal(resolveCards({ answers: a, ...base({ files: new Map() }) })[0].why, "no data: producers file");
  assert.equal(resolveCards({ answers: a, ...base({ files: new Map([[N, { nope: 1 }]]) }) })[0].why, "no data: bad producers file");
  const skip = resolveCards({ answers: [answerFor(W1, 2, C.MORE, 10)], ...base() });
  assert.equal(skip[0].status, "void"); assert.match(skip[0].why, /card 1 wasn't answered first/);
  const late = { ...answerFor(W1, 1, C.MORE, 10), time: C.lockTime(C.roundOf(H, 1)) };
  assert.match(resolveCards({ answers: [late], ...base() })[0].why, /after the card locked/);
});

test("pending, not scored, while the window hasn't started or finished", () => {
  const a = [answerFor(W1, 1, C.MORE, 10)];
  assert.equal(resolveCards({ answers: a, ...base({ firstBlockAtOrAfter: () => null }) })[0].status, "pending");
  assert.equal(resolveCards({ answers: a, ...base({ signedIn: () => null }) })[0].status, "pending");
});

test("each wallet is judged on its own answers; rows come back in answer order per wallet", () => {
  const rows = resolveCards({ answers: [answerFor(W2, 1, C.FEWER, 12), answerFor(W1, 1, C.MORE, 10), answerFor(W2, 2, C.MORE, 13)], ...base() });
  assert.deepEqual(rows.map((r) => `${r.wallet === W1 ? "W1" : "W2"}:${r.k}:${r.status}`).sort(), ["W1:1:scored", "W2:1:scored", "W2:2:scored"]);
  const w2 = rows.filter((r) => r.wallet === W2);
  assert.notDeepEqual(w2[0].card.producer + w2[0].card.blocks, rows.find((r) => r.wallet === W1).card.producer + rows.find((r) => r.wallet === W1).card.blocks + "x");
});
