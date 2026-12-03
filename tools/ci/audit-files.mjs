// The full test suite's file list, in one place, for the sharded test-audit workflow (Audit-fix, sharding design
// 30 Nov; Repo Lens 1's conditions (a) to (c)).
//   node tools/ci/audit-files.mjs            → every file, one per line (the same globs as `npm run test:audit`)
//   node tools/ci/audit-files.mjs --shard 2/4 → that shard's files: an explicit split, so the guard test checks the
//                                               real lists (condition b), not a copy of Node's own rule
// The globs are read from package.json's test:audit line, so the two can never drift apart.
import fs from "node:fs";
import { pathToFileURL } from "node:url";

export function auditGlobs(pkgText = fs.readFileSync("package.json", "utf8")) {
  const line = JSON.parse(pkgText).scripts["test:audit"];
  const m = /--test\s+(.*)$/.exec(line);
  if (!m) throw new Error("test:audit has no --test file list");
  return m[1].trim().split(/\s+/);
}

export function auditFiles(globs = auditGlobs()) {
  const out = new Set();
  for (const g of globs) for (const f of fs.globSync(g)) out.add(f.split("\\").join("/"));
  return [...out].sort();
}

/** Shard n of k (1-based). Files are dealt in turn, largest first, so the heavy files spread across the shards. */
export function shard(files, n, k) {
  if (!(Number.isInteger(n) && Number.isInteger(k) && k > 0 && n >= 1 && n <= k)) throw new Error(`bad shard ${n}/${k}`);
  const sized = files.map((f) => ({ f, s: fs.statSync(f).size })).sort((a, b) => b.s - a.s || (a.f < b.f ? -1 : 1));
  const loads = Array.from({ length: k }, () => ({ s: 0, files: [] }));
  for (const x of sized) { const t = loads.reduce((m, l) => (l.s < m.s ? l : m), loads[0]); t.s += x.s; t.files.push(x.f); }
  return loads[n - 1].files.sort();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = auditFiles();
  const i = process.argv.indexOf("--shard");
  if (i === -1) { process.stdout.write(files.join("\n") + "\n"); process.exit(0); }
  const [n, k] = String(process.argv[i + 1] || "").split("/").map(Number);
  process.stdout.write(shard(files, n, k).join("\n") + "\n");
}
