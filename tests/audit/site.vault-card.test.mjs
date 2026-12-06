// Hub: "The Knode pool" card (vault-card.js). It reads the checked stats file and shows the whole platform's staked VHP,
// each game's share, the block rewards so far (only once stats.json carries them, and only while fresh) and the time left.
// Read-only, plain text, no chain reads. Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const APP = process.env.APP || fileURLToPath(new URL("../..", import.meta.url));
const read = (f) => {
  const direct = path.join(APP, f);
  const nested = path.join(APP, "web", f);
  return fs.readFileSync(fs.existsSync(direct) ? direct : nested, "utf8");
};
const NOW = Date.UTC(2026, 10, 18, 12);   // Wed 18 Nov: Week 4
const stats = (extra = {}) => ({ v: 1, updated: new Date(NOW - 20 * 60000).toISOString(), week: { start: Date.UTC(2026, 10, 16), end: Date.UTC(2026, 10, 23) },
  staked: { total: 1500, games: [{ id: 1, name: "Daily Questions", vhp: 900 }, { id: 7, name: "Producer Race", vhp: 500 }, { id: 2, name: "Who Signs Block X", vhp: 100 }] },
  blocks: { vault24h: 96 }, ...extra });
function page(s, now = NOW) {
  const dom = new JSDOM('<section id="vault-card" hidden></section>', { runScripts: "outside-only" });
  const w = dom.window;
  w.eval(read("web/weeks.js")); w.eval(read("web/vault-card.js"));
  const ok = w.KVaultCard.draw(w.document.getElementById("vault-card"), JSON.parse(JSON.stringify(s)), now);
  return { w, ok, box: w.document.getElementById("vault-card"), text: w.document.getElementById("vault-card").textContent };
}

