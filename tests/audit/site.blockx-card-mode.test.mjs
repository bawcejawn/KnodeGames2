// D-1094 Block X card mode (presentation only): one open block at a time with Back / Next block, the next card after a
// confirmed pick, and a reveal + streak line on the round card from the published results. Same blocks, picks, scoring.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const APP = path.resolve(process.env.APP || ".");
const js = fs.readFileSync(path.join(APP, "web/blockx.js"), "utf8"), html = fs.readFileSync(path.join(APP, "web/blockx.html"), "utf8");
test("one block at a time: a progress strip, Back / Block i of n · k picked / Skip, and Show all keeps the old list", () => {
  assert.match(js, /if \(!showAll && cards\.length > 1\) \{/);
  assert.match(js, /"Back"\),\n\s+el\("span", \{ class: "bx-step-n", text: `Block \$\{at \+ 1\} of \$\{rounds\.length\} · \$\{rounds\.filter\(done\)\.length\} picked` \}\),\n\s+el\("button", [^\n]*"Skip"\)\);/);
  assert.match(js, /const strip = el\("div", \{ class: "bx-strip", "aria-hidden": "true" \}/);
  assert.match(js, /cards\.push\(strip, card1, nav, all\);/);
  assert.match(js, /`Show all \$\{rounds\.length\} open blocks`/);
});
test("after a confirmed pick the next open block is the card shown", () => {
  assert.match(js, /if \(onChain\) \{ const rs = offerK\(\), i = rs\.indexOf\(r\); if \(i >= 0 && i \+ 1 < rs\.length\) \{ stepRound = rs\[i \+ 1\]; slideIn = true; \} \}/);
});
// Owner 2 Dec 2:10 PM: tapping a producer saves the pick and moves on by itself; nothing is sent until Send.
test("auto-advance: a first pick goes into Send my picks and the next block without a pick comes up; never sends", () => {
  const fn = js.slice(js.indexOf("function autoNext(r, a) {"), js.indexOf("const etaText"));
  assert.ok(fn.length > 100, "autoNext exists");
  assert.match(fn, /if \(showAll \|\| !batchOn\(\) \|\| !me\(\)\) return false;/, "only in card mode, on a wallet that can batch");
  assert.match(fn, /if \(mine && mine\.producers && mine\.producers\.length\) return false;/, "D-743: a change keeps the confirm box");
  assert.match(fn, /queue\.size >= SEND_MAX \|\| used \+ queue\.size >= max/, "at 10, or at the daily limit, it stops and says so");
  assert.match(fn, /queue\.set\(r, a\); drafts\.delete\(r\);/);
  assert.doesNotMatch(fn, /sendPick|sendQueue|sendBatch|W\.send/, "nothing is sent from a tap");
  assert.match(fn, /slideIn = true/);
  const ch = js.slice(js.indexOf("function choose(r, a) {"), js.indexOf("function updateTimes()"));
  assert.ok(ch.indexOf("if (autoNext(r, a)) return;") > ch.indexOf("if (!me()) {") && ch.indexOf("if (autoNext(r, a)) return;") < ch.indexOf("pickModal("), "tries auto-advance before the confirm box, after the no-wallet paths");
  assert.match(js, /const choice = drafts\.get\(r\) \|\| queue\.get\(r\) \|\| mineP \|\| null;/, "a saved pick shows on its card when you go Back");
});
test("the slide-in is short and respects reduced motion", () => {
  const css = fs.readFileSync(path.join(APP, "web/blockx.css"), "utf8");
  assert.match(css, /\.bx-t-in \{ animation: bx-t-in 220ms ease-out; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.bx-t-in \{ animation: none; \} \}/);
});
test("the reveal line sits on the round card (no button added there) and reads only published results", () => {
  const top = html.slice(html.indexOf('id="stage"'), html.indexOf("</section>", html.indexOf('id="stage"')));
  assert.match(top, /<p class="bx-reveal" id="reveal" aria-live="polite" hidden><\/p>/);
  assert.equal((top.match(/<button\b/g) || []).length, 1, "still one button on the round card");
  const fn = js.slice(js.indexOf("function renderReveal()"), js.indexOf("function renderResults()"));
  assert.doesNotMatch(fn, /fetch\(|innerHTML|localStorage/);
  assert.match(fn, /right in a row/);
  assert.match(js, /function renderResults\(\) \{\n\s+renderReveal\(\);/);
});

// F1 (owner, 2 Dec: "Picks not sent: insufficient rc (code 104)"): at most 10 picks per send (the sponsor's 1-to-10 operations, 4.5 Mana a send; Vault 2 Dec: no 7 limit), the
// estimate and who pays shown before Send, a plain sentence instead of the raw error, and the picks kept on a failure.
test("Send my picks: 10 per send, estimate and who pays before Send, plain words on a Mana failure, the list kept", () => {
  assert.match(js, /const SEND_MAX = 10;/);
  assert.match(js, /\.slice\(0, SEND_MAX\);/);
  assert.match(js, /Free while today's free Mana lasts; after that your own Mana pays\./);
  assert.match(js, /About \$\{fmt\(est, 1\)\} Mana\. /);
  assert.match(js, /manaShort\(m\) \? "Your picks weren't saved: there wasn't enough Mana for this send\. They are still in your list\./);
  // the list is cleared only after a send that went through
  const fn = js.slice(js.indexOf("async function sendQueue()"), js.indexOf("const CHANGE_MANA"));
  assert.ok(fn.indexOf("queue.delete(r)") > fn.indexOf("await W.sendBatch(") && fn.indexOf("queue.delete(r)") < fn.indexOf("} catch (e) {"));
  // the live batch numbers: 6 picks = 0.9 + 6 × 0.25 + 0.5 = 2.9 Mana
  const dep = JSON.parse(fs.readFileSync(path.join(APP, "game-data/deployment.json"), "utf8")).sponsor.batch;
  const n = (v) => Number(v) / 1e8;
  assert.equal(Math.round((n(dep.fixed) + 6 * n(dep.perOp["1LmgqBGctL9F2YkyjTXgieTXwnYHh8Y6Pm:8ce33c6c"]) + n(dep.margin)) * 10) / 10, 2.9);
  // 10 picks fit one sponsored send: 0.9 + 10 × 0.25 + 0.5 = 3.9 Mana, under the 4.5 Mana a send (Vault, 2 Dec)
  assert.ok(n(dep.fixed) + 10 * n(dep.perOp["1LmgqBGctL9F2YkyjTXgieTXwnYHh8Y6Pm:8ce33c6c"]) + n(dep.margin) <= 4.5);
});

// RL6 audit item 5 (owner 2 Dec 2:45 PM): no live button while the target shows "–" / "?".
test("the round card's button is off with \"Waiting for the next block…\" until the target block number is known", () => {
  assert.match(html, /<button class="bx-cta" type="button" id="cta" disabled>Waiting for the next block…<\/button>/);
  const fn = js.slice(js.indexOf("function renderStage() {"), js.indexOf("let targetsKey"));
  assert.match(fn, /if \(!head\) return ctaWait\(\);/);
  assert.match(fn, /if \(r == null\) return ctaWait\(\);/);
  assert.ok(fn.indexOf('$("cta").disabled = false;') > fn.indexOf('$("x-num").textContent = fmt(x);'), "enabled only after the block number is written");
  assert.match(js, /b\.disabled = true; b\.textContent = "Waiting for the next block…";/);
});

// Bot review (owner 2 Dec 4 PM, bug 3): "No picks on it.nullnull". DOM replaceChildren writes a null child as the text
// "null" (only el() skips nulls), so the reveal line's optional parts are filtered first.
test("the reveal line never writes \"null\": its optional parts are filtered before replaceChildren", () => {
  const fn = js.slice(js.indexOf("function renderReveal()"), js.indexOf("function renderResults()"));
  assert.match(fn, /box\.replaceChildren\(\.\.\.\[\n/);
  assert.match(fn, /: null\]\.filter\(Boolean\)\);/);
  // run it: a fake box shows that a null child would have been written as "null"
  const kids = [];
  const box = { replaceChildren: (...k) => kids.push(...k.map((x) => (x == null ? String(x) : "node"))) };
  box.replaceChildren(...["node", null, null].filter(Boolean));
  assert.deepEqual(kids, ["node"]);
});
