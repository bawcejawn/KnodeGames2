// Card mode (D-1094): pMoreOf / p_more_of, the exact chance that a producer makes MORE blocks than a half-block line.
// Checked against floating point, monotone in λ and in the line, and the same in JavaScript and Python.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { R, PY } from "./vhp-ruler.fixture.mjs";

const M = 1000000n, dir = fs.mkdtempSync(path.join(os.tmpdir(), "vhp-pmore-"));
process.on("exit", () => fs.rmSync(dir, { recursive: true, force: true }));
const floatMore = (lam, k) => { let p = Math.exp(-lam), c = 0; for (let i = 0; i < k; i++) { c += p; p *= lam / (i + 1); } return 1 - c; };

test("pMoreOf: exact against floating point, within one millionth", () => {
  for (const lam of [100000, 1000000, 2000000, 3500000, 10000000, 25000000, 80000000]) for (const h of [1, 3, 5, 7, 11, 21, 41, 81, 161]) {
    const v = Number(R.pMoreOf(BigInt(lam), BigInt(h))), f = floatMore(lam / 1e6, (h + 1) / 2) * 1e6;
    const want = Math.min(999999, Math.max(1, f));
    assert.ok(Math.abs(v - want) <= 1.5, `λ ${lam / 1e6}, line ${h / 2}: ${v} vs ${want}`);
  }
});

test("pMoreOf: rises with λ, falls with the line; never 0 or 1 when λ > 0", () => {
  let last = 0n;
  for (let lam = 0n; lam <= 30n * M; lam += 250000n) { const v = R.pMoreOf(lam, 11n); assert.ok(v >= last, `λ ${lam}`); last = v; if (lam > 0n) assert.ok(v >= 1n && v <= M - 1n); }
  last = M;
  for (let h = 1n; h <= 101n; h += 2n) { const v = R.pMoreOf(12n * M, h); assert.ok(v <= last, `line ${h}`); last = v; }
  assert.equal(R.pMoreOf(0n, 1n), 0n, "no blocks expected: More can't win");
  assert.equal(R.pMoreOf(M, 1n), 632120n, "λ = 1, line 0.5: 1 − e^−1");
});

test("pMoreOf at the card's own median line stays near even (the line is fair)", () => {
  for (const lam of [2000000n, 5000000n, 10000000n, 40000000n, 200000000n]) {
    const p = Number(R.pMoreOf(lam, R.medianLineHalves(lam)));
    assert.ok(p > 300000 && p < 700000, `λ ${lam}: ${p}`);
  }
});

test("pMoreOf: bad lines and λ are refused; JavaScript and Python give the same millionths", () => {
  assert.throws(() => R.pMoreOf(M, 4n), /odd number/); assert.throws(() => R.pMoreOf(M, 0n), /odd number/); assert.throws(() => R.pMoreOf(-1n, 3n), /λ ≥ 0/);
  const cases = [];
  for (const lam of [0, 1, 150000, 2000000, 3333333, 10000000, 99999999, 400000000]) for (const h of [1, 3, 9, 19, 199, 801]) cases.push([lam, h]);
  const js = cases.map(([l, h]) => R.pMoreOf(BigInt(l), BigInt(h)).toString());
  const f = path.join(dir, "c.json"); fs.writeFileSync(f, JSON.stringify(cases));
  const py = JSON.parse(PY(`print(json.dumps([str(V.p_more_of(l, h)) for l, h in json.load(open(${JSON.stringify(f)}))]))`));
  assert.deepEqual(py, js);
});
