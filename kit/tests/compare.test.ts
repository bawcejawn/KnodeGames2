// KIT-MIGRATION-PLAN §3: the replay/shadow compare (kit/testing/compare.ts, tools/kit-compare.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { compareFolders, compareFile, firstDiff, alertLines, loadHook, listFiles } from "../testing/compare.ts";

const dir = (files: Record<string, unknown>) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "kit-cmp-"));
  for (const [f, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), typeof v === "string" ? v : JSON.stringify(v)); }
  return d;
};

test("the same files are the same; a hidden folder is ignored", () => {
  const live = dir({ "W007.json": { a: 1 }, "vault/W007.json": { x: [1, 2] }, ".fetched/x.json": "{}" });
  const kit = dir({ "W007.json": { a: 1 }, "vault/W007.json": { x: [1, 2] } });
  const r = compareFolders("g", live, kit);
  assert.equal(r.same, true);
  assert.equal(r.files, 2);
  assert.deepEqual(listFiles(live), ["W007.json", "vault/W007.json"]);
});

test("byte for byte by default: a changed value names the file and the path", () => {
  const r = compareFolders("g", dir({ "W007.json": { rows: [{ a: "x", pts: 3 }] } }), dir({ "W007.json": { rows: [{ a: "x", pts: 4 }] } }));
  assert.equal(r.same, false);
  assert.deepEqual(r.diffs, [{ file: "W007.json", line: "W007.json: .rows[0].pts live 3 | kit 4" }]);
  assert.deepEqual(alertLines(r), ["g: W007.json: .rows[0].pts live 3 | kit 4"]);
});

test("same JSON with different spacing still counts as a difference by default (byte for byte)", () => {
  assert.deepEqual(compareFile('{"a":1}', '{ "a": 1 }', "W001.json"), ["W001.json: same JSON, different bytes (spacing or key order)"]);
  assert.equal(firstDiff({ a: 1, b: 2 }, { b: 2, a: 1 }), "(top) key order differs");
});

test("a file on one side only is a difference", () => {
  const r = compareFolders("g", dir({ "W007.json": {}, "W008.json": {} }), dir({ "W007.json": {}, "W009.json": {} }));
  assert.deepEqual([r.onlyLive, r.onlyKit, r.same], [["W008.json"], ["W009.json"], false]);
});

test("the game's hook decides field by field, and only its files are compared", () => {
  const hook = { files: /^W\d{3}\.json$/, compare: (a: any, b: any, name: string) => (a.pts === b.pts ? [] : [`${name} pts ${a.pts} vs ${b.pts}`]) };
  const live = dir({ "W007.json": { pts: 3, at: "10:00" }, "board.json": { x: 1 } });
  const kit = dir({ "W007.json": { pts: 3, at: "10:07" }, "board.json": { x: 2 } });
  assert.equal(compareFolders("g", live, kit, hook).same, true);
  const r = compareFolders("g", live, dir({ "W007.json": { pts: 4 } }), hook);
  assert.deepEqual(r.diffs.map((d) => d.line), ["W007.json pts 3 vs 4"]);
});

test("agreed differences (from the switch PR) are listed apart and do not fail the compare", () => {
  const live = dir({ "W007.json": { v: 1 }, "old-only.json": {} }), kit = dir({ "W007.json": { v: 2 } });
  const r = compareFolders("g", live, kit, {}, ["/\\.v live 1 \\| kit 2/", "old-only.json: only in live"]);
  assert.equal(r.same, true);
  assert.equal(r.agreed.length, 2);
  assert.equal(compareFolders("g", live, kit, {}, ["something else"]).same, false);
});

test("loadHook refuses odd names and returns {} when the game has no hook", async () => {
  await assert.rejects(loadHook("../x"), /bad game name/);
  assert.deepEqual(await loadHook("no-such-game"), {});
});

test("the command line: exit 0 when same, 1 with differences, and a JSON report", () => {
  const live = dir({ "W007.json": { a: 1 } }), report = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kit-rep-")), "r.json");
  const run = (kit: string, ...extra: string[]) => spawnSync(process.execPath, ["--import", "tsx", "tools/kit-compare.mjs", "no-such-game", live, kit, ...extra], { encoding: "utf8" });
  assert.equal(run(dir({ "W007.json": { a: 1 } })).status, 0);
  const bad = run(dir({ "W007.json": { a: 2 } }), "--report", report);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /no-such-game: W007\.json: \.a live 1 \| kit 2/);
  assert.equal(JSON.parse(fs.readFileSync(report, "utf8")).diffs.length, 1);
  assert.equal(spawnSync(process.execPath, ["--import", "tsx", "tools/kit-compare.mjs", "g"], { encoding: "utf8" }).status, 2);
});

test("RL1 (#274) --final-only: a week final in live that the kit never finalised is a difference; the newest and pre-shadow weeks are not", () => {
  const live = dir({ "W004.json": { state: "final" }, "W005.json": { state: "final", r: 1 }, "W006.json": { state: "final", r: 2 }, "W007.json": { state: "final", r: 3 }, "W008.json": { state: "final", r: 4 } });
  const kit = dir({ "W005.json": { state: "final", r: 1 }, "W006.json": { state: "open", r: 2 }, "W008.json": { state: "final", r: 4 } });
  const r = compareFolders("g", live, kit, {}, [], { finalOnly: true });
  assert.equal(r.same, false);
  assert.deepEqual(r.diffs.map((d) => d.line).sort(), ["W006.json: final in live, not final in the kit", "W007.json: final in live, not final in the kit"]);
  assert.deepEqual(r.notComparable, ["W004.json"], "before the kit's first week: not comparable");
  assert.equal(r.files, 2, "W005 and W008 compared");
});
