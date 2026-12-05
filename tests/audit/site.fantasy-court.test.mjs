// Fantasy page: the team sheet is a basketball court (owner's pick, Nov 2026), page only. The court is drawn in CSS
// behind the same five slots; ids, words and the save path are unchanged. Light and dark themes each get their wood.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const h = fs.readFileSync(`${APP}/web/fantasy.html`, "utf8");
const css = fs.readFileSync(`${APP}/web/fantasy.css`, "utf8");
const js = fs.readFileSync(`${APP}/web/fantasy.js`, "utf8");

test("court markup: the lines of a half court behind the same five slots", () => {
  assert.match(h, /<div class="fx-pitch fx-court">\s*<div class="fx-lines" aria-hidden="true"><i class="box"><\/i><i class="three"><\/i><i class="arc"><\/i><i class="backboard"><\/i><i class="rim"><\/i><i class="half"><\/i><i class="circle"><\/i><\/div>\s*<div class="fx-slots" id="fx-slots"><\/div>/);
  // ".board" is the site's leaderboard table class (styles.css): never reuse it for a court line.
  assert.doesNotMatch(h.slice(h.indexOf('class="fx-lines"'), h.indexOf('id="fx-slots"')), /class="board"/);
  for (const id of ["fx-slots", "fx-spent", "fx-budget", "fx-left", "fx-bar", "fx-save", "fx-reset", "fx-check"]) assert.ok(h.includes(`id="${id}"`), id);
  for (const w of ["Salary cap", "Save team", "Undo changes"]) assert.ok(h.includes(w), w);
});

