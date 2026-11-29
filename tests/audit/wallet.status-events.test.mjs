// M-903 W1: a guest starts with no popup; every step is also a "kwallet:status" event; the save-progress box waits for the block.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const APP = process.env.APP || ".";
const src = fs.readFileSync(`${APP}/web/wallet.js`, "utf8");

test("startGuest is exported and returns the guest address or falls back to connect", () => {
  assert.match(src, /const startGuest = \(\) => \(guestReady\(\) \? connectGuest\(\) : connect\(\)\);/);
  assert.match(src, /window\.KWallet = \{\s*startGuest,/);
});

test("the page status line is only called from the one progress helper", () => {
  const calls = src.match(/W\.status\(/g) || [];
  assert.equal(calls.length, 1);
  assert.match(src, /function progress\(phase, text\) \{\s*if \(phase !== "done" && phase !== "failed" && W\.status\) W\.status\(text\);/);
  assert.match(src, /new CustomEvent\("kwallet:status", \{ detail: \{ phase, text: String\(text \|\| ""\) \} \}\)/);
});

test("all four phases are used, and every send ends in done or failed", () => {
  for (const p of ["signing", "sent", "done", "failed"]) assert.ok(src.includes(`progress("${p}"`), p);
  assert.match(src, /async function send\(label, ops, opts = \{\}\) \{\s*try \{\s*const id = await sendInner\(label, ops, opts\);/);
  assert.match(src, /progress\("failed", String\(\(e && e\.message\) \|\| e\)\);\s*throw e;/);
});

test("the save-progress nudge comes after the block is confirmed, not right after sending", () => {
  const i = src.indexOf('progress("sent", "Sent. Waiting for the next block…");\n    // M-903');
  assert.ok(i > 0);
  const tail = src.slice(i, i + 500);
  assert.ok(tail.indexOf("provider.wait(id") < tail.indexOf("guestNudge()"));
  assert.doesNotMatch(src.slice(i - 200, i + 120).split("provider.wait")[0], /guestNudge\(\);/);
});
