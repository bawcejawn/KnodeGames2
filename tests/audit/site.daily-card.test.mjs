// Tonight's card (Daily Card chat): the page (web/daily-card.html + web/daily-card.js), run in jsdom with a fake chain.
// Checks the Phase 1 acceptance lines that need the page: only the next open game is on the card; a failed get_pick
// leaves that row out (never "no pick"); a partial send goes through send-picks.js, marks the day played, keyed to the
// address; no Change action; no betting words; text built with textContent only.
// Run: node --test tests/audit/site.daily-card.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { JSDOM } from "jsdom";
import * as OU from "../../games/overunder/math.js";
import * as D from "../../web/js/lib/daily-card-math.js";
import * as B from "../../web/js/lib/pick-basket.js";

const require = createRequire(import.meta.url);
const koilib = require("koilib");
const WEB = new URL("../../web/", import.meta.url);
// The page imports ./games/overunder/math.js, which only exists in the built site: build it into a temp folder once.
const SITE = fs.mkdtempSync(path.join(os.tmpdir(), "dc-site-"));
execFileSync(process.execPath, [new URL("../../tools/ci/assemble-site.mjs", import.meta.url).pathname, SITE], { stdio: "ignore" });
const read = (f) => fs.readFileSync(new URL(f, WEB), "utf8");
const html = read("daily-card.html"), js = read("daily-card.js");
const A = "1KVazyq4LZmX3N9wHbyyq4ES4qHU7HgqVp", P1 = "1LMV8EcRFLFGRMFSC7rKw3eQ3PSzLRRFmd";
const OU_DATA = "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/games-data/overunder/";
const idOf = (s) => "r" + String(Math.round((s - OU.WEEK0) / OU.SLOT)).padStart(5, "0");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 20000) { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("timed out"); await sleep(10); } }

/** The first round the page shows: its picks lock 60 s or more from now (the page's own rule, D.LOCK_HIDE_MS). Before
 *  choosing, wait out the few seconds around a lock minute, so the test and the page never pick different rounds. */
async function firstShown() {
  const near = () => OU.openStarts(Date.now()).some((s) => Math.abs(OU.locksAt(s) - Date.now() - 60000) < 10000);
  while (near()) await sleep(500);
  return OU.openStarts(Date.now()).find((s) => OU.locksAt(s) - Date.now() >= 60000);
}

