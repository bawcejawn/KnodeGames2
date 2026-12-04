// More or Fewer cards (game 20): the kit adapter gathers the inputs and leaves every rule to cards.js / cards-resolve.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { PENDING, VOID, NotYet, type Pick } from "../../../kit/recorder/types.ts";
import * as C from "../math.js";
import { game, cardRounds, resultOfCards, scoreCards, RESOLVE_AFTER_MS } from "../recorder.ts";
import { WEEK0, WEEK_MS } from "../../overunder/math.js";

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest();
const W1 = "1DAHmrJhXzbzjK8jPf5HFtTwBQ3wXbbBrd", W2 = "1LMV8EjWwR1T6rJ6xgcUmq2RRwYq7WRFmd";
const BIG = "1ABCxxxxxxxxxxxxxxxxxxxx111111";
const H = 500000;
const SEED = { id: "0x" + "ab".repeat(32), height: 41522400 };
const N = C.fileHourOf(SEED.height);
const FILE = { v: 1, asOfBlock: (N + 1) * 1200 - 1, producers: [{ a: BIG, share: "300000", form: "980000" }] };
const B0 = 41600000;
const idOf = (r: number) => `c${r}`;
const roundObj = (k: number) => cardRounds({ start: C.lockTime(C.roundOf(H, k)), end: C.lockTime(C.roundOf(H, k)) + 1 })[0];
const pick = (wallet: string, k: number, number: number, height: number, late = false): Pick<any> => {
  const r = C.roundOf(H, k), time = late ? C.lockTime(r) : C.lockTime(r) - 60000;
  return { wallet, round: idOf(r), pick: { number, height, time }, at: time };
};
/** A test kit context: picks by round id, the seed, the producers file and a signer count. */
function ctxOf(byRound: Map<string, Pick<any>[]>, k: number, o: any = {}) {
  return {
    picks: byRound.get(idOf(C.roundOf(H, k))) ?? [],
    picksOf: (id: string) => byRound.get(id) ?? [],
    blockAt: async (ms: number) => (ms === H * C.HOUR_MS ? SEED.height : B0),
    blockIdAt: async (h: number) => { assert.equal(h, SEED.height); return SEED.id; },
    vhp: { producersAt: (n: number) => (n === N ? FILE : null), signedCount: (_a: string, f: number, t: number) => Math.floor((t - f + 1) * 0.29) },
    ...o,
  };
}

test("rounds: one kit round per Picks round, 10 an hour, start T = r x 6 min, lock 5 min before, due a day + 1 h later", () => {
  const span = { start: WEEK0 + 5 * WEEK_MS, end: WEEK0 + 6 * WEEK_MS };
  const rs = cardRounds(span);
  assert.equal(rs.length, 7 * 24 * 10);
  for (const r of rs.slice(0, 12)) {
    const t = C.roundTime(r.pickRound as number);
    assert.ok(r.locksAt >= span.start && r.locksAt < span.end);
    assert.equal(r.locksAt, t - C.LEAD_MS);
    assert.equal(r.resolvesAt, t + RESOLVE_AFTER_MS);
    assert.equal(r.id, `c${r.pickRound}`);
  }
  assert.deepEqual(game.picks, { source: "picks-contract", gameId: 20 });
});

test("scored: the card is the page's card (same seed, same pinned file); points from the signer count", async () => {
  const by = new Map([[idOf(C.roundOf(H, 1)), [pick(W1, 1, C.MORE, 10)]], [idOf(C.roundOf(H, 2)), [pick(W1, 2, C.FEWER, 11)]]]);
  for (const k of [1, 2]) {
    const res: any = await resultOfCards(roundObj(k), ctxOf(by, k), sha256);
    const row = res.rows[W1];
    const page = C.card({ wallet: W1, h: H, k, blockId: SEED.id, producers: FILE, asOfBlock: FILE.asOfBlock, sha256 });
    assert.equal(row.status, "scored");
    assert.equal(row.producer, page.producer); assert.equal(row.blocks, page.blocks); assert.equal(row.line, page.line);
    assert.equal(row.points, C.score(page, k === 1 ? C.MORE : C.FEWER, Math.floor(page.blocks * 0.29)));
  }
});

