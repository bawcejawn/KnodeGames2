// The public producers file (p/producers.json; M-719, D-1094): its shape, its numbers checked from the rule, and the
// same bytes from JavaScript (producersFile) and Python (producers_file).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { R, PY, toJson, longTimeline } from "./vhp-ruler.fixture.mjs";

const M = 1000000n, dir = fs.mkdtempSync(path.join(os.tmpdir(), "vhp-prod-"));
process.on("exit", () => fs.rmSync(dir, { recursive: true, force: true }));   // leave no temp folder behind

const { tl, ps } = longTimeline({ n: 40000, np: 6, mints: 8 });
const L = R.ledger(tl), WEEK = 12, WEEK_FROM = tl.to - 15000;
const pyFile = (tlx, week, from) => {
  const f = path.join(dir, `tl${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(f, toJson(tlx));
  return PY(`L = V.Ledger(json.load(open(${JSON.stringify(f)})))\nsys.stdout.write(V.producers_file(L, ${week}, ${from}))`).trim();
};

test("producers file: shape, order and every number from the rule", () => {
  const out = JSON.parse(R.producersFile(L, WEEK, WEEK_FROM)), H = tl.to + 1, N = BigInt(L.N(H));
  assert.deepEqual(Object.keys(out), ["v", "asOfBlock", "week", "weekFromBlock", "producers"]);
  assert.equal(out.v, 1); assert.equal(out.asOfBlock, tl.to); assert.equal(out.week, WEEK); assert.equal(out.weekFromBlock, WEEK_FROM);
  assert.equal(out.producers.length, ps.length, "every producer that signed in the last 28,800 blocks");
  for (let i = 1; i < out.producers.length; i++) {
    const a = out.producers[i - 1], b = out.producers[i];
    assert.ok(BigInt(a.vhp) > BigInt(b.vhp) || (a.vhp === b.vhp && a.a < b.a), "sorted by VHP, then address");
  }
  let shares = 0n;
  for (const p of out.producers) {
    assert.deepEqual(Object.keys(p), ["a", "vhp", "share", "form", "blocks24h", "expected24h", "luck24h", "blocksWeek", "expectedWeek", "luckWeek", "lastBlock", "active", "listed"]);
    const eff = BigInt(L.eff(p.a, H));
    assert.equal(p.vhp, eff.toString());
    assert.equal(p.share, ((eff * M) / N).toString()); shares += BigInt(p.share);
    assert.equal(p.form, R.formOf(L, p.a, H).form.toString(), "the same 14-day form a card uses (uncapped)");
    assert.equal(p.blocks24h, L.signedIn(p.a, H - 28800, H - 1));
    assert.equal(p.expected24h, L.shareSum(p.a, H - 28800, H - 1).toString());
    assert.equal(p.luck24h, ((BigInt(p.blocks24h) * M * M) / BigInt(p.expected24h)).toString());
    assert.equal(p.blocksWeek, L.signedIn(p.a, WEEK_FROM, H - 1));
    assert.equal(p.expectedWeek, L.shareSum(p.a, WEEK_FROM, H - 1).toString());
    assert.equal(p.lastBlock, Math.max(...L.signedBlocks(p.a, tl.from, tl.to)));
    assert.equal(p.active, true); assert.equal(p.listed, true);
    for (const v of [p.vhp, p.share, p.form, p.expected24h, p.expectedWeek]) assert.match(v, /^(0|[1-9][0-9]*)$/, "big numbers as whole-number text");
  }
  assert.ok(M - shares < BigInt(ps.length), "shares add up to 100% (less rounding)");
});

test("producers file: JavaScript and Python give the same bytes", () => {
  assert.equal(pyFile(tl, WEEK, WEEK_FROM), R.producersFile(L, WEEK, WEEK_FROM));
  // a week that starts before the data's first full hour of history: clamped to validFrom in both
  assert.equal(pyFile(tl, 0, tl.from), R.producersFile(L, 0, tl.from));
});

test("producers file: a producer silent for 28,800 blocks drops out; one silent for 7,200 is listed no more", () => {
  const gone = ps[0], late = ps[1], cutGone = tl.to - 30000, cutLate = tl.to - 8000;
  const signers = tl.signers.map((s, k) => {
    const h = tl.from + k;
    if (s === gone && h > cutGone) return ps[2];
    if (s === late && h > cutLate) return ps[3];
    return s;
  });
  const tl2 = { ...tl, signers, deltas: tl.deltas.map((d) => (d.inc === 0n ? { ...d, a: signers[d.h - tl.from] } : d)) };
  const L2 = R.ledger(tl2), out = JSON.parse(R.producersFile(L2, WEEK, WEEK_FROM));
  assert.equal(out.producers.some((p) => p.a === gone), false, "not in the file");
  const p = out.producers.find((x) => x.a === late);
  assert.equal(p.active, false); assert.equal(p.listed, false); assert.ok(p.blocks24h > 0);
  assert.equal(pyFile(tl2, WEEK, WEEK_FROM), R.producersFile(L2, WEEK, WEEK_FROM));
});

test("producers file: bad week numbers are refused", () => {
  assert.throws(() => R.producersFile(L, -1, WEEK_FROM), /whole numbers/);
  assert.throws(() => R.producersFile(L, 1.5, WEEK_FROM), /whole numbers/);
});

// The recorder side (bot/vhp-ruler.ts): the week and its first block, read on both nodes from block times.
const GEN = 1792368000000, WK = 604800000;
const fakeNode = (name, timeOf, lib) => ({ name, head: async () => ({ height: lib + 30, id: "x", lib }), blockTime: async (h) => timeOf(h), blocks: async () => [], read: async () => ({}), blockId: async () => "" });

test("recorder: the week is the vault week of the data's last block; its first block is found on both nodes", async () => {
  const B = await import(path.resolve(process.cwd(), "bot/vhp-ruler.ts"));
  const t = (h) => GEN + 9 * WK + (h - 5000000) * 3000;   // block 5,000,000 is the first of week 9; one block per 3 s
  const last = 5000000 + 250000;                           // 750,000 s on: still week 10 (604,800 s per week)
  const r = await B.weekStart(fakeNode("A", t, last + 100), fakeNode("B", t, last + 100), last, null);
  assert.deepEqual(r, { week: 10, weekFromBlock: 5000000 + 201600 });
  // the same week as the last file: its first block is reused, no search
  let reads = 0;
  const counted = (h) => { reads++; return t(h); };
  const again = await B.weekStart(fakeNode("A", counted, last + 100), fakeNode("B", counted, last + 100), last, { week: 10, weekFromBlock: 5201600 });
  assert.deepEqual(again, { week: 10, weekFromBlock: 5201600 }); assert.equal(reads, 2, "only the last block's time, on each node");
  // the nodes disagree: nothing is written this run
  const off = (h) => t(h) - (h === 5201600 ? 1 : 0);   // node B: block 5,201,600 one ms before the week
  await assert.rejects(B.weekStart(fakeNode("A", t, last + 100), fakeNode("B", off, last + 100), last, null), /disagree/);
  await assert.rejects(B.weekStart(fakeNode("A", t, last), fakeNode("B", (h) => t(h) + 1, last), last, null), /different times/);
});

test("recorder: producersText writes the ruler's file for the ledger (JS = the publish job's Python)", async () => {
  const B = await import(path.resolve(process.cwd(), "bot/vhp-ruler.ts"));
  const t = (h) => GEN + 4 * WK - 10000 * 3000 + (h - tl.from) * 3000;   // week 4 starts at tl.from + 10,000
  const text = await B.producersText(fakeNode("A", t, tl.to), fakeNode("B", t, tl.to), L, null);
  const f = JSON.parse(text);
  assert.equal(f.week, 4); assert.equal(f.weekFromBlock, tl.from + 10000);
  assert.equal(text, R.producersFile(L, 4, tl.from + 10000));
  assert.equal(pyFile(tl, 4, tl.from + 10000), text);
});
