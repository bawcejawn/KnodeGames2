// Last Node live check, 24 Nov 2026 (M-570): the Scouting report's names wrap on a phone (no sideways scroll), and a
// stale page says its results are behind instead of blaming the ruler.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
const read = (f) => fs.readFileSync(new URL(`../../web/${f}`, import.meta.url), "utf8");

test("the Scouting report: one line per node, empty columns hidden, short VHP on phones (owner, 1 Dec D-1081)", () => {
  const css = read("lastnode.css"), js = read("lastnode.js"), html = read("lastnode.html");
  assert.match(css, /\.ln \.hist td\.who a \{[^}]*white-space: nowrap;/);
  assert.match(css, /\.ln-no-hour \.hist \.col-exp, \.ln-no-hour \.hist \.col-luck \{ display: none; \}/);
  assert.match(css.slice(css.lastIndexOf("@media (max-width: 640px)")), /\.ln \.hist \.col-exp, \.ln \.hist \.col-luck \{ display: none; \}/);
  assert.match(js, /\$\("field-box"\)\.classList\.toggle\("ln-no-hour", !\(df && df\.hours && df\.hours\.length\)\)/);
  assert.match(js, /notation: "compact", maximumSignificantDigits: 3/);
  for (const c of ["col-who", "col-vhp", "col-exp", "col-luck", "col-rel"]) assert.ok(html.includes(`class="${c}"`) || html.includes(`class="num ${c}"`), c);
  assert.doesNotMatch(js + html, /hide-sm/);
  assert.match(css, /\.ln-no-rel \.hist \.col-rel \{ display: none; \}/, "an all-empty Last 24 h column is hidden too");
  assert.match(css, /\.ln #board-box td\.mono \{ white-space: nowrap; \}/, "RL3/RL6: leaderboard wallets on one line");
  assert.doesNotMatch(css, /#board-box[^{]*\{[^}]*break-all/);
  assert.doesNotMatch(js + html, /VHP measured in the hour before|measured by the VHP ruler/, "plain words (RL6)");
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
