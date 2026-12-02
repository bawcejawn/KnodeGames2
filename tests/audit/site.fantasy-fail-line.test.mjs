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
