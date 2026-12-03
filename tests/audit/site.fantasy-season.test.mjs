// Fantasy page, "My week": the season so far line (IDEAS #7, Wed 2 Dec 2026). Page only, from alltime.json (already loaded).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const h = fs.readFileSync(`${APP}/web/fantasy.html`, "utf8");
const js = fs.readFileSync(`${APP}/web/fantasy.js`, "utf8");

test("Season so far: a hidden line in My week, filled from alltime.json only, no new file or host", () => {
  assert.match(h, /<p class="note" id="week-note"><\/p>\n {10}<p class="fx-season" id="fx-season" hidden><\/p>/);
  const fn = js.slice(js.indexOf("function renderSeason()"), js.indexOf("function renderWeek()"));
  assert.match(fn, /const box = \$\("fx-season"\), at = files\.alltime;/);
  assert.match(fn, /if \(!rows\.length\) \{ box\.hidden = true; return; \}/);
  assert.match(fn, /fmt\(pts\(me_\.pts\), 2\)/, "hundredths shown as points with 2 decimals");
  assert.doesNotMatch(fn, /fetch|get\(|innerHTML/, "no new request; text only");
  assert.doesNotMatch(fn, /\b(bet|odds|wager|payout|pot|prize)\b|×/i);
  assert.match(js, /function renderWeek\(\) \{\n    renderSeason\(\);/);
});
