// Sharded test-audit (Audit-fix design, 30 Nov; Repo Lens 1's conditions a to c): every file runs in exactly one
// shard, the required check is still named test-audit and can only be green when every shard succeeded, and a shard
// fails on a skip that is not known.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import YAML from "yaml";
import { auditFiles, auditGlobs, shard } from "../../tools/ci/audit-files.mjs";
import { skippedNames, readKnown, verdict } from "../../tools/ci/run-shard.mjs";

test("the 4 shards are disjoint and together are exactly the files npm run test:audit runs (condition b)", () => {
  const all = auditFiles();
  assert.ok(all.length > 400, `the whole suite (${all.length} files)`);
  const parts = [1, 2, 3, 4].map((n) => shard(all, n, 4));
  const seen = new Set();
  for (const p of parts) { assert.ok(p.length > 50, "each shard has a fair share"); for (const f of p) { assert.ok(!seen.has(f), `${f} is in one shard only`); seen.add(f); } }
  assert.deepEqual([...seen].sort(), all);
  assert.deepEqual(shard(all, 2, 4), shard([...all].reverse(), 2, 4), "the split does not depend on the order");
  assert.throws(() => shard(all, 5, 4));
  // the list comes from package.json's own test:audit line, so the two cannot drift
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  for (const g of auditGlobs()) assert.ok(pkg.scripts["test:audit"].includes(g));
});

test("the workflow: 4 shards, and the required test-audit job is green only when every shard succeeded (condition a)", () => {
  const wf = YAML.parse(fs.readFileSync(".github/workflows/test-audit.yml", "utf8"));
  assert.deepEqual(wf.permissions, { contents: "read" });
  assert.deepEqual(wf.jobs.shard.strategy.matrix.shard, [1, 2, 3, 4]);
  assert.equal(wf.jobs.shard.strategy["fail-fast"], false);
  assert.match(wf.jobs.shard.steps.at(-1).run, /^node tools\/ci\/run-shard\.mjs \$\{\{ matrix\.shard \}\}\/4$/);
  const last = wf.jobs["test-audit"];
  assert.ok(last, "the required check keeps its name");
  assert.equal(last.needs, "shard"); assert.equal(last.if, "always()", "runs even when a shard fails, so it reports red");
  assert.match(last.steps[0].env.RESULT, /needs\.shard\.result/);
  assert.match(last.steps[0].run, /"\$RESULT" != "success" \]; then .*exit 1/);
  assert.ok(!JSON.stringify(wf).includes("secrets."), "no secrets");
});

test("a shard fails on an unknown skip or todo (condition c)", () => {
  const tap = ["ok 1 - plain", "ok 2 - quiet one # SKIP contracts/vault/build/sim/contract.wasm missing", "not ok 3 - later # TODO owner decision", "ok 4 - a # not a skip"].join("\n");
  assert.deepEqual(skippedNames(tap), ["quiet one", "later"]);
  const known = readKnown();
  assert.ok(known.size >= 1 && ![...known].some((k) => /contract\.wasm|missing/.test(k)), "no 'build missing' skip is excused");
});

test("the shard verdict: an unknown skip, no tests or a failure all fail; a known skip passes (condition c, RL1)", () => {
  const tap = "ok 1 - ghost # SKIP x\nok 2 - real\n# tests 2";
  assert.equal(verdict(0, tap, new Set()).exit, 1);
  assert.deepEqual(verdict(0, tap, new Set()).unknown, ["ghost"]);
  assert.equal(verdict(0, tap, new Set(["ghost"])).exit, 0);
  assert.equal(verdict(0, "# tests 0", new Set()).exit, 1);
  assert.equal(verdict(1, tap, new Set(["ghost"])).exit, 1);
  assert.equal(verdict(null, tap, new Set(["ghost"])).exit, 1, "a killed run fails");
});

test("the pbjs helpers are installed in the shard job, so their real skip runs", () => {
  const wf = YAML.parse(fs.readFileSync(".github/workflows/test-audit.yml", "utf8"));
  assert.ok(wf.jobs.shard.steps.some((s) => s.run === "npm ci --ignore-scripts --prefix tools/pbjs-helpers --no-audit --no-fund"));
  assert.ok(!readKnown().has("install.cjs fails closed when protobufjs needs a helper that is not pinned"));
});