test("shows the pool's VHP, each game's share and the week's name", () => {
  const { ok, box, text } = page(stats());
  assert.equal(ok, true); assert.equal(box.hidden, false);
  assert.match(text, /The Knode pool/); assert.doesNotMatch(text, /vault/i, "it is called the pool"); assert.match(text, /Players' stake: 1,500 VHP in 3 games\./);   // Vault M-896 §2 words
  assert.match(text, /Week 4/);
  assert.match(text, /Daily Questions[\s\S]*60%/); assert.match(text, /Producer Race[\s\S]*33%/); assert.match(text, /Who Signs Block X[\s\S]*7%/);
  assert.match(text, /5 days|4d|5d/, "time left in the week");
  assert.match(text, /96[\s\S]*blocks made, last 24 h/);
});
test("block rewards: no tile (and never 'Counting…') until stats.json carries them; then the figure; never an old or last week's figure", () => {
  assert.doesNotMatch(page(stats()).text, /Counting|block rewards this week/);
  assert.doesNotMatch(page(stats({ rewards: { soFar: null } })).text, /Counting|block rewards this week/, "null = unknown, not 0");
  assert.match(page(stats()).text, /How the rewards are shared/); assert.match(page(stats()).text, /part of the rewards matches its part of the players' stake/);
  const r = page(stats({ rewards: { soFar: 12.5 } }));
  assert.match(r.text, /12\.5 VHP/); assert.match(r.text, /block rewards this week so far/); assert.doesNotMatch(r.text, /Counting/);
  assert.doesNotMatch(page(stats({ rewards: { soFar: 12.5 } }), NOW + 8 * 86400000).text, /12\.5 VHP/, "the week is over");
  assert.doesNotMatch(page(stats({ rewards: { soFar: 12.5 }, updated: new Date(NOW - 7 * 3600000).toISOString() })).text, /12\.5 VHP/, "older than 6 hours");
  assert.doesNotMatch(page(stats({ rewards: { soFar: -3 } })).text, /-3/);
  assert.doesNotMatch(page(stats({ rewards: { soFar: "9" } })).text, /block rewards this week|Counting/);
});
test("seed VHP (Vault M-896 §2): never added to the players' stake; shown separately in Vault's words once stats.json carries it", () => {
  const a = page(stats({ seed: { vhp: 21050 } })).text;
  assert.match(a, /Players' stake: 1,500 VHP in 3 games\./, "the players' figure leads, without the seed");
  assert.doesNotMatch(a, /22,550/, "the seed is never added in");
  assert.ok(a.indexOf("Players' stake") < a.indexOf("Platform seed"), "players first, seed after");
  assert.ok(a.includes("Platform seed: 21,050 VHP. The seed is owned by the platform and doesn't play. Its share of the block rewards pays the weekly free prizes first. The rest goes to the players who stake."));
  assert.doesNotMatch(a, /\bearn|returns?\b|APY|APR|per year|backs|guarantee/i);
  const b = page(stats()).text;
  assert.match(b, /Players' stake: 1,500 VHP/); assert.doesNotMatch(b, /seed/i);
  assert.doesNotMatch(page(stats({ seed: { vhp: -5 } })).text, /seed/i);
  assert.doesNotMatch(page(stats({ seed: { vhp: "170000" } })).text, /seed/i);
});
test("nothing true to show: the card stays hidden", () => {
  assert.equal(page(null).ok, false);
  assert.equal(page(stats({ staked: { total: 0, games: [] } })).ok, false);
  assert.equal(page(stats({ staked: undefined })).ok, false);
  assert.equal(page(stats()).w.document.getElementById("vault-card").hidden, false);
});
test("game names are plain text (no markup from data)", () => {
  const { box } = page(stats({ staked: { total: 10, games: [{ id: 1, name: "<img src=x onerror=1>", vhp: 10 }] } }));
  assert.equal(box.querySelector("img.vc-blocky") !== null, true);
  assert.equal(box.querySelectorAll("img").length, 1, "only Blocky is an image");
  assert.match(box.textContent, /<img src=x onerror=1>/);
});
test("source: no HTML from data, no storage or sending; the pages load it; no banned words", () => {
  const js = read("web/vault-card.js"), text = (js + read("web/vault-card.css")).toLowerCase();
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|eval\(|localStorage|sessionStorage|XMLHttpRequest|\.send\(/);
  assert.doesNotMatch(js.replace(/^\/\*[\s\S]*?\*\//, ""), /fetch\(/, "it reads through stats.js");
  for (const f of ["index.html", "stake.html"]) {
    const h = read(f);
    assert.match(h, /id="vault-card"/); assert.match(h, /vault-card\.css/); assert.match(h, /<script src="vault-card\.js">/);
    assert.ok(h.indexOf("stats.js") < h.indexOf("vault-card.js"), `${f}: stats.js first`);
  }
  assert.match(read("web/stake.html"), /connect-src[^;]*stats-data\//, "stake.html may read the stats file");
  const visible = js.replace(/^\/\*[\s\S]*?\*\//, "").match(/"[^"]*"|`[^`]*`/g).join(" ");
  assert.doesNotMatch(visible, /\b(bet|bets|odds|gambl\w*|earn\w*|returns?|guarantee\w*)\b/i);
  assert.ok(text.includes("#fff"));
});

// #85 (UI mock 5 Dec, Vault's wording): this week's rewards by game, from #391 `counted` and `rolled`; no per-person figure.
const gs = (rolled = 0) => [{ id: 7, name: "Producer Race", vhp: 500, counted: { week: 4, vhp: 300 }, rolled }, { id: 2, name: "Who Signs Block X", vhp: 100, counted: { week: 4, vhp: 100 }, rolled: 0 }, { id: 9, name: "Stopped Game", vhp: 400, counted: { week: 4, vhp: 0 }, rolled: 0 }];
test("rewards by game: slice of the COUNTED stake, 'about N VHP', a stopped game left out, carried line only when rolled > 0", () => {
  const a = page(stats({ staked: { total: 1000, games: gs(12) }, rewards: { soFar: 400 } })).text;
  assert.match(a, /This week's rewards by game/); assert.match(a, /400 VHP so far, not final/);
  assert.match(a, /Producer Race[\s\S]*about 300 VHP[\s\S]*75% of the counted stake · so far/); assert.match(a, /about 100 VHP[\s\S]*25% of the counted stake/);
  assert.match(a, /plus 12 VHP carried from earlier weeks \(no staked winner then\)/);
  assert.equal((a.match(/carried from earlier weeks/g) || []).length, 1, "only the game with rolled > 0");
  assert.doesNotMatch(a.slice(a.indexOf("rewards by game")), /Stopped Game/, "counts 0: not in the split");
  assert.match(a, /Shared by everyone staked in this game who wins\. More stake here means a smaller slice each\./);
  assert.match(a, /paid from the seed's part, smaller in a week it is short/);
  assert.match(a, /not for any one player/); assert.doesNotMatch(a, /\bearn|returns?\b|APY|APR|per year|guarantee|per person/i);
});
test("rewards by game: no VHP amounts until the figure is fresh; shares only; nothing when no counted stake", () => {
  const a = page(stats({ staked: { total: 1000, games: gs(0) } })).text;
  assert.match(a, /75%/); assert.doesNotMatch(a, /about \d/); assert.doesNotMatch(a, /carried from earlier/);
  assert.doesNotMatch(page(stats()).text, /rewards by game/, "older files without counted: no section");
});
