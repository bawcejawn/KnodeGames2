// Repo Lens 4 #R4-15 (Hub PRs #72 / #73), updated by UI Hub M-889 item 1: the home "Play free" never gates free play,
// opens one popup at most,
// and the bolder menu stylesheet is linked on every page with menus except the held Race and Golf pages.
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

// UI Hub M-889 item 1 (owner D-959): Play free starts play in ONE popup (no start sheet before the wallet's chooser), and
// uses KWallet.startGuest (instant guest, no popup) when wallet.js offers it.
function home({ wallet, url = "https://knodegames.com/" } = {}) {
  const dom = new JSDOM(read("web/index.html"), { runScripts: "outside-only", url });
  const w = dom.window;
  // jsdom only navigates by hash: point both Play free buttons at "#pick-zone" so the test can see where they send the player
  // (a "race.html#…" link goes through location.assign, the same code path).
  for (const a of w.document.querySelectorAll("#welcome-go, .top .btn-play-free")) a.setAttribute("href", "#pick-zone");
  w.__went = () => (w.location.hash ? [w.location.hash] : []);
  if (wallet) w.KWallet = wallet;
  w.eval(read("web/start-sheet.js"));
  return w;
}
const click = (w, n, opts = {}) => { const e = new w.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...opts }); n.dispatchEvent(e); return e; };
const tick = () => new Promise((r) => setTimeout(r, 0));
const fake = (over = {}) => {
  const calls = { connect: 0, startGuest: 0 };
  const W = { address: null, accounts: () => [], connect: async () => { calls.connect++; W.address = "1Guest"; return W.address; }, calls, ...over };
  return W;
};

test("without the script, Play free is a plain link to the Race picks (free play never gated)", () => {
  const d = new JSDOM(read("web/index.html")).window.document;
  const go = d.getElementById("welcome-go");
  assert.equal(go.tagName, "A");
  assert.equal(go.getAttribute("href"), "race.html#pick-zone");
  assert.ok(d.querySelector('script[src="start-sheet.js"]'), "index.html loads start-sheet.js");
});

test("no wallet layer: Play free stays a plain link and no sheet opens", () => {
  const w = home(), d = w.document;
  const ev = click(w, d.getElementById("welcome-go"));
  assert.equal(ev.defaultPrevented, false);
  assert.equal(d.querySelector(".ss-back, .ss-card, [role=dialog]"), null);
});

test("nobody connected: ONE popup (the wallet's own chooser), no start sheet, then straight to the picks", async () => {
  const W = fake(), w = home({ wallet: W }), d = w.document;
  const ev = click(w, d.getElementById("welcome-go"));
  assert.equal(ev.defaultPrevented, true);
  assert.equal(d.querySelector(".ss-back, .ss-card"), null, "no extra sheet before the chooser");
  await tick(); await tick();
  assert.equal(W.calls.connect, 1, "the chooser opened once");
  assert.deepEqual(w.__went(), ["#pick-zone"]);
});

test("with KWallet.startGuest, Play free makes the guest at once (no chooser)", async () => {
  const W = fake({ startGuest: async () => { W.calls.startGuest++; W.address = "1Guest"; return W.address; } }), w = home({ wallet: W }), d = w.document;
  click(w, d.querySelector(".top .btn-play-free"));
  await tick(); await tick();
  assert.equal(W.calls.startGuest, 1);
  assert.equal(W.calls.connect, 0);
  assert.deepEqual(w.__went(), ["#pick-zone"]);
});

test("closing the chooser keeps the player on Home; a double tap opens it once", async () => {
  const W = fake({ connect: async () => { W.calls.connect++; return null; } }), w = home({ wallet: W }), d = w.document, go = d.getElementById("welcome-go");
  click(w, go); click(w, go);
  await tick(); await tick();
  assert.equal(W.calls.connect, 1);
  assert.deepEqual(w.__went(), []);
});

test("already connected, a modified click, or the demo: the plain link is followed", () => {
  const W = fake({ address: "1Someone" });
  let w = home({ wallet: W });
  assert.equal(click(w, w.document.getElementById("welcome-go")).defaultPrevented, false);
  w = home({ wallet: fake() });
  assert.equal(click(w, w.document.getElementById("welcome-go"), { ctrlKey: true }).defaultPrevented, false);
  w = home({ wallet: fake(), url: "https://knodegames.com/?demo" });
  assert.equal(click(w, w.document.getElementById("welcome-go")).defaultPrevented, false);
  w = home({ wallet: fake({ accounts: () => [{ address: "1A", kind: "kondor" }] }) });
  assert.equal(click(w, w.document.getElementById("welcome-go")).defaultPrevented, false, "a remembered account: header-wallet handles it");
});

test("a wallet error keeps the player on Home (the wallet shows its own message)", async () => {
  const W = fake({ connect: async () => { throw new Error("boom"); } }), w = home({ wallet: W });
  click(w, w.document.getElementById("welcome-go"));
  await tick(); await tick();
  assert.deepEqual(w.__went(), []);
});

test("start-sheet.js uses no network, storage or innerHTML", () => {
  assert.doesNotMatch(read("web/start-sheet.js"), /fetch\(|XMLHttpRequest|localStorage|sessionStorage|innerHTML|insertAdjacentHTML|eval\(/);
});

test("hub-ui.css is linked once, last before </head>, on every page with menus", () => {
  const pages = fs.readdirSync(path.join(APP, "web")).filter((f) => f.endsWith(".html"));
  let n = 0;
  for (const f of pages) {
    const s = read(`web/${f}`), menus = /<nav class="tabs"|<nav class="tabbar"/.test(s), links = s.split('href="hub-ui.css"').length - 1;
    if (!menus) { assert.equal(links, 0, f); continue; }
    assert.equal(links, 1, f); n++;
    assert.match(s, /<link rel="stylesheet" href="hub-ui.css">\s*<\/head>/, `${f}: last before </head>`);
  }
  assert.ok(n >= 24, `pages with the link: ${n}`);
});
