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
