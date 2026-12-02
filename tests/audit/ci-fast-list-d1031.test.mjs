// D-1022 / D-1031: npm test reads tests/fast-list.txt (one file per line), so parallel PRs stop clashing on one
// long package.json line. The runner refuses a missing file, a repeated line or an empty list.
import { test } from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { spawnSync } from "node:child_process";
import { readList } from "../../tools/ci/run-list.mjs";

test("npm test runs the list, and the list is clean", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.scripts.test, "node tools/ci/run-list.mjs tests/fast-list.txt");
  const { files, errors } = readList("tests/fast-list.txt");
  assert.deepEqual(errors, []);
  assert.ok(files.length >= 60, "the list was not cut down");
  for (const f of ["tests/audit/site.ci-deps.test.mjs", "questions/resolver.test.ts", "tests/audit/ci-fast-list-d1031.test.mjs"]) assert.ok(files.includes(f), `${f} is listed`);
});

test("the runner fails on a missing file, a repeated line or an empty list, before running anything", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fastlist-"));
  const run = (body) => { const f = path.join(dir, "l.txt"); fs.writeFileSync(f, body); return spawnSync(process.execPath, ["tools/ci/run-list.mjs", f], { encoding: "utf8" }); };
  let r = run("tests/audit/no-such-file.test.mjs\n"); assert.equal(r.status, 1); assert.match(r.stderr, /missing file/);
  r = run("tests/audit/ci-fast-list-d1031.test.mjs\ntests/audit/ci-fast-list-d1031.test.mjs\n"); assert.equal(r.status, 1); assert.match(r.stderr, /listed twice/);
  r = run("# only a comment\n\n"); assert.equal(r.status, 1); assert.match(r.stderr, /no test files/);
});
