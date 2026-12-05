// Questions, Wed 2 Dec 2026 (D-1094 card mode, INBOX "card screen + 'All complete, next in X' first"): Daily Questions
// shows one open question at a time through UI Hub's KCardFlow (web/card-flow.js). Each answer waits in a basket of up
// to 4 (one round); "Send my picks" sends them in turn, one answer per transaction, through the page's usual answer()
// path; after the last one, "All done" and the time of the next questions. The full list stays in a fold, read-only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");

const APP = process.env.APP || ".";
const app = fs.readFileSync(`${APP}/web/app.js`, "utf8");
const flowJs = fs.readFileSync(`${APP}/web/card-flow.js`, "utf8");
const html = fs.readFileSync(`${APP}/web/index.html`, "utf8");
const cut = (from, to) => { const s = app.indexOf(from), e = app.indexOf(to, s); assert.ok(s > 0 && e > s, from); return app.slice(s, e); };

const NOW = Date.UTC(2026, 11, 2, 13, 0);
function load({ account = "1Player", count = 4, answered = {}, failOn = null } = {}) {
  const w = new JSDOM('<!doctype html><html><body><div id="open-questions"></div></body></html>', { runScripts: "outside-only", url: "https://knodegames.com/" }).window;
  w.eval(flowJs);
  const questions = Array.from({ length: count }, (_, i) => ({ chainId: 100 + i, lockTime: NOW + 3600000, hashOk: true, text: "Q" + i, options: [{ index: 0 }, { index: 1 }] }));
  const S = { account, demo: false, questions, sending: {} };
  const mine = { ...answered };
  const sent = [];
  const ctx = {
    window: w, document: w.document, S, console,
    nowMs: () => NOW,
    myAnswer: (q) => (q.chainId in mine ? mine[q.chainId] : null),
    wordingHashed: () => true,
    sendingNow: () => false,
    duration: (ms) => `${Math.round(ms / 60000)} min`,
    dayTime: () => "Wed 7:00 PM",
    roundsAt: () => ({ current: null, next: { releaseAt: NOW + 6 * 3600000 } }),
    connect: async () => {},
    answer: async (q, option) => { sent.push([q.chainId, option]); if (failOn === q.chainId) return false; mine[q.chainId] = option; return true; },
    questionCard: (q, mode, opt = {}) => {
      const a = w.document.createElement("article");
      a.className = "q" + (opt.readOnly ? " q-ro" : "");
      a.dataset.id = q.chainId;
      [0, 1].forEach((i) => {
        const b = w.document.createElement("button");
        b.className = "opt"; b.textContent = "opt" + i; b.disabled = !!opt.readOnly;
        if (opt.pick) b.onclick = () => opt.pick(i, `Q${q.chainId} ${i}`);
        a.append(b);
      });
      return a;
    },
    el: (tag, attrs = {}, ...kids) => {
      const n = w.document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) { if (k === "class") n.className = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v); }
      for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : String(k));
      return n;
    },
  };
  const src = cut("  const CARD = { root:", "\n  function renderPlay() {");
  vm.runInNewContext(`${src}\nthis.renderCards = renderCards; this.CARD = CARD;`, ctx);
  const oq = w.document.getElementById("open-questions");
  const draw = () => ctx.renderCards(oq, S.questions.filter((q) => NOW < q.lockTime), NOW, { releaseAt: NOW + 6 * 3600000 });
  const $ = (s) => w.document.querySelector(s);
  const $$ = (s) => [...w.document.querySelectorAll(s)];
  const tap = () => $(".kg-flow-stage .kg-flow-card:last-child .opt").click();
  return { w, ctx, S, oq, draw, $, $$, tap, sent, mine };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("the home page loads card-flow.js before app.js, with its preload hint", () => {
  assert.match(html, /<script src="card-flow\.js"><\/script>\n  <script src="app\.js"><\/script>/);
  assert.match(html, /<link rel="preload" as="script" href="card-flow\.js">/);
});

