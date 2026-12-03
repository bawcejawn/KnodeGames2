// "Send my picks" on the Producer Race (Capacity ask 13 Nov): hidden until the sponsor's batch row is set; any race length together;
// at most 10; a race that starts is dropped right before signing; the daily picks counted. A single pick is unchanged. Offline.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const js = fs.readFileSync("web/race.js", "utf8"), css = fs.readFileSync("web/styles.css", "utf8");

test("the bar shows only behind W.batchReady and only with chosen picks", () => {
  assert.match(js, /function batchOn\(\) \{ return !!\(W && typeof W\.batchReady === "function" && W\.batchReady\(\)\); \}/);
  assert.match(js, /if \(!batchOn\(\) \|\| !me\(\) \|\| !n\) \{ bar\.hidden = true/);
  assert.match(css, /\.pk-bar\[hidden\]/);
});
test("chosen picks of every race length, open and different from the current pick, at most 10", () => {
  assert.match(js, /for \(const \[index, horse\] of drafts\)/); assert.match(js, /for \(const \[k, horse\] of rtDrafts\)/);
  // D-743: a change never goes in a batch (it is asked first and paid with the player's own Mana), so only first picks are drafts
  assert.match(js, /!myPicks\.get\(index\) && start - Date\.now\(\) > LOCK_MARGIN/);
  assert.match(js, /!rtPicks\.get\(k\) && start - Date\.now\(\) > LOCK_MARGIN/);
  assert.match(js, /pendingDrafts\(\)\.slice\(0, 10\)/);
});
test("races that start are dropped right before signing; the daily picks counted; failure wording", () => {
  assert.match(js, /const stillOpen = \(o\) => o\.__start - Date\.now\(\) > LOCK_MARGIN;/); assert.match(js, /W\.sendBatch\(`\$\{list\.length\} race picks`, ops, \{ stillOpen \}\)/);
  assert.match(js, /used \+ list\.length > max/);
  assert.match(js, /Nothing was saved; a race had started\. Try again\./);
  assert.match(js, /race: M\.contractRace\(d\.type, d\.index\)/);
});
test("a single pick still goes through sendPick exactly as before", () => {
  assert.match(js, /W\.send\(`\$\{change \? "change your pick to" : "pick"\} \$\{nameOf\(horse\)\} for the race at \$\{dayTime\(tr\.start\)\}`, \[operation\], change \? \{ noSponsor: true \} : \{\}\)/);   // D-743
  assert.match(js, /onclick: \(\) => sendPick\(cur \+ k, sel\.value\)/);
});

// F1 (owner, 2 Dec: "insufficient rc" on 10 picks): who pays before signing, plain words, and only the sent picks leave the basket.
test("F1: the plan (who pays, about how much) is shown before signing; too little own Mana sends nothing", () => {
  assert.match(js, /if \(W && typeof W\.planBatch === "function"\)/);
  assert.match(js, /plan = await W\.planBatch\(ops, \{ stillOpen \}\)/);
  assert.match(js, /if \(plan && plan\.enough === false\) throw Object\.assign\(new Error\(plan\.line\), \{ lowOwnMana: true, sentOps: \[\] \}\)/);
  // the plan line comes before W.sendBatch in the source
  assert.ok(js.indexOf("W.planBatch(ops") < js.indexOf("W.sendBatch(`${list.length} race picks`"));
});
test("F1: a raw 'insufficient rc' never reaches the player; the wallet's own plain sentence is shown as it is", () => {
  const i = js.indexOf("async function sendDrafts"), body = js.slice(i, js.indexOf("const CHANGE_CAP", i));
  assert.match(body, /const plain = !!\(e && \(e\.manaRanOut \|\| e\.lowOwnMana \|\| \(Array\.isArray\(e\.sentOps\) && e\.sentOps\.length\)\)\)/);
  assert.match(body, /\/insufficient\[ _\]\?rc\|rc_limit\|resource credit\/i\.test\(m\) \? `This send needed more Mana than the paying wallet had\. Nothing was sent/);
  assert.doesNotMatch(body.replace(/\/insufficient[^/]*\/i/, ""), /insufficient rc/, "the words 'insufficient rc' are never shown");
  // the plain branches come before the raw "Not sent: <message>" fallback
  assert.ok(body.indexOf("const msg = plain ? m") < body.indexOf("`Not sent: ${m.slice(0, 200)}`"));
});
test("F1: picks that went in (error.sentOps) leave the basket; the others stay chosen", () => {
  assert.match(js, /opDraft\.set\(operation, d\)/);
  assert.match(js, /if \(e && Array\.isArray\(e\.sentOps\)\) for \(const o of e\.sentOps\) \{ const d = opDraft\.get\(o\); if \(d\) \{ if \(d\.type\) rtDrafts\.delete\(`\$\{d\.type\}:\$\{d\.index\}`\); else drafts\.delete\(d\.index\); \} \}/);
});
