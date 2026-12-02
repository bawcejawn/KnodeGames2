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
  assert.match(lateNote(6 * 3600000, 6.6 * 3600000), /results were last updated about 7 hours ago \(normally every 20 minutes\)\. Nothing is lost/);
  assert.doesNotMatch(lateNote(6 * 3600000, 6.6 * 3600000), /called off|cancel|is late/);
  assert.match(lateNote(45 * 60000, 10 * 60000), /waiting for the ruler's data/);
  assert.match(lateNote(4 * 3600000, 10 * 60000), /data for this hour is late/);
  assert.match(js, /lateNote\(now - nextCut, board && board\.updated \? now - Date\.parse\(board\.updated\) : 0\)/);
});