test("one question at a time: answering moves to the next; nothing is sent until Send", () => {
  const { draw, $, $$, tap, sent } = load();
  assert.equal(draw(), true);
  assert.equal($$(".kg-flow-stage .kg-flow-card").length, 1);
  assert.equal($(".kg-flow-stage .kg-flow-card:last-child article").dataset.id, "100");
  tap();
  assert.equal($(".kg-flow-stage .kg-flow-card:last-child article").dataset.id, "101");
  assert.equal(sent.length, 0, "an answer waits in the basket");
  assert.match($(".kg-flow-bar button").textContent, /Send my picks \(1 of 4\)/);
});

test("after the 4th answer: the basket is full; Send sends each answer in turn, then All done with the next time", async () => {
  const { draw, $, tap, sent } = load();
  draw();
  for (let i = 0; i < 4; i++) tap();
  assert.match($(".kg-flow-stage").textContent, /Your 4 picks are ready/);
  $(".kg-flow-bar button").click();
  await tick(); await tick(); await tick(); await tick(); await tick();
  assert.deepEqual(sent, [[100, 0], [101, 0], [102, 0], [103, 0]], "one answer per send, the chain's option number");
  assert.match($(".kg-flow-stage").textContent, /All done/);
  assert.match($(".kg-flow-stage").textContent, /Next questions in 360 min \(Wed 7:00 PM your time\)\./);
});

