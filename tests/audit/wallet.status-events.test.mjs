// M-903 W1: a guest starts with no popup; every step is also a "kwallet:status" event; the save-progress box waits for the block.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const APP = process.env.APP || ".";
const src = fs.readFileSync(`${APP}/web/wallet.js`, "utf8");

test("startGuest is exported and returns the guest address or falls back to connect", () => {
  assert.match(src, /const startGuest = \(\) => \(guestReady\(\) \? connectGuest\(\) : connect\(\)\);/);
  assert.match(src, /window\.KWallet = \{\s*startGuest,/);
});

test("the page status line is only called from the one progress helper", () => {
  const calls = src.match(/W\.status\(/g) || [];
  assert.equal(calls.length, 1);
  assert.match(src, /function progress\(phase, text, extra\) \{\s*if \(phase !== "done" && phase !== "failed" && W\.status\) W\.status\(text\);/);
  assert.match(src, /new CustomEvent\("kwallet:status", \{ detail: \{ phase, text: String\(text \|\| ""\), \.\.\.extra \} \}\)/);
});

test("all four phases are used, and every send ends in done or failed", () => {
  for (const p of ["signing", "sent", "done", "failed"]) assert.ok(src.includes(`progress("${p}"`), p);
  assert.match(src, /async function send\(label, ops, opts = \{\}\) \{\s*try \{[\s\S]*?const id = await sendInner\(label, ops, opts\);/);
  assert.match(src, /progress\("failed", failText\(e\)\);\s*throw e;/);
});

test("the save-progress nudge comes after the block is confirmed, not right after sending", () => {
  const i = src.indexOf('progress("sent", "Sent. Waiting for the next block…");\n    // M-903');
  assert.ok(i > 0);
  const tail = src.slice(i, i + 500);
  assert.ok(tail.indexOf("provider.wait(id") < tail.indexOf("guestNudge()"));
  assert.doesNotMatch(src.slice(i - 200, i + 120).split("provider.wait")[0], /guestNudge\(\);/);
});

function failTextOf() {
  const a = src.indexOf("  function failText(e)"), b = src.indexOf("  /** M-903 W1: every send ends");
  assert.ok(a > 0 && b > a);
  const ctx = vm.createContext({ String, JSON, Array });
  vm.runInContext(src.slice(a, b) + "\nthis.failText = failText;", ctx);
  return ctx.failText;
}

test("R4-89 L-1: the failed text is a short plain reason, never JSON", () => {
  const failText = failTextOf();
  const reverted = new Error(JSON.stringify(["contract: answers for this question are closed", { x: 1 }]));
  assert.doesNotMatch(failText(reverted), /[{}]/);
  assert.equal(failText(reverted), "contract: answers for this question are closed");
  assert.doesNotMatch(failText(new Error(JSON.stringify({ a: 1 }))), /[{}\[\]]/);
  assert.equal(failText(new Error('the node said "pick is locked" today')), "pick is locked");
  assert.equal(failText(new Error("x".repeat(500))).length, 240);
  assert.equal(failText(new Error("")), "It did not go through.");
});

test("R4-89 L-2: the nudge also shows when the block does not show in 90 s and when there is no id", () => {
  const i = src.indexOf('provider.wait(id, "byBlock", 90000); guestNudge(); return id; }');
  assert.ok(i > 0);
  const tail = src.slice(i, i + 220);
  assert.match(tail, /catch \{ guestNudge\(\); return null; \}/);
  assert.match(tail, /\}\s*guestNudge\(\);\s*return null;/);
});

test("R4: the done event says whether the block was seen (inBlock), so the page can be honest", () => {
  assert.match(src, /function progress\(phase, text, extra\)/);
  assert.match(src, /detail: \{ phase, text: String\(text \|\| ""\), \.\.\.extra \}/);
  assert.match(src, /progress\("done", id \? "Done\. It is in a block\." : "Sent\. It can take a minute to show\.", \{ inBlock: !!id \}\)/);
});
