// M-891: Daily Questions sends wait in line, so quick taps never share a nonce; a nonce refusal is tried once more with a
// fresh one; the card shows "Sending… / Done"; errors read in plain words; new questions are looked for every 20 s right
// after a round opens.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const APP = process.env.APP || ".";
// Run the page script as a browser would, in a stand-in window.
const win = {}; vm.runInNewContext(fs.readFileSync(`${APP}/web/send-queue.js`, "utf8"), { window: win, setTimeout, Promise, Number, String });
const SQ = win.KGSendQueue;
const app = fs.readFileSync(`${APP}/web/app.js`, "utf8"), html = fs.readFileSync(`${APP}/web/index.html`, "utf8");

/** A tiny chain: one account, a nonce counter that moves only when a transaction lands in a block (after `blockMs`).
 *  A transaction built with a nonce that isn't the next one is refused, like Koinos does. */
function fakeChain(blockMs = 5) {
  let nonce = 0; const landed = [], waiting = new Set();
  return {
    landed,
    getNonce: async () => nonce,
    async send(tx) {
      // the next number only, and not one already waiting for its block
      if (tx.nonce !== nonce + 1 || waiting.has(tx.nonce)) throw new Error(`{"error":"invalid account nonce"}`);
      waiting.add(tx.nonce);
      await new Promise((r) => setTimeout(r, blockMs));
      waiting.delete(tx.nonce); nonce++; landed.push(tx.what);
      return `tx${nonce}`;
    },
  };
}
/** A wallet send: reads the nonce, then (a moment later, like signing) sends. */
const walletSend = (chain, what) => async () => { const n = (await chain.getNonce()) + 1; await new Promise((r) => setTimeout(r, 1)); return chain.send({ nonce: n, what }); };

test("without the line, two quick taps share a nonce and the second is refused (the bug)", async () => {
  const chain = fakeChain();
  const r = await Promise.allSettled([walletSend(chain, "q1")(), walletSend(chain, "q2")()]);
  assert.equal(r[0].status, "fulfilled");
  assert.equal(r[1].status, "rejected");
  assert.match(String(r[1].reason.message), /invalid account nonce/);
});

test("with the line, four quick taps all land, in order, with no retry needed", async () => {
  const chain = fakeChain(), states = [];
  const Q = SQ.create({ onState: (k, s) => states.push(`${k}:${s}`), retryMs: 0 });
  const ids = await Promise.all(["q1", "q2", "q3", "q4"].map((k) => Q.run(k, walletSend(chain, k))));
  assert.deepEqual(ids, ["tx1", "tx2", "tx3", "tx4"]);
  assert.deepEqual(chain.landed, ["q1", "q2", "q3", "q4"]);
  assert.ok(!states.some((s) => s.endsWith(":retrying")), "none needed a retry");
  assert.deepEqual(states.filter((s) => s.startsWith("q2:")), ["q2:waiting", "q2:sending", "q2:done"]);
  assert.equal(Q.pending(), 0);
});

test("a nonce refusal is tried once more, after a short wait, and then lands", async () => {
  const waits = [], states = [];
  const Q = SQ.create({ wait: async (ms) => { waits.push(ms); }, onState: (k, s) => states.push(s) });
  let calls = 0;
  const id = await Q.run(7, async (attempt) => { calls++; if (attempt === 1) throw new Error("invalid account nonce"); return "ok"; });
  assert.equal(id, "ok");
  assert.equal(calls, 2);
  assert.deepEqual(waits, [SQ.RETRY_MS]);
  assert.ok(SQ.RETRY_MS >= 3000, "long enough for the earlier transaction to land (about one block or more)");
  assert.deepEqual(states, ["waiting", "sending", "retrying", "done"]);
});

test("only once: a second nonce refusal fails, and the next send in line still goes", async () => {
  const Q = SQ.create({ retryMs: 0 });
  let calls = 0;
  await assert.rejects(Q.run("a", async () => { calls++; throw new Error("invalid account nonce"); }), /nonce/);
  assert.equal(calls, 2);
  assert.equal(await Q.run("b", async () => "next"), "next");
});

test("any other error is never retried (a cancel, a closed question, a refused sponsor)", async () => {
  for (const msg of ["User rejected", "answers for this question are closed", "The Mana sponsor turned this one down"]) {
    const Q = SQ.create({ retryMs: 0 });
    let calls = 0;
    await assert.rejects(Q.run(1, async () => { calls++; throw new Error(msg); }));
    assert.equal(calls, 1, msg);
  }
});

test("plain words: the nonce and network errors a player can see", () => {
  assert.match(SQ.plainError('{"error":"invalid account nonce"}'), /still being saved.*tap it again/);
  assert.doesNotMatch(SQ.plainError("invalid account nonce"), /nonce/i, "the word nonce never reaches the player");
  assert.match(SQ.plainError("TypeError: Failed to fetch"), /network didn't answer/);
  assert.equal(SQ.plainError("answers for this question are closed"), null, "other text passes through");
});

test("the Questions page sends every answer through the line, one tap per question, and shows its state", () => {
  assert.ok(html.indexOf('src="send-queue.js"') > 0 && html.indexOf('src="send-queue.js"') < html.indexOf('src="app.js"'), "send-queue.js loads before app.js");
  assert.match(app, /const id = sendQ \? await sendQ\.run\(key, go\) : await go\(1\);/);
  assert.match(app, /\], \{ key: q\.chainId \}\);/);
  assert.match(app, /if \(sendingNow\(q\.chainId\)\) return Promise\.resolve\(false\);/);
  assert.match(app, /\(S\.demo \|\| wordingHashed\(q\)\) && !sendingNow\(q\.chainId\);/);
  assert.match(app, /sending: "Sending…"/);
  assert.match(app, /done: "Done ✓"/);
  assert.match(app, /window\.KGSendQueue \? window\.KGSendQueue\.plainError\(msg\) : null;/);
});

test("new questions: loaded even when the state read fails, and every 20 s for 20 minutes after a round opens", () => {
  assert.match(app, /catch \{ try \{ await loadQuestions\(\); renderPlay\(\); \} catch \{\} \}/);
  assert.match(app, /const FAST_CHECK_MS = 20000, FAST_FOR_MS = 20 \* 60000;/);
  assert.match(app, /if \(document\.hidden \|\| !roundAwaited\(nowMs\(\)\)\) return;/);
});
