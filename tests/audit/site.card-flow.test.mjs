// UI Hub, Wed 2 Dec 2026 (D-1094 card mode, D-1095 pick basket): web/card-flow.js, the shared card flow.
// One card at a time; answers wait in a basket (not sent); "Send my picks (N of 10)" always shown; a forced send at 10;
// a refused or partial send never loses a pick; the basket survives a reload (per wallet and game) and works with
// storage blocked; the same card shows until it is answered (no reroll on reload).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const APP = process.env.APP || fileURLToPath(new URL("../..", import.meta.url));
const read = (f) => fs.readFileSync(path.join(APP, f), "utf8");
const js = read("web/card-flow.js"), css = read("web/hub-ui.css");

function page({ blockStorage = false, sendImpl, wallet = "1Wallet" } = {}) {
  const w = new JSDOM('<!doctype html><html><body><div id="cards"></div></body></html>', { runScripts: "outside-only", url: "https://knodegames.com/overunder.html" }).window;
  if (blockStorage) Object.defineProperty(w, "localStorage", { get() { throw new Error("blocked"); } });
  w.eval(js);
  const cards = Array.from({ length: 14 }, (_, i) => ({ id: "c" + i, who: "P" + i }));
  const done = new Set(), locked = new Set(), sends = [];
  const opts = {
    who: wallet,
    game: "t", wallet: () => opts.who, max: 10,
    next: (inBasket) => cards.find((c) => !done.has(c.id) && !locked.has(c.id) && !inBasket[c.id]) || null,
    render: (c, answer) => { const b = w.document.createElement("button"); b.className = "pick"; b.textContent = c.who; b.onclick = () => answer("more", c.who + ": More"); return b; },
    stillOpen: (p) => { if (p.id === "c1") { locked.add("c1"); return false; } return true; },
    send: sendImpl || (async (picks) => { sends.push(picks.map((p) => p.id)); picks.forEach((p) => done.add(p.id)); return { sent: picks.map((p) => p.id) }; }),
    doneText: () => "Next cards in 42 min",
  };
  const flow = w.KCardFlow.mount(w.document.getElementById("cards"), opts);
  const $ = (s) => w.document.querySelector(s);
  const tap = () => $(".kg-flow-stage .kg-flow-card:last-child .pick").click();
  return { w, flow, $, tap, sends, done, opts };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("card flow: answers wait in the basket, the Send bar always shows the count", () => {
  const { $, tap, flow } = page();
  assert.equal($(".kg-flow-bar .btn").textContent, "Send my picks (0 of 10)");
  assert.equal($(".kg-flow-bar .btn").disabled, true);
  tap(); tap(); tap();
  assert.equal(flow.basket().length, 3);
  assert.equal($(".kg-flow-bar .btn").textContent, "Send my picks (3 of 10)");
  assert.equal($(".kg-flow-list").children.length, 3);
  assert.match($(".kg-flow-list").textContent, /P0: More · waiting to send/);
});

test("card flow: at 10 the flow stops and asks for a send; nothing is sent until the player does", async () => {
  const { $, tap, sends } = page();
  for (let i = 0; i < 10; i++) tap();
  assert.match($(".kg-flow-stage .kg-flow-card:last-child").textContent, /Your 10 picks are ready/);
  assert.equal($(".kg-flow-stage .kg-flow-card:last-child .pick"), null, "no 11th card");
  assert.equal(sends.length, 0);
  $(".kg-flow-bar .btn").click(); await tick(); await tick();
  assert.equal(sends.length, 1);
  assert.equal(sends[0].length, 9, "the locked pick (c1) is dropped, never sent");
  assert.match($(".kg-flow-note").textContent, /9 picks sent\. 1 locked and was dropped\./);
  assert.match($(".kg-flow-stage .kg-flow-card:last-child .pick").textContent, /P10/, "the next card arrives after the send");
});

test("card flow: a refused send keeps every pick; a partial send keeps the ones that didn't go in", async () => {
  const fail = page({ sendImpl: async () => { throw new Error("no"); } });
  fail.tap(); fail.tap();
  fail.$(".kg-flow-bar .btn").click(); await tick(); await tick();
  assert.equal(fail.flow.basket().length, 1, "c0 kept; c1 locked and dropped");
  assert.match(fail.$(".kg-flow-note").textContent, /It didn't go through\. Your picks are still here/);
  const part = page({ sendImpl: async (picks) => ({ sent: [picks[0].id] }) });
  part.tap(); part.tap(); part.tap();   // c0, c1 (locks), c2
  part.$(".kg-flow-bar .btn").click(); await tick(); await tick();
  assert.equal(JSON.stringify(part.flow.basket().map((p) => p.id)), '["c2"]');
  assert.match(part.$(".kg-flow-note").textContent, /1 sent\. 1 didn't go through and is still here/);
});

test("card flow: the basket survives a reload for the same wallet; the same card shows until answered", () => {
  const a = page(); a.tap(); a.tap();
  const saved = a.w.localStorage.getItem("kg-basket:t:1Wallet");
  assert.ok(saved && JSON.parse(saved).length === 2);
  const b = page();
  b.w.localStorage.setItem("kg-basket:t:1Wallet", saved);
  b.opts.stillOpen = () => true;   // nothing has locked in this case
  const again = b.w.KCardFlow.mount(b.w.document.getElementById("cards"), b.opts);   // a page reload
  assert.equal(again.basket().length, 2);
  assert.match(b.$(".kg-flow-note").textContent, /2 picks are waiting to send\./);
  assert.equal(b.$(".kg-flow-stage .kg-flow-card:last-child .pick").textContent, "P2", "the next unanswered card, not a new one");
  assert.equal(b.w.KCardFlow.readBasket("not json", 10).length, 0);
  assert.equal(b.w.KCardFlow.readBasket('[{"id":5}]', 10).length, 0, "a bad saved value is ignored");
});

test("card flow: works with storage blocked", () => {
  const { tap, flow, $ } = page({ blockStorage: true });
  tap(); tap();
  assert.equal(flow.basket().length, 2);
  assert.equal($(".kg-flow-bar .btn").textContent, "Send my picks (2 of 10)");
});

test("card flow: All done screen with the return time", async () => {
  const { $, tap } = page();
  for (let i = 0; i < 10; i++) tap();
  $(".kg-flow-bar .btn").click(); await tick(); await tick();
  for (let i = 0; i < 4; i++) tap();
  $(".kg-flow-bar .btn").click(); await tick(); await tick();
  assert.match($(".kg-flow-stage .kg-flow-card:last-child").textContent, /All done/);
  assert.match($(".kg-flow-stage .kg-flow-card:last-child").textContent, /Next cards in 42 min/);
});

test("card flow: no wallet means Send says Connect; pure labels", () => {
  const K = page().w.KCardFlow;
  assert.equal(K.sendLabel(0, 10, false), "Connect a wallet");
  assert.equal(K.sendLabel(3, 10, false), "Connect a wallet to send 3 picks");
  assert.equal(K.sendLabel(3, 10, true), "Send my picks (3 of 10)");
  const r = K.addPick([{ id: "a", value: 1 }], { id: "a", value: 2 }, 10);
  assert.equal(r.basket.length, 1, "answering the same card again replaces it");
});

test("card flow: safe by construction (no HTML strings, no network, no wallet calls) and the phone bar sits above the menu", () => {
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|fetch\(|XMLHttpRequest|sendBatch\(|signTransaction|\.send\(\w*\)\s*;?\s*\/\/ wallet/);
  assert.match(css, /@media \(max-width: 760px\) \{\s*\.kg-flow \{ padding-bottom: 96px; \}\s*\.kg-flow-bar \{ position: fixed; left: 0; right: 0; bottom: calc\(66px \+ env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.kg-flow-card \{ transition: none; \} \}/);
});

test("card flow: answers made before connecting carry into the wallet that connects (RL3 #278)", () => {
  const p = page({ wallet: "" });
  p.opts.stillOpen = () => true;   // nothing has locked in this case
  p.tap(); p.tap();
  assert.equal(p.flow.basket().length, 2);
  assert.equal(p.$(".kg-flow-bar .btn").textContent, "Connect a wallet to send 2 picks");
  p.opts.who = "1New"; p.flow.refresh();
  assert.equal(p.flow.basket().length, 2, "the 2 answers are still there after connecting");
  assert.equal(JSON.parse(p.w.localStorage.getItem("kg-basket:t:1New")).length, 2, "and saved for that wallet");
  p.opts.who = "1Other"; p.flow.refresh();
  assert.equal(p.flow.basket().length, 0, "another wallet shows its own basket");
});

test("card flow: saved picks that locked while away are dropped, so the next card shows (RL7 #278 L-1)", () => {
  const p = page();
  const saved = Array.from({ length: 10 }, (_, i) => ({ id: "c" + (i + 2), value: "more", label: "old " + i }));
  p.w.localStorage.setItem("kg-basket:t:1Wallet", JSON.stringify(saved));
  p.opts.stillOpen = (pick) => !pick.label || !pick.label.startsWith("old ");   // the old ones have locked
  const again = p.w.KCardFlow.mount(p.w.document.getElementById("cards"), p.opts);
  assert.equal(again.basket().length, 0);
  assert.match(p.$(".kg-flow-note").textContent, /10 picks locked while you were away and were dropped\./);
  assert.ok(p.$(".kg-flow-stage .kg-flow-card:last-child .pick"), "a card shows, not the full screen");
});

test("card flow: the Send bar always says who pays; the page's line wins, else a safe fallback (INBOX rule 16, RL6 #278)", async () => {
  const { $, tap, opts, w } = page();
  assert.equal($(".kg-flow-mana").textContent, "", "empty basket: no line");
  tap(); await tick();
  assert.equal($(".kg-flow-mana").textContent, "Who pays is shown before you send.");
  assert.equal(w.KCardFlow.WHO_PAYS_FALLBACK, "Who pays is shown before you send.");
  opts.mana = (n) => `About ${n} picks' worth of Mana. Free while today's free Mana lasts.`;
  tap(); await tick();
  assert.match($(".kg-flow-mana").textContent, /^About 2 picks' worth of Mana/);
  opts.mana = () => "";
  tap(); await tick();
  assert.equal($(".kg-flow-mana").textContent, "Who pays is shown before you send.");
});

test("card flow: a mana() promise of { line } shows that line, never \"[object Promise]\" (RL3 + Vault #302)", async () => {
  const { $, tap, opts } = page();
  opts.mana = () => Promise.resolve({ line: "Free Mana pays for this (about 3.9 Mana)." });
  tap();
  assert.equal($(".kg-flow-mana").textContent, "Who pays is shown before you send.");
  await tick();
  assert.equal($(".kg-flow-mana").textContent, "Free Mana pays for this (about 3.9 Mana).");
  assert.doesNotMatch($(".kg-flow-mana").textContent, /object Promise/);
  opts.mana = () => Promise.resolve({});
  tap(); await tick();
  assert.equal($(".kg-flow-mana").textContent, "Who pays is shown before you send.");
});

test("card flow: a slow who-pays answer never replaces a newer one (Vault #302)", async () => {
  const { $, tap, opts } = page();
  let slow;
  opts.mana = () => new Promise((r) => { slow = r; });
  tap();
  opts.mana = () => Promise.resolve({ line: "New line" });
  tap(); await tick();
  assert.equal($(".kg-flow-mana").textContent, "New line");
  slow({ line: "Old line" }); await tick();
  assert.equal($(".kg-flow-mana").textContent, "New line");
});

test("card flow: a wallet cancel says so and keeps every pick; a page note and after() hook are used (Daily Card ask)", async () => {
  let reply = { sent: [], cancelled: true };
  const afters = [];
  const { $, tap, flow, opts } = page({ sendImpl: async () => reply });
  opts.after = (res, n) => afters.push(n);
  opts.stillOpen = () => true;
  tap(); tap();
  $(".kg-flow-bar .btn").click(); await tick(); await tick();
  assert.equal($(".kg-flow-note").textContent, "Cancelled in your wallet. Nothing was sent.");
  assert.doesNotMatch($(".kg-flow-note").textContent, /didn't go through/);
  assert.equal(flow.basket().length, 2, "a cancel keeps every pick");
  reply = { sent: flow.basket().map((p) => p.id), note: "2 picks sent. Streak: 3 days. Come back at 7:00 PM ET." };
  $(".kg-flow-bar .btn").click(); await tick(); await tick();
  assert.equal($(".kg-flow-note").textContent, "2 picks sent. Streak: 3 days. Come back at 7:00 PM ET.");
  assert.deepEqual(afters, [0, 2]);
});