/** Load the page with a fake wallet, fake Picks contract and fake sponsor. pickRead(round) returns the pick or throws. */
let loads = 0;
async function load({ pickRead, kind = "guest", abiFails = 0, seed = {}, noFiles = false, ownRc = null } = {}) {
  let abiLeft = abiFails, timer = null;
  const chain = new Map();   // round → number: what the fake chain holds after a send (read back by the page)
  const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ""), { url: "https://knodegames.com/daily-card.html", pretendToBeVisual: true });
  const w = dom.window, sent = [];
  const vb = (v) => { const o = []; v = BigInt(v); do { let x = Number(v & 0x7fn); v >>= 7n; if (v > 0n) x |= 0x80; o.push(x); } while (v > 0n); return o; };
  class Provider { async getAccountRc() { if (ownRc === null) throw new Error("no rc"); return String(ownRc); }
    async readContract({ entry_point }) {
    const b = entry_point === 0xda1fd8f5 ? [0x08, 1, 0x18, ...vb(2800000000n), 0x20, ...vb(20000000000n)] : [0x08, 1, 0x30, ...vb(4000000000n)];
    return { result: koilib.utils.encodeBase64url(new Uint8Array(b)) };
  } }
  class Contract { constructor() { this.functions = {
    get_pick: async ({ round }) => { const n = pickRead ? await pickRead(Number(round), chain) : (chain.get(Number(round)) ?? null); return { result: n ? { pick: { number: n, time: "1" } } : {} }; },
    pick: async (a) => ({ operation: { call_contract: { contract_id: "picks", entry_point: 0x8ce33c6c, args: JSON.stringify(a) } } }),
  }; } }
  const starts = OU.openStarts(Date.now());
  const files = new Map(starts.map((s) => [OU_DATA + `schedule/${idOf(s)}.json`, { v: 1, game: OU.GAME, round: idOf(s), start: s,
    body: { entry: OU.makeEntry({ start: s, producer: P1, w0: 1, w1: 2, l: 3, line: 57, form: 990000, madeAt: s - 200 * 60000 }) } }]));
  w.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith("picks-data/deployment.json")) return { ok: true, json: async () => JSON.parse(fs.readFileSync("picks-data/deployment.json", "utf8")) };
    if (u.endsWith("game-data/deployment.json")) return { ok: true, json: async () => JSON.parse(fs.readFileSync("game-data/deployment.json", "utf8")) };
    if (u.endsWith("picks.koilib.json")) { if (abiLeft > 0) { abiLeft--; return { ok: false, status: 503, json: async () => null }; } return { ok: true, json: async () => ({}) }; }
    if (!noFiles && files.has(u)) return { ok: true, json: async () => files.get(u) };
    return { ok: false, status: 404, json: async () => null };
  };
  w.koilib = { Provider, Contract, utils: koilib.utils };
  w.KWallet = { address: A, kind, init() {}, connect: async () => {}, label: () => "your wallet",
    send: async (label, ops) => { sent.push(ops); for (const o of ops) { const x = JSON.parse(o.call_contract.args); chain.set(Number(x.round), x.number); } return "tx1"; },
    sendBatch: async (label, ops) => { sent.push(ops); for (const o of ops) { const x = JSON.parse(o.call_contract.args); chain.set(Number(x.round), x.number); } return { id: "tx1", sent: ops.length, dropped: 0 }; } };
  w.KWeeks = { label: (x) => `Week ${x}`, of: (ms) => Math.floor((ms - 1792368000000) / 604800000) };
  for (const [k, v] of Object.entries(seed)) w.localStorage.setItem(k, v);
  for (const k of ["window", "document", "localStorage", "location", "HTMLElement"]) globalThis[k] = k === "window" ? w : w[k];
  globalThis.fetch = w.fetch;
  globalThis.setInterval = (fn) => { timer = fn; return 0; };   // kept, not run: a test calls it to stand in for "a minute later"
  // A fresh copy of the module each time, under its own file name in the same folder (a query string is not enough:
  // the tsx loader that npm test uses caches by path).
  const copy = path.join(SITE, `daily-card-t${++loads}.js`);
  fs.copyFileSync(path.join(SITE, "daily-card.js"), copy);
  await import(`file://${copy}`);
  return { w, doc: w.document, sent, starts, chain, minute: () => timer && timer() };
}

test("D-1095: every open More or Fewer game is on the card (not only the next); each says how long it is open", async () => {
  const { doc, starts } = await load({});
  await until(() => doc.querySelectorAll(".dc-row").length);
  assert.ok(starts.length >= 3, "3 or 4 games are open");
  assert.equal(doc.querySelectorAll(".dc-row").length, starts.filter((s) => OU.locksAt(s) - Date.now() >= 60000).length);
  assert.match(doc.querySelector(".dc-row h3").textContent, /^More or Fewer — the game at \d{1,2}:\d{2} (AM|PM) ET$/);
  assert.match(doc.getElementById("dc-status").textContent, /^Week \d+ · \w+day · 28 of 40 free Mana left · resets 7 PM ET$/);
  const of = doc.querySelector(".dc-row .dc-open-for");   // PR C: two short lines
  assert.equal(of.querySelectorAll("br").length, 1);
  assert.match(of.textContent, /^Locks in (\d+ h \d{2} min|\d+ min) \(\d{1,2}:\d{2} (AM|PM) ET\)\.Runs 12 hours, result about \d{1,2}:\d{2} (AM|PM) ET\.$/);
  assert.equal(doc.getElementById("dc-send").textContent, "Send my picks");
  assert.match(doc.getElementById("dc-hint").textContent, /Make at least one call to send\./);
});

