// M-905 / M-971 (Repo Lens 1): games.yml's last publish line names the held game(s), and still prints when HELD has only
// '!alert' (no file held): under `set -euo pipefail` a bare grep that finds nothing used to stop the step before the line.
// This runs the committed lines themselves.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const NO_BASH = process.platform === "win32" ? "runs bash (the CI runner is Linux)" : false;
function block() {
  const y = fs.readFileSync(".github/workflows/games.yml", "utf8");
  const m = y.match(/\n( *)if grep -qxF '!alert' "\$HELD"; then\n[\s\S]*?\n\1fi\n/);
  assert.ok(m, "the summary block");
  return m[0];
}
function run(lines) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "held-")), held = path.join(d, "held");
  fs.writeFileSync(held, lines.map((l) => l + "\n").join(""));
  return spawnSync("bash", ["-euo", "pipefail", "-c", `HELD="${held}"\n${block()}`], { encoding: "utf8" });
}

test("games.yml summary: names each held game once, in plain names", { skip: NO_BASH }, () => {
  const r = run(["bracket/W005.json", "bracket/board.json", "!alert", "questions/W005", "blockx/W005.json"]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^::error::Who Signs Block X, Producer Bracket, Daily Questions: a file was held/m);
});

test("games.yml summary: HELD with only '!alert' still prints a line (no file held) and fails the run", { skip: NO_BASH }, () => {
  const r = run(["!alert"]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /^::error::No file was held, but a published file needs your check/m, r.stdout + r.stderr);
});
