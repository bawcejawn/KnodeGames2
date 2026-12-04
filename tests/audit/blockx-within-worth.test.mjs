// Block X within 5 / within 10 worth (web/within-worth.js and its Python twin bot/within_worth.py). Proposal v4 section 3
// table pinned; JS = Python on a grid with every edge (Vault V318-1, Ruler R-3); integers only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const APP = path.resolve(process.env.APP || ".");
const K = createRequire(import.meta.url)(path.join(APP, "web/within-worth.js"));
const src = fs.readFileSync(path.join(APP, "web/within-worth.js"), "utf8");
const py = (rows) => JSON.parse(execFileSync("python3", ["-I", path.join(APP, "bot/within_worth.py")], { input: JSON.stringify(rows), encoding: "utf8" }));

test("the v4 table (top 18.6%, cap 5): worth in thousandths for within 5 and within 10", () => {
  const S = 186000;
  const rows = [[186000, 203, 107], [134000, 254, 122], [49000, 586, 235], [37000, 754, 294], [25000, 736, 279], [10000, 714, 261], [5000, 707, 256], [1700, 702, 252]];
  for (const [s, w5, w10] of rows) {
    assert.equal(K.worthThousandths(s, S, 5, 5), w5, `within 5 at ${s} ppm`);
    assert.equal(K.worthThousandths(s, S, 10, 5), w10, `within 10 at ${s} ppm`);
  }
});

test("average per pick is 70% (within 5) and 50% (within 10) of an exact pick's, within 0.5%, cap 5 and cap 120", () => {
  for (const cap of [5, 120]) for (const S of [186000, 60000]) for (const s of [S, 49000, 10000, 1700, 500]) {
    if (s > S) continue;
    const exact = (s / 1e6) * Math.min(cap, S / s);
    for (const [n, f] of [[5, 0.7], [10, 0.5]]) {
      const w = K.worthThousandths(s, S, n, cap) / 1000, chance = 1 - (1 - s / 1e6) ** n, got = (chance * w) / exact;
      const floorBinds = K.worthThousandths(s, S, n, cap) === K.RULES[n].floor;
      if (!floorBinds) assert.ok(Math.abs(got - f) < 0.005 * f + 0.001, `cap ${cap} S ${S} s ${s} n ${n}: ${got}`);
    }
  }
});

test("JS and Python agree exactly on a grid with every edge (V318-1, R-3)", () => {
  const rows = [];
  for (const n of [5, 10]) for (const cap of [1, 3, 5, 120]) for (const S of [1, 2, 1700, 37200, 186000, 500000, 999999])
    for (const s of [1, 2, 3, 499, 500, 1700, Math.floor(S / cap), Math.ceil(S / cap), 49000, 186000, 999998, 999999]) if (s >= 1 && s <= S) rows.push([s, S, n, cap]);
  assert.ok(rows.length > 300);
  assert.deepEqual(py(rows), rows.map((r) => K.worthThousandths(...r)));
});

test("integers only, no float maths in the formula, bad inputs throw (never a guess)", () => {
  const body = src.slice(src.indexOf("function worthThousandths"), src.indexOf("function window"));
  assert.doesNotMatch(body, /Math\.|parseFloat|\/ 1e|\*\* 0\.5/);
  for (const bad of [[0, 186000, 5, 5], [186001, 186000, 5, 5], [1000, 1000000, 5, 5], [1000, 186000, 6, 5], [1000, 186000, 5, 0], [1.5, 186000, 5, 5]])
    assert.throws(() => K.worthThousandths(...bad));
  assert.deepEqual(K.window(12000, 5), { from: 12000, to: 12004 });
  assert.deepEqual(K.window(12000, 10), { from: 12000, to: 12009 });
});

test("floors and the top clamp: never below 100 / 50 thousandths, never above cap × 1000", () => {
  assert.equal(K.worthThousandths(999999, 999999, 5, 5), 700);   // a near-certain producer: 0.7 of 1 point
  assert.equal(K.worthThousandths(999999, 999999, 10, 5), 500);
  for (const n of [5, 10]) for (const s of [1, 100, 1700]) assert.ok(K.worthThousandths(s, s, n, 1) >= K.RULES[n].floor);
  assert.ok(K.worthThousandths(1, 999999, 5, 120) <= 120000);
});

// Repo Lens 1 #255 (b): the floors, pinned in JS and in the Python twin. N=10's floor is reached exactly (a 1 ppm producer
// that is also the top: 1000 × ½ ÷ 10 = 50). N=5's floor (100) can never bind: worth ≥ 1000 × f ÷ N = 140 for any valid
// input, so its constant is pinned directly in both files.
test("floors: N=10 lands exactly on 50 in JS and Python; both files carry floors 100 (N=5) and 50 (N=10)", () => {
  const rows = [[1, 1, 10, 120], [1, 1, 10, 5], [1, 1, 5, 120]];
  assert.deepEqual(rows.map((r) => K.worthThousandths(...r)), [50, 50, 140]);
  assert.deepEqual(py(rows), [50, 50, 140]);
  assert.equal(K.RULES[5].floor, 100n); assert.equal(K.RULES[10].floor, 50n);
  const pyRules = JSON.parse(execFileSync("python3", ["-I", "-c", "import json,sys; sys.path.insert(0, sys.argv[1]); import within_worth as w; print(json.dumps({str(k): v for k, v in w.RULES.items()}))", path.join(APP, "bot")], { encoding: "utf8" }));
  assert.deepEqual(pyRules, { 5: [7, 10, 100], 10: [1, 2, 50] });
});
