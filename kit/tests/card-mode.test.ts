// Card mode (TO-NEWGAMES-CARD-MODE-KIT-2026-12-02; owner 3:50 PM Wed 2 Dec): a per-player card's result depends on who
// picked. game.json "resultNeedsPicks" hands resultOf the round's picks (ctx.picks), and ctx.vhp gives the run's
// block-signer index (signer / signedCount) from the checked ruler ledger: no node reads, NotYet past the data's end.
import test from "node:test";
import assert from "node:assert/strict";
import { R, timeline, FROM, PRE } from "../../tests/audit/race-ruler.fixture.mjs";
import { exampleGame, exampleCfg } from "../testing/example/index.ts";
import { Replay } from "../testing/replay.ts";
import { fakeNode, world, type World } from "../testing/fake-nodes.ts";
import { at, DAY } from "../testing/fake-clock.ts";
import { NotYet, type GameModule } from "../recorder/types.ts";
import { vhpFor, loadLedger, HOUR_BLOCKS, PRODUCERS_GRACE } from "../recorder/sources/vhp-ruler.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ReadFailed } from "../recorder/nodes.ts";
import { makeChain } from "../../tests/audit/vhp-ruler.fixture.mjs";

const A = "1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", B = "1BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";

test("ctx.vhp.signer / signedCount: the ledger's own index; NotYet past the data, a read failure before it", () => {
  const L = R.ledger(timeline());
  const v = vhpFor(L, new Map());
  let n = 0;
  for (let h = FROM + PRE; h < FROM + PRE + 600; h++) if (v.signer(h) === A) n++;
  assert.equal(v.signedCount(A, FROM + PRE, FROM + PRE + 599), n, "signedCount = the signers counted block by block");
  assert.equal(v.signedCount("1ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ", FROM + PRE, FROM + PRE + 599), 0, "an address that never signed: 0");
  assert.throws(() => v.signer(L.to + 1), (e: any) => e instanceof NotYet);
  assert.throws(() => v.signedCount(A, L.to - 10, L.to + 1), (e: any) => e instanceof NotYet);
  assert.throws(() => v.signer(L.from - 1), (e: any) => e instanceof ReadFailed);
  assert.throws(() => v.signedCount(A, 10, 5), /bad range/);
});

