// D-1112 / task #72: every game page gets ONE small "Share this game" link (web/nav.js) that shares that page's own
// address (no query, no hash, so never a wallet address or a view), with the game's words from games.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");

const APP = process.env.APP || ".";
const read = (f) => fs.readFileSync(path.join(APP, f), "utf8");
const games = JSON.parse(read("web/games.json")).games;
const nav = read("web/nav.js");
const ADDR = /1[1-9A-HJ-NP-Za-km-z]{33}/;

test("the share words in nav.js are games.json's name and short line, word for word, for every game", () => {
  const block = nav.slice(nav.indexOf("const GAMES = {"), nav.indexOf("};", nav.indexOf("const GAMES = {")));
  const rows = [...block.matchAll(/"([a-z.#-]+)": \["([a-z-]+)", "([^"]+)", "([^"]+)"\]/g)].map((m) => ({ key: m[1], id: m[2], name: m[3], short: m[4] }));
  for (const g of games) {
    const r = rows.find((x) => x.id === g.id);
    assert.ok(r, `${g.id} has a share link`);
    assert.equal(r.key, g.href, `${g.id}: shared page is its games.json href`);
    assert.equal(r.name, g.name); assert.equal(r.short, g.short);
  }
  assert.ok(rows.some((r) => r.id === "all" && r.key === "games.html"));
});

async function open(page, href, { share = true } = {}) {
  const dom = new JSDOM(read(`web/${page}.html`), { url: href, runScripts: "outside-only" });
  const w = dom.window, calls = [], copied = [];
  if (share) Object.defineProperty(w.navigator, "share", { value: async (d) => { calls.push(d); }, configurable: true });
  Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  w.eval(nav);
  return { w, d: w.document, calls, copied };
}
const click = (w, el) => el.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));

test("every game page gets exactly one link; it shares only origin + path with the game's words", async () => {
  for (const g of games.filter((x) => x.href.endsWith(".html"))) {
    const { w, d, calls } = await open(g.href.replace(".html", ""), `https://knodegames.com/${g.href}?w=1AzRQzAbCdEfGhJkLmNpQrStUvWxYz1234#pick`);
    const links = d.querySelectorAll(".share-link");
    assert.equal(links.length, 1, g.id);
    assert.equal(links[0].getAttribute("href"), `https://knodegames.com/${g.href}`, g.id);
    click(w, links[0]);
    assert.equal(calls.length, 1, g.id);
    assert.deepEqual({ ...calls[0] }, { title: g.name, text: `${g.name} on Knode Games: ${g.short}`, url: `https://knodegames.com/${g.href}` });
    assert.doesNotMatch(calls[0].url, /[?#]/); for (const v of Object.values(calls[0])) assert.doesNotMatch(v, ADDR);
  }
});

test("it sits at the end of the page's own links row when there is one, else as one line at the end of the page", async () => {
  const s = await open("survivor", "https://knodegames.com/survivor.html");
  assert.match(s.d.querySelector(".sv-links").textContent, /Block count · Share this game ↗$/);
  const r = await open("race", "https://knodegames.com/race.html");
  const line = r.d.querySelector("main > p.share-line:last-child");
  assert.ok(line && line.querySelector(".share-link"), "Race: one quiet line at the end of <main>");
});

test("Daily Questions shares Home's #play; the All Games page shares itself; other pages get none", async () => {
  const q = await open("index", "https://knodegames.com/index.html#results");
  const a = q.d.querySelectorAll(".share-link");
  assert.equal(a.length, 1);
  assert.equal(a[0].getAttribute("href"), "https://knodegames.com/index.html#play");
  assert.ok(q.d.getElementById("view-play").contains(a[0]), "only in the Questions view");
  const all = await open("games", "https://knodegames.com/games.html");
  assert.equal(all.d.querySelector(".share-link").textContent, "Share Knode Games ↗");
  for (const p of ["stake", "swap", "get"]) {
    const o = await open(p, `https://knodegames.com/${p}.html`);
    assert.equal(o.d.querySelector(".share-link"), null, p);
  }
});

test("without a Share sheet it copies the link and says so", async () => {
  const { w, d, calls, copied } = await open("vs", "https://knodegames.com/vs.html", { share: false });
  click(w, d.querySelector(".share-link"));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls.length, 0);
  assert.deepEqual([...copied], ["https://knodegames.com/vs.html"]);
  assert.equal(d.querySelector(".share-note").textContent, " Link copied.");
});