test("a failed get_pick leaves that row out: it shows \"Couldn't check this call\" and nothing can be sent for it", async () => {
  const first = OU.roundOfStart(await firstShown());
  const { doc, sent } = await load({ pickRead: async (r) => { if (r === first) throw new Error("node down"); return null; } });
  await until(() => doc.querySelectorAll(".dc-row").length);
  const row = doc.querySelector(".dc-row");
  assert.match(row.textContent, /Couldn't check this call/);
  for (const b of row.querySelectorAll(".dc-choice")) assert.ok(b.hasAttribute("disabled"));
  assert.ok(doc.getElementById("dc-send").disabled);
  assert.equal(sent.length, 0);
});

test("D-1095 basket: picks wait on the page, ONE send for all, read back from the chain, saved per wallet only", async () => {
  const { doc, w, sent, chain } = await load({});
  await until(() => doc.querySelectorAll(".dc-row").length >= 2);
  const rows = doc.querySelectorAll(".dc-row");
  rows[0].querySelector(".dc-choice").click();               // ▲ More on the first game
  doc.querySelectorAll(".dc-row")[1].querySelectorAll(".dc-choice")[1].click();   // ▼ Fewer on the second
  assert.equal(sent.length, 0, "nothing is sent while choosing");
  assert.equal(doc.getElementById("dc-send").textContent, "Send my picks (2 of 10)");
  assert.match(doc.getElementById("dc-hint").textContent, /This send: about 1\.9 Mana · Knode.s Mana sponsor pays · 28 of 40 free Mana left/);
  assert.match(doc.querySelectorAll(".dc-row")[0].textContent, /In your picks: More\. Not sent yet\./);
  const saved = JSON.parse(w.localStorage.getItem(B.basketKey(A)));
  assert.equal(saved.picks.length, 2, "the basket is saved for this wallet");
  doc.getElementById("dc-send").click();
  const pop = await until(() => !doc.getElementById("dc-pop").hidden && doc.getElementById("dc-pop"));
  assert.equal(pop.querySelector("h3").textContent, "Send your 2 first picks?");
  [...pop.querySelectorAll("button")].find((b) => b.textContent === "Send").click();
  await until(() => sent.length);
  assert.equal(sent.length, 1, "one send for the whole basket");
  assert.equal(sent[0].length, 2);
  assert.equal(chain.size, 2);
  const done = await until(() => !doc.getElementById("dc-pop").hidden && /Picks sent/.test(doc.getElementById("dc-pop").textContent) && doc.getElementById("dc-pop"));
  assert.match(done.textContent, /Picks sent — 2 first picks are in\./);
  assert.match(done.textContent, /✓ More or Fewer \d/);
  assert.match(done.textContent, /Your 1-day streak is safe for today\./);
  assert.equal(JSON.parse(w.localStorage.getItem(B.basketKey(A))).picks.length, 0, "confirmed picks leave the basket");
  assert.deepEqual(D.parseState(w.localStorage.getItem(D.storageKey(A))).played, [D.dayOf(Date.now())]);
  assert.deepEqual([...Array(w.localStorage.length).keys()].map((i) => w.localStorage.key(i)).sort(), [B.basketKey(A), D.storageKey(A)].sort(), "nothing under any other key");
});

test("D-1095 basket: a pick the chain doesn't show after the send stays in the basket, with a plain line", async () => {
  const { doc, w } = await load({ pickRead: async () => null });     // the chain never shows the pick
  await until(() => doc.querySelectorAll(".dc-choice").length);
  doc.querySelector(".dc-choice").click();
  doc.getElementById("dc-send").click();
  const pop = await until(() => !doc.getElementById("dc-pop").hidden && doc.getElementById("dc-pop"));
  [...pop.querySelectorAll("button")].find((b) => b.textContent === "Send").click();
  const done = await until(() => !doc.getElementById("dc-pop").hidden && /didn't finish/.test(doc.getElementById("dc-pop").textContent) && doc.getElementById("dc-pop"));
  assert.match(done.textContent, /Not confirmed yet: More or Fewer .+ It stays in your picks; check My activity before you send it again\./);
  assert.doesNotMatch(done.textContent, /Nothing was sent|Not sent/);
  assert.equal(JSON.parse(w.localStorage.getItem(B.basketKey(A))).picks.length, 1);
});

test("D-1095 basket: on return the saved picks are back (\"N picks are waiting to send\"); a locked one is dropped with a note", async () => {
  const s0 = await firstShown();
  const ok = { key: `${OU.GAME}:${s0}`, game: OU.GAME, round: String(OU.roundOfStart(s0)), choice: String(OU.UNDER), locksAt: OU.locksAt(s0), label: "More or Fewer A", shown: "Fewer" };
  const old = { key: `${OU.GAME}:1`, game: OU.GAME, round: "1", choice: "1", locksAt: Date.now() - 3600000, label: "More or Fewer old", shown: "More" };
  const { doc, w } = await load({ seed: { [B.basketKey(A)]: JSON.stringify({ v: 1, picks: [ok, old] }) } });
  await until(() => doc.querySelectorAll(".dc-row").length);
  await until(() => /locked at/.test(doc.getElementById("dc-hint").textContent));
  assert.match(doc.getElementById("dc-hint").textContent, /2 picks are waiting to send\./);
  assert.match(doc.getElementById("dc-hint").textContent, /More or Fewer old: locked at .+ ET, not sent\./);
  assert.equal(doc.getElementById("dc-send").textContent, "Send my picks (1 of 10)");
  assert.equal(doc.querySelector(".dc-row .dc-choice[aria-pressed=\"true\"]").textContent, "▼ Fewer");
  assert.equal(JSON.parse(w.localStorage.getItem(B.basketKey(A))).picks.length, 1);
});

test("the page source: sends only through send-picks, no Change action, textContent only, no betting words, mobile rules", () => {
  assert.match(js, /from "\.\/js\/lib\/send-picks\.js"/);
  assert.match(js, /\bSP\.send\(/);
  assert.doesNotMatch(js, /\.send\(\s*[^)]*noSponsor|\bchanges: \[\.\.\./, "the card never sends a change");
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.doesNotMatch(js + html, /\bChange (my )?pick\b/i);
  const text = new JSDOM(html).window.document.querySelector("main").textContent;
  const strings = (js.match(/(["'`])(?:\\.|(?!\1).)*\1/g) || []).join(" ");
  assert.equal(D.hasBannedWords(text), false, "page text");
  assert.equal(D.hasBannedWords(strings), false, "script strings");
  assert.ok(html.indexOf('src="nav.js"') < html.indexOf('src="send-progress.js"'), "send-progress.js after nav.js");
  const css = read("daily-card.css");
  assert.match(css, /env\(safe-area-inset-bottom/);
  assert.doesNotMatch(css, /nowrap/);
  assert.match(css, /prefers-reduced-motion/);
  assert.equal(new JSDOM(html).window.document.querySelectorAll("main details.fold[open]").length, 0, "fold-outs closed on load");
  assert.equal(new JSDOM(html).window.document.querySelectorAll("main .page-box").length, 1, "one notice box (D-1026)");
});

test("RL7 C-2: if the first start can't reach the network, the minute timer tries again and Send comes back", async () => {
  const { doc, minute } = await load({ pickRead: async () => null, abiFails: 1 });
  await until(() => /Couldn't reach the Koinos network\. Trying again in a minute\./.test(doc.getElementById("dc-status").textContent));
  await until(() => doc.querySelectorAll(".dc-choice").length);
  doc.querySelector(".dc-choice").click();
  assert.ok(doc.getElementById("dc-send").disabled, "no Picks contract yet: Send stays off");
  await minute();
  await until(() => !doc.getElementById("dc-send").disabled);
  assert.match(doc.getElementById("dc-status").textContent, /free Mana left/);
});

test("words: Vault's money lines and RL6's replacements are in; the old lines are gone", () => {
  const all = html + js + read("js/lib/daily-card-math.js");
  for (const w of ["Free to play. A first pick is paid by Knode's Mana sponsor.",
    "Sunday is review day: results are checked, and rewards can be collected once the week's results are final (by Thursday).",
    "More Block X blocks and the full game pages. Optional. Your streak is safe either way.",
    "Same-producer bonus: a small extra line",
    "Your streak is saved in this browser for now. Keeping it across devices with a wallet comes later.",
    "still paid by the sponsor while today's free Mana lasts."]) assert.ok(html.includes(w), w);
  for (const old of ["No fees, ever", "paid from Monday", "Block Clock", "Thesis points", "if you have Mana left", "for now it stays in this browser"])
    assert.equal(all.includes(old), false, old);
  assert.equal((html.match(/<link rel="manifest" href="manifest\.webmanifest">/g) || []).length, 1);
});

test("RL7 L-1: a saved pick edited in storage to a choice the card doesn't offer is never signed", async () => {
  const s0 = await firstShown();
  const bad = { key: `${OU.GAME}:${s0}`, game: OU.GAME, round: String(OU.roundOfStart(s0)), choice: "9", locksAt: OU.locksAt(s0), label: "More or Fewer A", shown: "More" };
  const { doc, sent } = await load({ seed: { [B.basketKey(A)]: JSON.stringify({ v: 1, picks: [bad] }) } });
  await until(() => doc.querySelectorAll(".dc-row").length);
  doc.getElementById("dc-send").click();
  const pop = await until(() => !doc.getElementById("dc-pop").hidden && doc.getElementById("dc-pop"));
  [...pop.querySelectorAll("button")].find((b) => b.textContent === "Send").click();
  await until(() => !doc.getElementById("dc-pop").hidden && /didn't finish|Picks sent/.test(doc.getElementById("dc-pop").textContent));
  assert.equal(sent.length, 0, "nothing signed for a choice the card doesn't offer");
  assert.match(doc.getElementById("dc-pop").textContent, /Nothing was sent: those picks don't match an open call right now\./);
});

test("rule 16: before Send the bar says who pays (the sponsor for a guest; own Mana for a Kondor wallet holding selfPayMin or more)", async () => {
  const g = await load({});
  await until(() => g.doc.querySelectorAll(".dc-row .dc-choice").length);
  g.doc.querySelector(".dc-row .dc-choice").click();
  assert.match(g.doc.getElementById("dc-hint").textContent, /This send: about \d+\.\d Mana · Knode's Mana sponsor pays · 28 of 40 free Mana left/);
  const k = await load({ kind: "kondor", ownRc: 3100000000n });
  await until(() => k.doc.querySelectorAll(".dc-row .dc-choice").length);
  k.doc.querySelector(".dc-row .dc-choice").click();
  assert.match(k.doc.getElementById("dc-hint").textContent, /This send: about \d+\.\d Mana · your own Mana pays \(you have about 31\)/);
  assert.doesNotMatch(k.doc.getElementById("dc-hint").textContent, /sponsor pays/);
});

test("PR C: no dead end. With no open call the card says when the next one opens and offers Block X", async () => {
  const { doc } = await load({ noFiles: true });
  await until(() => /No call is open/.test(doc.getElementById("dc-rows").textContent));
  const box = doc.getElementById("dc-rows");
  assert.match(box.textContent, /^No call is open right now\. The next one opens at \d{1,2}:\d{2} (AM|PM) ET\. Play Block X meanwhile\./);
  const a = box.querySelector("a");
  assert.equal(a.getAttribute("href"), "blockx.html");
  assert.equal(a.textContent, "Play Block X");
});

test("PR C: Play the rest is a list of tiles, each one link with the game's own tagline from games.json", async () => {
  const { doc } = await load({});
  await until(() => doc.querySelectorAll("#dc-rest-list .dc-tile").length);
  const games = JSON.parse(fs.readFileSync("web/games.json", "utf8"));
  const list = Array.isArray(games) ? games : games.games || Object.values(games);
  for (const t of doc.querySelectorAll("#dc-rest-list .dc-tile")) {
    const g = list.find((x) => x.href === t.getAttribute("href"));
    const sub = t.querySelector("span").textContent;
    if (/^Game locking /.test(sub)) continue;   // a later More or Fewer game: its line is the lock time
    assert.ok(g, t.getAttribute("href"));
    assert.equal(sub, g.short);
  }
  assert.ok(doc.querySelectorAll("#dc-rest-list .dc-tile").length >= 5);
});
