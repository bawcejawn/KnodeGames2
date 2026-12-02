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

// Golf (#274, TO-ARCH-274-GOLF-FINAL): files that mark "final" their own way, and no vacuous pass in the shadow.
const golfWeek = (strokes: number, final = true) => ({ week: 7, final, cards: [{ who: "1abc", strokes }] });
const golfHook = { files: /^(W\d{3}|board|index)\.json$/, isFinal: (j: any, name: string) => /^W\d{3}\.json$/.test(name) && j?.final === true };

test("finalOnly: a hook's isFinal decides what is final; a planted one-stroke error is found", () => {
  const live = dir({ "W007.json": golfWeek(70), "W008.json": golfWeek(10, false), "index.json": { weeks: [7, 8] } });
  const same = dir({ "W007.json": golfWeek(70), "W008.json": golfWeek(12, false), "index.json": { weeks: [7, 8] } });
  const r = compareFolders("golf", live, same, golfHook, [], { finalOnly: true });
  assert.equal(r.files, 1, "W007 compared");
  assert.deepEqual(r.notComparable.sort(), ["W008.json", "index.json"]);
  assert.equal(r.same, true);
  const bad = dir({ "W007.json": golfWeek(71), "W008.json": golfWeek(12, false), "index.json": { weeks: [7, 8] } });
  const r2 = compareFolders("golf", live, bad, golfHook, [], { finalOnly: true });
  assert.equal(r2.diffs.length, 1);
  assert.equal(r2.same, false);
});

test("finalOnly: comparing nothing is not 'the same' (no silent pass); two empty folders still are", () => {
  const live = dir({ "W007.json": golfWeek(70), "W008.json": golfWeek(10, false) }), kit = dir({ "W007.json": golfWeek(71), "W008.json": golfWeek(10, false) });
  const r = compareFolders("golf", live, kit, { files: golfHook.files }, [], { finalOnly: true });
  assert.equal(r.files, 0, "without the hook's isFinal nothing is final");
  assert.equal(r.same, false, "0 files compared: fails");
  assert.equal(compareFolders("x", dir({}), dir({}), {}, [], { finalOnly: true }).same, true);
  assert.equal(compareFolders("golf", live, kit, { files: golfHook.files }, [], {}).same, false, "the normal compare is unchanged");
});

test("RL1 (#274) finalOnly: a game's first shadow week (the kit has only its current week) compares nothing and passes", () => {
  const live = dir({ "W005.json": { state: "final" }, "W006.json": { state: "final" }, "W007.json": { state: "open" } });
  const kit = dir({ "W007.json": { state: "open" } });
  const r = compareFolders("g", live, kit, {}, [], { finalOnly: true });
  assert.equal(r.files, 0);
  assert.equal(r.same, true, "first shadow week: nothing final on both sides yet, not a failure");
  const kit2 = dir({ "W006.json": { state: "open" }, "W007.json": { state: "open" } });
  assert.equal(compareFolders("g", live, kit2, {}, [], { finalOnly: true }).same, false, "a week both hold has ended: 0 compared fails");
});

test("loadHook passes a game's isFinal through", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-hook-"));
  fs.mkdirSync(path.join(root, "games", "g"), { recursive: true });
  fs.writeFileSync(path.join(root, "games", "g", "compare.ts"), "export const isFinal = (j, n) => n === 'W001.json' && j.final === true;\n");
  const h = await loadHook("g", root);
  assert.equal(typeof h.isFinal, "function");
  assert.equal(h.isFinal!({ final: true }, "W001.json"), true);
});
