// Combo: who pays the Mana, said before the wallet asks to sign (INBOX rule 16, owner fix list F1, 2 Dec 2026).
// A changed card is always the player's own Mana (D-278). A new card asks KWallet.planBatch (Hub #294) when the page has it;
// if the player's own Mana is too low the page stops with planBatch's plain sentence and sends nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const APP = process.env.APP || ".";
const js = fs.readFileSync(path.resolve(APP, "web/combo.js"), "utf8");
const send = js.slice(js.indexOf("async function sendCard"), js.indexOf('$("send").onclick = sendCard;'));

test("who pays: the line is set before the wallet prompt and before SP.send", () => {
  const p = send.indexOf("let pays = \"\";"), c = send.indexOf("Confirm in ${W.label"), s = send.indexOf("await SP.send(W, plan");
  assert.ok(p > 0 && p < c && c < s, "pays line, then the Confirm toast, then the send");
  assert.match(send, /toast = `\$\{pays \? `\$\{pays\} ` : ""\}Confirm in/);
});

test("who pays: a changed card says own Mana; a new card uses planBatch only when it exists", () => {
  assert.match(send, /if \(existing\) pays = "A changed card is paid with your own Mana\.";/);
  assert.match(send, /typeof W\.planBatch === "function"/);
  assert.match(send, /await W\.planBatch\(\[operation\]\)/);
});

test("who pays: own Mana too low stops before signing, with planBatch's sentence, nothing sent", () => {
  const stop = send.indexOf("pb.enough === false"), s = send.indexOf("await SP.send(W, plan");
  assert.ok(stop > 0 && stop < s);
  assert.match(send, /if \(pb && pb\.enough === false\) \{ toast = pb\.line; render\(\); return; \}/);
});

test("who pays: a failed planBatch never blocks the send (the wallet still shows its own prompt)", () => {
  assert.match(send, /\} catch \{ \/\* no estimate: the wallet still shows its own prompt \*\/ \}/);
});

// RL6 blank-screens audit item 6 (owner order 2:45 PM): when the chain read fails, the board does not also say it is waiting.
test("one state at a time: a failed head read swaps the waiting line for 'shows once the network is back'", () => {
  assert.match(js, /let netDown = false;/);
  assert.match(js, /text: netDown \? "The handicap card shows once the network is back\." : "Waiting for the Producer Race's handicap card…"/);
  assert.match(js, /catch \{ netDown = true; say\("Couldn't reach the Koinos network\. Trying again in a moment…"\); \}/);
  assert.match(js, /readHead\(\)\.then\(\(\) => \{ netDown = false; say\(""\);/);
  assert.match(js, /\.catch\(\(\) => \{ netDown = true; say\("Reconnecting to the Koinos network…"\);/);
});