test("S-4 across rounds: card 2 without card 1 is void; a late card doesn't unlock the next", async () => {
  const by = new Map([[idOf(C.roundOf(H, 1)), [pick(W2, 1, C.MORE, 10, true)]], [idOf(C.roundOf(H, 2)), [pick(W1, 2, C.MORE, 11), pick(W2, 2, C.MORE, 12)]]]);
  const res: any = await resultOfCards(roundObj(2), ctxOf(by, 2), sha256);
  assert.match(res.rows[W1].why, /card 1 wasn't answered first/);
  assert.match(res.rows[W2].why, /card 1 wasn't answered first/);
  const sc = scoreCards(roundObj(2), by.get(idOf(C.roundOf(H, 2)))!, res);
  assert.deepEqual([...sc.values()].map((x) => x.points), [0, 0]);
});

test("never a guess: no producers file past due → void 'no data'; window not finished → pending; inputs not there → NotYet", async () => {
  const by = new Map([[idOf(C.roundOf(H, 1)), [pick(W1, 1, C.MORE, 10)]]]);
  const noFile: any = await resultOfCards(roundObj(1), ctxOf(by, 1, { vhp: { producersAt: () => null, signedCount: () => 0 } }), sha256);
  assert.match(noFile.rows[W1].why, /no data/);
  const running = ctxOf(by, 1, { vhp: { producersAt: () => FILE, signedCount: () => { throw new NotYet("not yet"); } } });
  assert.equal(await resultOfCards(roundObj(1), running, sha256), PENDING);
  await assert.rejects(resultOfCards(roundObj(1), ctxOf(by, 1, { vhp: { producersAt: () => { throw new NotYet("p/h not due"); }, signedCount: () => 0 } }), sha256), NotYet);
  await assert.rejects(resultOfCards(roundObj(1), ctxOf(by, 1, { picksOf: undefined }), sha256), NotYet, "the kit's picksOf missing: pending, never scored without S-4");
  assert.equal(await resultOfCards(roundObj(3), ctxOf(new Map(), 3), sha256), VOID, "nobody answered card 3");
});

test("score times stay inside the vault week (NK-19); a void card scores 0 at 0", () => {
  const r = roundObj(1), t = C.roundTime(r.pickRound as number), ws = WEEK0 + Math.floor((t - WEEK0) / WEEK_MS) * WEEK_MS;
  const p = { wallet: W1, round: r.id, pick: { number: 1 }, at: ws - 60000 };
  const sc = scoreCards(r, [p, { ...p, wallet: W2 }], { h: H, k: 1, rows: { [W1]: { status: "scored", why: "scored", points: 1 }, [W2]: { status: "void", why: "x" } } });
  assert.deepEqual(sc.get(W1), { points: 1, at: ws });
  assert.deepEqual(sc.get(W2), { points: 0, at: 0 });
});

test("R-379-1: across a week boundary every card of an hour is in ONE week, and cards 1-3 of the week's first hour all score", async () => {
  const ws = WEEK0 + 7 * WEEK_MS, prev = { start: ws - WEEK_MS, end: ws }, next = { start: ws, end: ws + WEEK_MS };
  const hFirst = ws / C.HOUR_MS - 2, hLast = hFirst - 1;                    // hours whose cards play Mon 00:00 and Sun 23:00 UTC
  const ids = (span: any) => new Set(cardRounds(span).map((r) => r.pickRound));
  for (let k = 1; k <= 10; k++) {
    assert.ok(ids(next).has(C.roundOf(hFirst, k)) && !ids(prev).has(C.roundOf(hFirst, k)), `first hour, card ${k}: new week only`);
    assert.ok(ids(prev).has(C.roundOf(hLast, k)) && !ids(next).has(C.roundOf(hLast, k)), `last hour, card ${k}: old week only`);
  }
  // the kit's picksOf only knows the new week's rounds: cards 1-3 of the first hour are all there, so all three are judged
  const weekRounds = cardRounds(next);
  const rOf = (k: number) => weekRounds.find((r) => r.pickRound === C.roundOf(hFirst, k))!;
  const pk = (k: number, n: number) => ({ wallet: W1, round: `c${C.roundOf(hFirst, k)}`, pick: { number: n, height: 10 + k, time: C.lockTime(C.roundOf(hFirst, k)) - 60000 }, at: C.lockTime(C.roundOf(hFirst, k)) - 60000 });
  const by = new Map([1, 2, 3].map((k) => [`c${C.roundOf(hFirst, k)}`, [pk(k, C.MORE)]]));
  const ctx = (k: number) => ({
    picks: by.get(`c${C.roundOf(hFirst, k)}`), picksOf: (id: string) => (weekRounds.some((r) => r.id === id) ? by.get(id) ?? [] : []),
    blockAt: async (ms: number) => (ms === hFirst * C.HOUR_MS ? SEED.height : B0), blockIdAt: async () => SEED.id,
    vhp: { producersAt: (n: number) => (n === N ? FILE : null), signedCount: (_a: string, f: number, t: number) => t - f + 1 },
  });
  for (const k of [1, 2, 3]) {
    const res: any = await resultOfCards(rOf(k), ctx(k), sha256);
    assert.equal(res.rows[W1].status, "scored", `card ${k}`);
    assert.equal(res.rows[W1].points, 1, `card ${k}: every block signed, More is right`);
  }
});

