// Fantasy page: when the game's files can't be read, only the "Couldn't load" line shows (RL6 blank-screens audit,
// item 7, Wed 2 Dec 2026). "Teams open when the Picks games are live" is only for Picks games that aren't set up.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const js = fs.readFileSync(`${APP}/web/fantasy.js`, "utf8"), css = fs.readFileSync(`${APP}/web/fantasy.css`, "utf8");

test("a failed read hides the 'Teams open…' wording and the Your move box; only the failure line shows", () => {
  assert.match(js, /let depFailed = false, filesFailed = false;/);
  assert.match(js, /catch \(e\) \{ depFailed = failedRead\(e\); \/\* else: not live yet \*\/ \}/);
  assert.match(js, /filesFailed = failedRead\(boardErr\);/);
  assert.match(js, /if \(!picks && \(depFailed \|\| filesFailed\)\) \{ \$\("fx-next"\)\.replaceChildren\(\); \$\("fx-next"\)\.hidden = true; return; \}/);
  assert.match(js, /try \{ await setupNet\(\); \} catch \{ depFailed = true; say\("Couldn't load the game settings\."\); \}/);
  assert.match(js, /if \(!depFailed && !filesFailed\) say\(!PICKS \? "Teams open when the Knode Games Picks games are live\./);
  assert.match(css, /\.fx-next\[hidden\] \{ display: none; \}/);
});

// Bot review (owner, Wed 2 Dec 4:05 PM) bug 4: an empty team said "2 changes: 1 too many".
test("an empty or part-filled team counts only producers brought in, never '2 changes' for empty slots", () => {
  assert.match(js, /: Math\.min\(2, draft\.filter\(\(a\) => !mine\.inForce\.includes\(a\)\)\.length\);/);
  assert.doesNotMatch(js, /Math\.min\(2, F\.TEAM - draft\.filter\(\(a\) => mine\.inForce\.includes\(a\)\)\.length\)/);
  // The same count, run on examples: empty, two kept, one new in four, two new in four.
  const inForce = ["A", "B", "C", "D", "E"];
  const n = (draft) => Math.min(2, draft.filter((a) => !inForce.includes(a)).length);
  assert.equal(n([]), 0);
  assert.equal(n(["A", "B"]), 0);
  assert.equal(n(["A", "B", "C", "X"]), 1);
  assert.equal(n(["A", "B", "X", "Y"]), 2);
});