test("court look: wood, chalk and the paint; darker wood in the dark theme (both ways the site sets it)", () => {
  assert.match(css, /--wood: #C98B4E; --wood-2: #B97A40; --wood-3: #D69B5F;/);
  assert.match(css, /\.fx-pitch \{[^}]*repeating-linear-gradient\(90deg, var\(--wood\)/);
  for (const c of ["backboard", "rim", "box", "arc", "three", "half", "circle"]) assert.match(css, new RegExp(`\\.fx-lines \\.${c} \\{`), c);
  assert.doesNotMatch(css, /\.fx-lines \.board\b/);
  assert.match(css, /:root\[data-theme="dark"\] \.fx \{ --wood: #8A5A2F;/);
  assert.match(css, /@media \(prefers-color-scheme: dark\) \{ :root:not\(\[data-theme="light"\]\) \.fx \{ --wood: #8A5A2F;/);
  assert.doesNotMatch(css, /#2F6B4F|#2A6147/, "the old grass is gone");
  assert.match(css, /\.fx-capt \{[^}]*background:/, "the gold \"Captain: double points\" line sits on a dark chip (Repo Lens 4, L-1)");
});

test("players wear sleeveless jerseys; the kit is still built node by node with the same parts", () => {
  assert.match(js, /a basketball jersey \(sleeveless\)/);
  assert.match(js, /class: "body", d: "M19 2h6c1 6 4 9 7 9s6-3 7-9h6c0 7 2 11 6 14v41H13V16c4-3 6-7 6-14Z"/);
  assert.doesNotMatch(js, /M21 3 9 9 2 24l10 5/, "the football shirt is gone");
  const k = js.slice(js.indexOf("function kit("), js.indexOf("const nameCell"));
  assert.doesNotMatch(k, /innerHTML/);
  assert.match(k, /class: "trim"/); assert.match(k, /class: "sleeve"/);
});

// D-957 (owner): plain points words, no multiplier sign. The captain's line says "double points"; scoring is unchanged.
test("captain wording: 'Captain: double points', no multiplier sign anywhere in fantasy.js", () => {
  assert.match(js, /el\("span", \{ class: "fx-capt", text: "Captain: double points" \}\)/);
  assert.match(js, /text: i === 0 \? "double points" : "from the players list"/);
  assert.match(js, /title: "Captain: double points", text: "C"/);
  assert.doesNotMatch(js, /×\s*\d|\bx2\b/i);
});

// DoD-4 (phones 320–380 px): an empty slot's label wraps instead of being cut, and the sheet header is compact.
test("phones: empty-slot labels wrap; the sheet header is compact at 380 px and below", () => {
  const m = css.slice(css.indexOf("@media (max-width: 380px) {"));
  assert.ok(m.length > 30, "the 380 px block exists");
  assert.match(m, /\.fx-open \.who \{ white-space: normal; overflow: visible; text-overflow: clip;/);
  assert.match(m, /\.fx-sheet h2 \{ font-size: 17px; \}/);
});

// Fantasy page part 2 (M-1035): "Share my team" shares the saved team as text (no picture, no new script, no new host).
test("Share my team: one hidden line in the sheet, navigator.share with a copy fallback, plain words", () => {
  const h = fs.readFileSync(`${APP}/web/fantasy.html`, "utf8"), js = fs.readFileSync(`${APP}/web/fantasy.js`, "utf8");
  assert.match(h, /<p class="fx-share" id="fx-share-line" hidden><button type="button" class="fx-ghost" id="fx-share">Share my team<\/button> <span id="fx-share-msg" role="status"><\/span><\/p>/);
  assert.match(js, /function shareText\(\) \{\n    const team = mine\.saved \|\| mine\.inForce;\n    if \(!me\(\) \|\| !team \|\| !team\.length\) return "";/);
  assert.match(js, /navigator\.share\(\{ title: "My Fantasy Producers team", text \}\)/);
  assert.match(js, /navigator\.clipboard\.writeText\(text\)/);
  assert.match(js, /\$\("fx-share"\)\.addEventListener\("click", shareTeam\);/);
  const said = js.slice(js.indexOf("function shareText"), js.indexOf("function renderShare"));
  assert.doesNotMatch(said, /\b(bet|odds|wager|payout|pot|gambl)\b|×/i);
});

// D-1048: the review-day line no longer says "paid from Monday" (rewards are collected once the week is final, by Thursday).
test("Fantasy page: D-1048 review-day words, in both places", () => {
  const h = fs.readFileSync(`${APP}/web/fantasy.html`, "utf8");
  const line = "Sunday is review day: results are checked, and rewards can be collected once the week's results are final (by Thursday).";
  assert.equal(h.split(line).length - 1, 2, "Which days count? + The week");
  assert.doesNotMatch(h, /checked and paid from Monday/);
});

// Live ranking (kit B2 liveBoard): the page reads live.json for "your rank so far" and the rival race, this week only.
test("Fantasy page reads live.json for this week's rank so far (one ranking; boards split when the week is final)", () => {
  const js = fs.readFileSync(`${APP}/web/fantasy.js`, "utf8");
  assert.match(js, /get\("live\.json"\)/);
  assert.match(js, /const liveNow = \(wNow\) => \(files\.live && files\.live\.live && files\.live\.live\.week === wNow \? files\.live\.live : null\);/);
  assert.match(js, /\$\("you-rank"\)\.textContent = row \? `#\$\{row\.place\} of \$\{liveNow\(wNow\)\.rows\.length\} so far` : "–";/);
  assert.match(js, /const ptsOf = \(a\) => \{ const r = rowNow\(wNow, a\); return r \? r\.pts : 0; \};/);
  assert.match(js, /return \{ week: b && !b\.final \? week : null, lastWeek: b && b\.final \? week : null, allTime \};/, "the league's week tab still comes from board.json only");
});

// IDEAS #3 "Fill my five": one tap fills a valid team (math.js suggestTeam), only when any five may be saved.
test("Fill my five: hidden button, shown only on a free-change day, fills the draft (never saves)", () => {
  const h = fs.readFileSync(`${APP}/web/fantasy.html`, "utf8"), js = fs.readFileSync(`${APP}/web/fantasy.js`, "utf8");
  assert.match(h, /<p class="fx-fill" id="fx-fill-line" hidden><button type="button" class="fx-ghost" id="fx-fill">Fill my five for me<\/button>/);
  assert.match(js, /if \(fill\) fill\.hidden = !l \|\| !me\(\) \|\| !\(mine\.monday \|\| !mine\.inForce\) \|\| !F\.suggestTeam\(l\);/);
  assert.match(js, /\$\("fx-fill"\)\.addEventListener\("click", \(\) => \{ const t = F\.suggestTeam\(listOf\(mine\.tw\)\); if \(t\) \{ draft = t; render\(\); \} \}\);/);
  const handler = js.slice(js.indexOf('$("fx-fill").addEventListener'), js.indexOf('$("fx-fill").addEventListener') + 160);
  assert.doesNotMatch(handler, /send|save\(/i, "fills the draft only; Save stays the player's tap");
});
