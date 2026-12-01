// One shard of the full test suite (test-audit). Repo Lens 1's condition (c): a shard FAILS on any skipped or todo
// test that is not on tests/audit/known-skips.txt, so a missing build or tool that makes tests skip quietly can't pass.
//   node tools/ci/run-shard.mjs 2/4
// It runs the shard's files (tools/ci/audit-files.mjs --shard) with TAP output, shown as it comes, then checks:
// the run passed, at least one test ran, and every skip/todo is known. A known skip that no longer happens is fine.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { auditFiles, shard } from "./audit-files.mjs";

/** Test names reported as skipped or todo in TAP text ("ok 3 - name # SKIP …" / "# TODO …"). */
export function skippedNames(tap) {
  const names = [];
  for (const line of tap.split(/\r?\n/)) {
    const m = /^\s*(?:not )?ok \d+ - (.*?) # (SKIP|TODO)\b/i.exec(line);
    if (m) names.push(m[1].trim());
  }
  return names;
}

export function readKnown(file = "tests/audit/known-skips.txt") {
  return new Set(fs.readFileSync(file, "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [n, k] = String(process.argv[2] || "").split("/").map(Number);
  const files = shard(auditFiles(), n, k);
  if (!files.length) { console.error(`run-shard: shard ${n}/${k} has no files`); process.exit(1); }
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const child = spawn(process.execPath, ["--max-old-space-size=4096", "--import", "tsx", "--test", "--test-reporter=tap", ...files], { stdio: ["ignore", "pipe", "inherit"], env });
  let out = "";
  child.stdout.on("data", (b) => { out += b; process.stdout.write(b); });
  child.on("close", (code) => {
    const tests = Number((out.match(/^# tests (\d+)$/m) ?? [])[1] ?? NaN);
    if (code !== 0) process.exit(code ?? 1);
    if (!(tests > 0)) { console.error(`\nrun-shard: no tests ran in shard ${n}/${k}.`); process.exit(1); }
    const known = readKnown();
    const unknown = skippedNames(out).filter((s) => !known.has(s));
    if (unknown.length) {
      console.error(`\nrun-shard: ${unknown.length} skipped or todo test(s) not on tests/audit/known-skips.txt. A skip is not a pass:\n` + unknown.map((s) => "  - " + s).join("\n"));
      process.exit(1);
    }
    console.log(`run-shard: shard ${n}/${k}: ${files.length} files, ${tests} tests, no unknown skips.`);
  });
}