test("a refused answer stays in the basket; the others leave", async () => {
  const { draw, $, tap, sent, w } = load({ count: 2, failOn: 101 });
  draw();
  tap(); tap();
  $(".kg-flow-bar button").click();
  for (let i = 0; i < 6; i++) await tick();
  assert.deepEqual(sent.map((s) => s[0]), [100, 101]);
  assert.match($(".kg-flow-note").textContent, /1 sent\. 1 didn't go through/);
  assert.equal(JSON.parse(w.localStorage.getItem("kg-basket:questions:1Player")).length, 1);
});

test("questions already answered are skipped; all answered shows All done at once", () => {
  const { draw, $ } = load({ answered: { 100: 1, 101: 0, 102: 1, 103: 0 } });
  draw();
  assert.match($(".kg-flow-stage").textContent, /All done/);
  assert.match($(".kg-flow-stage").textContent, /Next questions in/);
});

test("the full list stays in a fold, read-only, and keeps its open state across page ticks", () => {
  const { draw, $, $$ } = load();
  draw();
  const fold = $("details.q-all-open");
  assert.match(fold.querySelector("summary").textContent, /All open questions \(4\)/);
  assert.ok($$("details.q-all-open .opt").every((b) => b.disabled), "answers go through the cards only");
  fold.open = true;
  draw();
  assert.equal($("details.q-all-open").open, true);
});

test("no card-flow.js, or no open questions and an empty basket: the page shows its usual list or words", () => {
  const a = load({ count: 0 });
  assert.equal(a.draw(), false, "the 'on their way' / 'next ones' text stays");
  const b = load();
  delete b.w.KCardFlow;
  assert.equal(b.draw(), false);
});

test("a page tick with nothing new does not redraw the card (no slide on every tick)", () => {
  const { draw, $ } = load();
  draw();
  const card = $(".kg-flow-stage .kg-flow-card:last-child");
  draw(); draw();
  assert.equal($(".kg-flow-stage .kg-flow-card:last-child"), card);
});

test("renderPlay tries card mode first; the old list is the fallback; buttons still send the chain's option number", () => {
  assert.match(app, /if \(!renderCards\(oq, open, now, nextRound\)\)\n      oq\.replaceChildren\(/);
  assert.match(app, /const CARD_MAX = 4;/);
  assert.match(app, /\{ onclick: \(\) => answer\(q, o\.index\) \}/);
});

test("an edited saved pick (not one of the card's choices) is never sent", async () => {
  const { w, draw, $, sent, ctx } = load({ count: 1 });
  w.localStorage.setItem("kg-basket:questions:1Player", JSON.stringify([{ id: "100", value: 7, label: "x", at: 1 }]));
  draw();
  $(".kg-flow-bar button").click();
  for (let i = 0; i < 4; i++) await tick();
  assert.deepEqual(sent, [], "option 7 is not on the card");
  assert.equal(ctx.CARD.busy, false);
});

test("a saved pick already answered on chain (another tab) leaves the basket without a send; a locked one is dropped with a note", async () => {
  const a = load({ count: 2, answered: { 100: 1 } });
  a.w.localStorage.setItem("kg-basket:questions:1Player", JSON.stringify([{ id: "100", value: 0, label: "x", at: 1 }, { id: "101", value: 1, label: "y", at: 1 }]));
  a.draw();
  a.$(".kg-flow-bar button").click();
  for (let i = 0; i < 6; i++) await tick();
  assert.deepEqual(a.sent, [[101, 1]]);
  assert.match(a.$(".kg-flow-note").textContent, /2 picks sent/);
  const b = load({ count: 1 });
  b.S.questions[0].lockTime = NOW - 1;
  b.S.questions.push({ chainId: 200, lockTime: NOW + 3600000, hashOk: true, options: [{ index: 0 }, { index: 1 }] });
  b.w.localStorage.setItem("kg-basket:questions:1Player", JSON.stringify([{ id: "100", value: 0, label: "x", at: 1 }]));
  b.draw();
  assert.match(b.$(".kg-flow-note").textContent, /locked while you were away/);
});

test("no page redraw of the card while a send is running", () => {
  assert.match(app, /if \(sig !== CARD\.sig && !CARD\.busy\)/);
  assert.match(app, /\} finally \{ CARD\.busy = false; \}/);
});

test("rule 16: before Send, the Mana estimate and who pays show next to the button", async () => {
  const { draw, tap, $, w } = load();
  w.KWallet = { kind: "kondor" };
  draw(); tap(); tap();
  // Since #302 the bar shows "Who pays is shown before you send." first and the page's line a moment later (RL6 8:41 PM).
  await new Promise((r) => setTimeout(r, 0));
  assert.match($(".kg-flow-mana").textContent, /^2 sends, one per answer, up to 2\.4 Mana · free while today's free Mana lasts, then your own Mana$/);
  const src = app.slice(app.indexOf("function manaText"), app.indexOf("/** Kondor only"));
  assert.match(src, /kind === "guest" \? "free: Knode Games' Mana sponsor pays"/);
  assert.match(src, /kind === "vault" \? "KOIN Vault decides who pays"/);
});

test("a Kondor wallet with its own Mana (25+, the sponsor's selfPayMin) is told its own Mana pays, not 'free'", async () => {
  const { draw, tap, $, w } = load();
  w.KWallet = { kind: "kondor", sponsor: { selfPayMin: "2500000000" }, provider: { getAccountRc: async () => "3000000000" } };
  draw(); tap();
  for (let i = 0; i < 4; i++) await tick();
  assert.match($(".kg-flow-mana").textContent, /^1 send, up to 1\.2 Mana · your wallet has its own Mana, so it pays$/);
  const low = load();
  low.w.KWallet = { kind: "kondor", sponsor: { selfPayMin: "2500000000" }, provider: { getAccountRc: async () => "100" } };
  low.draw(); low.tap();
  for (let i = 0; i < 4; i++) await tick();
  assert.match(low.$(".kg-flow-mana").textContent, /free while today's free Mana lasts/);
});

test("a bad own-Mana answer keeps the usual line and raises no unhandled error", async () => {
  const { draw, tap, $, w } = load();
  w.KWallet = { kind: "kondor", sponsor: { selfPayMin: "2500000000" }, provider: { getAccountRc: async () => "not a number" } };
  let unhandled = 0; const on = () => { unhandled++; }; process.on("unhandledRejection", on);
  draw(); tap();
  for (let i = 0; i < 6; i++) await tick();
  process.off("unhandledRejection", on);
  assert.equal(unhandled, 0);
  assert.match($(".kg-flow-mana").textContent, /free while today's free Mana lasts/);
});
