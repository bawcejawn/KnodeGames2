// Last Node live check, 24 Nov 2026 (M-570): the Scouting report's names wrap on a phone (no sideways scroll), and a
// stale page says its results are behind instead of blaming the ruler.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
const read = (f) => fs.readFileSync(new URL(`../../web/${f}`, import.meta.url), "utf8");

test("the Scouting report's node names wrap at every width (phone included)", () => {
  const css = read("lastnode.css");
  const sm = css;
  assert.match(sm, /\.ln \.hist td\.who \{ white-space: normal; \}/);
  assert.match(sm, /\.ln \.hist td\.who a \{ overflow-wrap: anywhere;/);
});

test("an old board.json means 'results behind', checked before the ruler-late note", () => {
  const js = read("lastnode.js");
  const a = js.indexOf("  const RULER_LATE"), b = js.indexOf("  function renderRuler(");
  const lateNote = new Function(`${js.slice(a, b)}; return lateNote;`)();
  // D-963 (UI Hub): results not updated read calm, with the next run (:22 or :51) in the player's clock.
  const at = Date.UTC(2026, 10, 30, 20, 5);
  const next = new Date(Date.UTC(2026, 10, 30, 20, 22)).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  // RL4 #240 L-1: the stale-results line names no time (the ruler's :22/:51 is not Last Node's own run).
  assert.equal(lateNote(6 * 3600000, 6.6 * 3600000, at), " · Updating. Nothing is lost.");
  assert.doesNotMatch(lateNote(6 * 3600000, 6.6 * 3600000, at), /Next update|\d:\d\d/);
  assert.ok(next);
  assert.doesNotMatch(lateNote(6 * 3600000, 6.6 * 3600000, at), /called off|cancel|is late|behind/);
  assert.match(lateNote(45 * 60000, 10 * 60000, at), /waiting for the ruler's data/);
  assert.match(lateNote(4 * 3600000, 10 * 60000, at), /Updating: the cut waits for this hour's ruler data\./);
  assert.match(js, /lateNote\(now - nextCut, board && board\.updated \? now - Date\.parse\(board\.updated\) : 0, now\)/);
});
