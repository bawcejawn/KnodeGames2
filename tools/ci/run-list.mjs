// Runs the test files named in a list file (one path per line; "#" lines and blank lines are skipped).
// Used by `npm test` with tests/fast-list.txt (D-1022, D-1031), so parallel PRs add a line at the end
// instead of editing one long package.json line. Fails before running anything if a listed file is
// missing, a line repeats, or the list is empty.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

export function readList(file) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const errors = [];
  const seen = new Set();
  for (const l of lines) {
    if (seen.has(l)) errors.push(`listed twice: ${l}`);
    seen.add(l);
    if (!fs.existsSync(l)) errors.push(`missing file: ${l}`);
  }
  if (!lines.length) errors.push(`no test files in ${file}`);
  return { files: lines, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (!file) { console.error("usage: node tools/ci/run-list.mjs <list file>"); process.exit(2); }
  const { files, errors } = readList(file);
  if (errors.length) { for (const e of errors) console.error(`run-list: ${e}`); process.exit(1); }
  const r = spawnSync(process.execPath, ["--import", "tsx", "--test", ...files], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}