test("ctx.vhp.producersAt(n): the Ruler's p/h/<n>.json; NotYet until past due, then null (void), a wrong file a read failure", () => {
  const L = R.ledger(timeline());
  const top = Math.floor((L.to + 1) / HOUR_BLOCKS) - 1;                    // the newest block-hour whose asOfBlock <= L.to
  const due = Math.floor((L.to - PRODUCERS_GRACE + 1) / HOUR_BLOCKS) - 1;  // the newest one already past its grace
  const asOf = (n: number) => (n + 1) * HOUR_BLOCKS - 1;
  L.producersHours = new Map([[due, JSON.stringify({ asOfBlock: asOf(due), producers: [{ address: A, share: 0.5 }] })], [due - 1, JSON.stringify({ asOfBlock: 7 })], [due - 2, "{not json"]]);
  const v = vhpFor(L, new Map());
  assert.deepEqual(v.producersAt(due).producers, [{ address: A, share: 0.5 }], "present: parsed");
  assert.throws(() => v.producersAt(due - 1), (e: any) => e instanceof ReadFailed && /asOfBlock 7/.test(e.message), "a file for another hour: read failure");
  assert.throws(() => v.producersAt(due - 2), (e: any) => e instanceof ReadFailed, "unreadable: read failure");
  assert.equal(v.producersAt(due - 3), null, "missing and past due: null (void, never guessed)");
  assert.ok(top > due);
  assert.throws(() => v.producersAt(top), (e: any) => e instanceof NotYet, "missing, still inside the grace: NotYet");
  assert.throws(() => v.producersAt(top + 5), (e: any) => e instanceof NotYet, "in the future: NotYet");
  assert.throws(() => v.producersAt(-1), /isn't a block-hour/);
  const bare = vhpFor(R.ledger(timeline()), new Map());
  assert.throws(() => bare.producersAt(top + 5), (e: any) => e instanceof NotYet, "a ledger with no p/h files: NotYet ahead");
  assert.equal(bare.producersAt(due), null, "and null once past due");
});

test("loadLedger reads p/h/<n>.json next to the hours (one load per run), and only <n>.json names", () => {
  const f = makeChain({ seed: 7, hours: 30, np: 4, busy: 0.002 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kit-ph-"));
  try {
    fs.mkdirSync(path.join(dir, "h"));
    for (const t of f.texts) fs.writeFileSync(path.join(dir, "h", `${JSON.parse(t).n}.json`), t);
    fs.mkdirSync(path.join(dir, "p", "h"), { recursive: true });
    fs.writeFileSync(path.join(dir, "p", "h", "12.json"), JSON.stringify({ asOfBlock: 13 * HOUR_BLOCKS - 1 }));
    fs.writeFileSync(path.join(dir, "p", "h", "x.json"), "{}");
    fs.writeFileSync(path.join(dir, "p", "producers.json"), "{}");
    const L = loadLedger(dir);
    assert.deepEqual([...L.producersHours.keys()], [12]);
    assert.equal(vhpFor(L, new Map()).producersAt(12).asOfBlock, 13 * HOUR_BLOCKS - 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// A per-player card game: each wallet's card is "did producer X sign a block in my window", X and the window coming
// from the wallet itself (here: A → producer A, B → producer B); the result is a map wallet → blocks signed.
const seen: any[] = [];
const W0 = FROM + PRE + 100;
const cardGame: GameModule<any, Record<string, number>, any> = {
  ...(exampleGame as any),
  slug: "kit-example",
  async resultOf(round, _read, inputs, ctx) {
    seen.push(ctx?.picks ? ctx.picks.map((p) => p.wallet) : null);
    const base = await exampleGame.resultOf(round, _read, inputs);
    if (typeof base !== "number") return base as any;
    const out: Record<string, number> = {};
    for (const p of ctx?.picks ?? []) out[p.wallet] = ctx!.vhp!.signedCount(p.wallet === A ? A : B, W0, W0 + 1199);
    return out;
  },
  scoreRound(round, picks, res) {
    const m = new Map<string, { points: number; at: number }>();
    for (const p of picks) { const ok = (res[p.wallet] ?? 0) > 0; m.set(p.wallet, { points: ok ? 1 : 0, at: ok ? round.locksAt : 0 }); }
    return m;
  },
};

function qworld(): World {
  const s4 = at(4), wd = world(at(5, 0, 2));
  wd.questions[200] = { week: "3", outcome: 1, lock_time: String(s4 - DAY) };
  for (let i = 0; i < 4; i++) wd.questions[201 + i] = { week: "4", outcome: 1, lock_time: String(s4 + (i + 1) * DAY / 2) };
  wd.next = 205;
  const ans = (o: number[]) => o.map((x, i) => ({ question_id: 201 + i, option: x }));
  wd.players = [
    { address: B, entry: { stake: "0", peak_stake: "0", voided: false, answers: ans([0, 0]) } },
    { address: A, entry: { stake: "500000000", peak_stake: "500000000", voided: false, answers: ans([0, 0, 0, 0]) } },
  ];
  wd.lib = 400_000; wd.blockT0 = at(5, 0, 2) - 400_000 * 3000;
  return wd;
}
const nodes = (wd: World): [any, any] => [fakeNode("a", () => wd), fakeNode("b", () => wd)];

test("resultNeedsPicks: resultOf gets the round's picks, sorted by wallet; per-player results score per wallet", async () => {
  seen.length = 0;
  const wd = qworld();
  const rp = new Replay(cardGame, { ...exampleCfg(), vhpData: true, cardPerRound: false, resultNeedsPicks: true });
  const h = await rp.hour(nodes(wd), wd.time + 5 * 60000, { vhpLedger: R.ledger(timeline()) });
  assert.equal(h.error, undefined, h.error);
  assert.ok(seen.length > 0);
  assert.deepEqual(seen.find((x) => x && x.length === 2), [A, B], "both wallets, sorted");
  const j = rp.read("W004.json");
  assert.ok(j.rounds.every((r: any) => r[3] === "s"), "every round decided");
});

test("without resultNeedsPicks resultOf never sees the picks (every existing game is unchanged)", async () => {
  seen.length = 0;
  const wd = qworld();
  const rp = new Replay(cardGame, { ...exampleCfg(), vhpData: true, cardPerRound: false });
  await rp.hour(nodes(wd), wd.time + 5 * 60000, { vhpLedger: R.ledger(timeline()) });
  assert.ok(seen.length > 0 && seen.every((x) => x === null));
});

// New Games' adapter (REPLY-NEWGAMES-369): S-4 needs a wallet's other answers in the hour (ctx.picksOf), S-2 the seed
// block's id (ctx.blockIdAt), read on both nodes and compared like blockAt.
const got: any[] = [];
const idGame: GameModule<any, any, any> = {
  ...(cardGame as any),
  async resultOf(round, read, inputs, ctx) {
    const other = round.id === "q00000201" ? "q00000202" : "q00000201";
    try {
      got.push({ id: round.id, others: ctx?.picksOf?.(other).map((p) => p.wallet), none: ctx?.picksOf?.("no-such-round"), seed: await ctx?.blockIdAt?.(1234) });
    } catch (e) { got.push({ id: round.id, err: e }); throw e; }
    return cardGame.resultOf(round, read, inputs, ctx);
  },
};
const cmCfg = () => ({ ...exampleCfg(), vhpData: true, cardPerRound: false, resultNeedsPicks: true });

test("ctx.picksOf(roundId): sorted copies of another round's picks; [] for a round the run didn't read", async () => {
  got.length = 0;
  const wd = qworld();
  const h = await new Replay(idGame, cmCfg()).hour(nodes(wd), wd.time + 5 * 60000, { vhpLedger: R.ledger(timeline()) });
  assert.equal(h.error, undefined, h.error);
  const g = got.find((x) => x.id === "q00000201" && !x.err);
  assert.ok(g, JSON.stringify(got.map((x) => x.id)));
  assert.deepEqual(g.others, [A, B]);
  assert.deepEqual(g.none, []);
  assert.equal(g.seed, "0x" + (1234).toString(16).padStart(64, "0"), "the id, as 0x-hex");
});

test("ctx.blockIdAt: both nodes must agree (a lying node: Disagree, never a result); NotYet above the last irreversible block", async () => {
  got.length = 0;
  const wd = qworld();
  const liar = fakeNode("b", () => wd, { tweak: (m: string, _a: any, r: any) => (m === "blockId" ? "0x" + "ff".repeat(32) : r) });
  const h = await new Replay(idGame, cmCfg()).hour([fakeNode("a", () => wd), liar], wd.time + 5 * 60000, { vhpLedger: R.ledger(timeline()) });
  assert.ok(got.some((x) => x.err && /disagree on block 1234's id/.test(String(x.err.message))), "Disagree");
  assert.ok(!got.some((x) => x.seed), "no round got an id");
  void h;
  got.length = 0;
  const wd2 = qworld();
  const late = { ...idGame, async resultOf(round: any, read: any, inputs: any, ctx: any) { try { await ctx.blockIdAt(wd2.lib! + 1); } catch (e) { got.push({ err: e }); throw e; } return 0 as any; } };
  await new Replay(late as any, cmCfg()).hour(nodes(wd2), wd2.time + 5 * 60000, { vhpLedger: R.ledger(timeline()) });
  assert.ok(got.length > 0 && got.every((x) => x.err instanceof NotYet), "above the last irreversible block: NotYet");
});

test("hexId: 0x-hex kept (lowercased); a base64 multihash becomes 0x-hex", async () => {
  const { hexId } = await import("../recorder/nodes.ts");
  assert.equal(hexId("0xABCDEF0123456789"), "0xabcdef0123456789");
  assert.equal(hexId(Buffer.from([0x12, 0x20, 1, 2, 3, 4, 5, 6]).toString("base64")), "0x1220010203040506");
  assert.throws(() => hexId("not an id!"));
});

test("conformance check gives a resultNeedsPicks game the same card ctx as the runtime (picks, picksOf, blockIdAt)", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../testing/conformance-child.ts", import.meta.url), "utf8");
  assert.match(src, /cfg\.resultNeedsPicks \? \{ \.\.\.c, picks: sortedPicks\(r\.id\) \}/, "this round's picks, sorted");
  assert.match(src, /picksOf: \(id: string\) => sortedPicks\(String\(id\)\)/);
  assert.match(src, /blockIdAt: async \(h: number\) => \{ if \(h > lib\) throw new NotYet/, "irreversible only");
});
