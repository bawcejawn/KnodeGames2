// M-891 → D-1009: the Questions page sends through KWallet.send's one line (wallet.js, #224); its own send-queue.js is
// gone. The card still shows "Waiting… / Sending… / Trying again… / Done ✓" from KWallet's phases (opts.onState), one tap
// per question, and errors read in plain words (the word "nonce" never reaches a player).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const APP = process.env.APP || ".";
const app = fs.readFileSync(`${APP}/web/app.js`, "utf8"), html = fs.readFileSync(`${APP}/web/index.html`, "utf8");
const wallet = fs.readFileSync(`${APP}/web/wallet.js`, "utf8");

test("send-queue.js is gone: no file, no script tag, no preload, no use in app.js", () => {
  assert.equal(fs.existsSync(`${APP}/web/send-queue.js`), false);
  assert.doesNotMatch(html, /send-queue\.js/);
  assert.doesNotMatch(app, /KGSendQueue|sendQ\b/);
});

test("the one line lives in KWallet.send (one at a time, one retry, waiting and retrying phases)", () => {
  assert.match(wallet, /let line = Promise\.resolve\(\)/);
  assert.match(wallet, /progress\("waiting"/);
  assert.match(wallet, /progress\("retrying"/);
});

test("every answer passes its question as the key and the card's onState to KWallet.send", () => {
  assert.match(app, /\], \{ key: q\.chainId \}\);/);
  assert.match(app, /if \(opts\.key !== undefined\) opts = \{ \.\.\.opts, onState: cardState\(opts\.key, label\) \};/);
  assert.match(app, /const id = await window\.KWallet\.send\(label, ops, opts\);/);
  assert.match(app, /if \(sendingNow\(q\.chainId\)\) return Promise\.resolve\(false\);/);
});

test("KWallet phases map to the card's words", () => {
  const start = app.indexOf("  const PHASE = {"), end = app.indexOf("\n  }\n", app.indexOf("function cardState")) + 4;
  const ctx = { S: { sending: {} }, renderPlay: () => {}, toast: () => {}, setTimeout: () => {}, window: { KWallet: { kind: "guest" } } };
  vm.runInNewContext(`${app.slice(start, end)}\nthis.cardState = cardState;`, ctx);
  const on = ctx.cardState("q7", "answer Yes");
  const seen = [];
  for (const p of ["waiting", "signing", "sent", "retrying", "done"]) { on(p); seen.push(ctx.S.sending.q7); }
  assert.deepEqual(seen, ["waiting", "sending", "sending", "retrying", "done"]);
  on("failed");
  assert.equal(ctx.S.sending.q7, undefined, "a failed send frees the card");
  assert.match(app, /sending: "Sending…"/);
  assert.match(app, /done: "Done ✓"/);
});

test("plain words: nonce and network errors come from the shared friendlyError lines (#211), never the word nonce (AB-05: no window)", () => {
  const s = app.indexOf("  function friendlyError(msg) {"), e = app.indexOf("\n  }\n", s) + 4;
  const ctx = { window: {} };
  vm.runInNewContext(`${app.slice(s, e)}\nthis.f = friendlyError;`, ctx);
  const tooFast = ctx.f('{"error":"invalid account nonce"}');
  assert.match(tooFast, /still being added.*try again/i);
  assert.doesNotMatch(tooFast, /nonce/i);
  assert.doesNotMatch(ctx.f("TypeError: Failed to fetch"), /Failed to fetch/, "network errors are said in plain words");
  assert.doesNotMatch(app, /your last answer was still being saved/, "one set of words for the site (Hub's)");
});
