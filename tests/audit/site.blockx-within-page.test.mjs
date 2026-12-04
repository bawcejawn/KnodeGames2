// D-1099 (owner 2 Dec 2:10 PM): Block X Within 5 / Within 10 on the page. The choice "Exact · Within 5 · Within 10" shows
// only once the recorder's index.json says Within is on, for targets at or after its start block, on the hourly game.
// Each kind is its own Picks game (12, 18, 19: the same rounds), with its own picks, daily count and "Send my picks" list.
// In a shadow week the page says the picks are not counted yet.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const APP = path.resolve(process.env.APP || ".");
const js = fs.readFileSync(path.join(APP, "web/blockx.js"), "utf8"), css = fs.readFileSync(path.join(APP, "web/blockx.css"), "utf8");

test("every Picks call uses the chosen kind's game; only get_game keeps this game's id", () => {
  assert.match(js, /const WITHIN_GAME = \{ 5: 18, 10: 19 \};/);
  assert.match(js, /const pickGame = \(\) => \(pickKind \? WITHIN_GAME\[pickKind\] : G\.GAME_ID\);/);
  assert.equal((js.match(/game: G\.GAME_ID/g) || []).length, 1, "only get_game reads the page's own game");
  assert.match(js, /functions\.pick\(\{ player: who, game: pickGame\(\),/);
  const lm = js.slice(js.indexOf("async function loadMine() {"), js.indexOf("// ── the stage"));
  assert.match(lm, /const who = me\(\), k = pickKind, g = pickGame\(\), mine = new Map\(\);/);
  assert.match(lm, /functions\.get_pick\(\{ game: g,/); assert.match(lm, /functions\.get_usage\(\{ game: g,/);
});
test("the choice shows only while Within is on (index.json), on the hourly game, for targets at or after the start", () => {
  assert.match(js, /const withinOpen = \(r\) => G\.GAME_ID === X\.MAINNET_HOURLY\.id && withinIdx\.from !== null && G\.target\(r\) >= withinIdx\.from;/);
  const fn = js.slice(js.indexOf("function renderKinds() {"), js.indexOf("function setKind(k) {"));
  assert.match(fn, /const any = offer\(\)\.some\(withinOpen\);\n\s+if \(!any\) \{ if \(pickKind\) setKind\(0\); box\.hidden = true;/, "off: no choice, back to Exact");
  assert.match(fn, /tab\(0, "Exact"\), tab\(5, "Within 5"\), tab\(10, "Within 10"\)/);
  assert.match(fn, /"aria-pressed": String\(pickKind === k\)/);
  assert.match(js, /const wf = ix && Number\.isSafeInteger\(ix\.withinFrom\) && ix\.withinFrom > 0 \? ix\.withinFrom : null;/, "a bad index value keeps it off");
});
test("a shadow week says the Within picks are not counted yet", () => {
  assert.match(js, /const withinShadow = \(r\) => withinIdx\.count === null \|\| M\.weekOf\(about\(G\.target\(r\)\)\) < withinIdx\.count;/);
  assert.match(js, /`Shadow week: not counted yet\. You see your result, but Within picks join the board \$\{withinIdx\.count === null \? "once it opens" : `from week \$\{withinIdx\.count\}`\}\.`/);
  assert.match(js, /`Within \$\{pickKind\}: right if your producer signs the target block or any of the next \$\{pickKind - 1\}\. A smaller producer is worth more\.`/);
});
test("each kind has its own Send my picks list; switching reloads that game's picks and count", () => {
  assert.match(js, /const queues = \{ 0: new Map\(\), 5: new Map\(\), 10: new Map\(\) \};/);
  const fn = js.slice(js.indexOf("function setKind(k) {"), js.indexOf("let showAll"));
  assert.match(fn, /pickKind = k; queue = queues\[k\]; stepRound = null; showAll = false;\n\s+loadMine\(\);/);
  assert.match(js, /const offerK = \(\) => \(pickKind \? offer\(\)\.filter\(withinOpen\) : offer\(\)\);/);
  assert.match(js, /const who = me\(\), rounds = offerK\(\),/);
  assert.match(js, /pickKind \? null : el\("span", \{ class: "bx-mult"/, "no exact-pick points on a Within chip");
});
test("the tabs are 44 px touch targets in site colours", () => {
  assert.match(css, /\.bx-kind \{ min-height: 44px;[^}]*var\(--line\)[^}]*var\(--surface\)/);
});

// RL4 C-1 / C-2 (Thu 3 Dec 1:36 AM): Within confirm words never show the exact game's points; a load that finishes after a
// tab switch writes nothing (no other game's picks shown as "Yours").
test("Within confirm boxes say the Within rule, not the exact points; a stale load after a tab switch is dropped", () => {
  assert.match(js, /pickKind \? ` · Within \$\{pickKind\}: right if \$\{nameOf\(a\)\} signs it or one of the next \$\{pickKind - 1\} blocks` : ` · \$\{multText\(mult\)\} if right`/);
  assert.match(js, /pickKind \? `Within \$\{pickKind\}: right if \$\{nameOf\(producer\)\} signs block \$\{fmt\(h\)\} or one of the next \$\{pickKind - 1\}\.` : `\$\{fmt\(mult, 2\)\} points if right\.`/);
  const lm = js.slice(js.indexOf("async function loadMine() {"), js.indexOf("// ── the stage"));
  assert.ok(lm.indexOf("if (k !== pickKind) return;") > lm.indexOf("await") && lm.indexOf("if (k !== pickKind) return;") < lm.indexOf("myPicks = mine; usage = use;"));
  assert.doesNotMatch(lm.slice(0, lm.indexOf("if (k !== pickKind) return;")), /myPicks\.set\(/);
});
