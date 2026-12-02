// UI Hub M-889 item 3: Home Quick Call. One practice call with no wallet, result from the real next block; plain words,
// a Retry on failure, Vault's pre-approved free-prize words exactly (M-896 section 3), and nothing signed, sent or stored.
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
const html = read("web/index.html"), js = read("web/quick-call.js");
const A = "1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", B = "1BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB", C = "1CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC", D = "1DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A pretend public node: head goes up by one each time it is read after a tap; block signers come from `who`. */
function page({ who = (h) => [A, A, A, B, B, C, D][h % 7], fail = false, stuck = false } = {}) {
  const dom = new JSDOM(html, { runScripts: "outside-only", url: "https://knodegames.com/" });
  const w = dom.window;
  let height = 1000, reads = 0;
  w.__calls = [];
  w.Provider = class {
    async getHeadInfo() { if (fail) throw new Error("down"); reads++; if (reads > 2 && !stuck) height++; return { head_topology: { height: String(height), id: "0xhead" } }; }
    async call(method, args) {
      w.__calls.push(method);
      if (fail) throw new Error("down");
      const from = Number(args.ancestor_start_height);
      return { block_items: Array.from({ length: args.num_blocks }, (_, i) => ({ block_height: String(from + i), block: { header: { signer: who(from + i) } } })) };
    }
  };
  w.eval(js.replace("POLL_MS = 1000", "POLL_MS = 5").replace("WAIT_MS = 30000", "WAIT_MS = 300"));
  return w;
}
async function until(fn, ms = 2000) { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error("timeout"); await sleep(5); } }

test("Home has the Quick Call card above How it works, hidden until its script runs, and loads its files", () => {
  assert.ok(html.indexOf('id="quick-call"') < html.indexOf('class="how-strip"'));
  assert.match(html, /<section class="qc" id="quick-call" aria-labelledby="qc-h" hidden>/);
  assert.match(html, /<script src="quick-call\.js"><\/script>/);
  assert.doesNotMatch(html, /quick-call\.css/, "D-1011: the styles live in hub-ui.css, no extra blocking stylesheet");
  assert.match(read("web/hub-ui.css"), /\.qc-picks \{/);
  const d = new JSDOM(html).window.document;
  assert.equal(d.getElementById("quick-call").hidden, true, "no script: no half-built card");
});

test("the explainer uses Vault's pre-approved words exactly, and explains the short names", () => {
  const strip = html.slice(html.indexOf('class="how-strip"'), html.indexOf("</section>", html.indexOf('class="how-strip"')));
  const text = strip.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  assert.match(text, /Pick which computer builds the next block\./);
  assert.match(text, /See the result in seconds\./);
  assert.ok(text.includes("Play free: in games with a free prize, the top 2 free players each week win VHP (2 and 1), guests included."));
  assert.ok(text.includes("A guest collects a prize after moving its wallet to Kondor."));
  assert.match(text, /VHP is the Koinos token the prizes are paid in\./);
  const card = html.slice(html.indexOf('id="quick-call"'), html.indexOf("</section>", html.indexOf('id="quick-call"')));
  assert.match(card, /They're called producers\./, "producer comes after its plain meaning");
  const shown = [...js.matchAll(/"([^"]*)"/g)].map((m) => m[1]).join(" ");
  assert.doesNotMatch(strip + card + shown, /\bearn|\breturns?\b|APY|APR|per year|\bbet|odds|wager|jackpot|gamble/i);
});

test("three choices from the last 40 blocks, most active first; a tap shows the real next block's builder", async () => {
  const w = page(), d = w.document;
  await until(() => d.querySelectorAll(".qc-pick").length === 3);
  assert.equal(d.getElementById("quick-call").hidden, false, "shown once its picks arrive (owner bot review bug 7)");
  const picks = [...d.querySelectorAll(".qc-pick")];
  assert.match(picks[0].textContent, /Built \d+ of the last 40 blocks/);
  assert.equal(picks[0].title, A, "the busiest producer first");
  picks[0].click();
  await until(() => d.querySelector(".qc-win, .qc-miss"));
  const out = d.getElementById("qc-out").textContent;
  assert.match(out, /Block 1,00\d was built by 1/);
  assert.match(out, /Practice calls don't count for points\./);
  assert.equal(d.querySelector(".qc-real").getAttribute("href"), "race.html#pick-zone");
  assert.ok(w.__calls.every((m) => m === "block_store.get_blocks_by_height"), "read-only calls only");
});

test("a right call says so; Call again reloads the choices", async () => {
  const w = page({ who: () => A }), d = w.document;
  await until(() => d.querySelectorAll(".qc-pick").length === 1);
  d.querySelector(".qc-pick").click();
  await until(() => d.querySelector(".qc-win"));
  assert.equal(d.querySelector(".qc-win").textContent, "You called it!");
  d.querySelector(".qc-again").click();
  await until(() => d.querySelector(".qc-pick") && !d.querySelector(".qc-pick").disabled);
});

test("L-1 (Repo Lens 4): picking a producer that did NOT build the next block says \"Not this time.\"", async () => {
  const w = page({ who: (h) => (h > 1000 ? B : A) }), d = w.document;   // A built the last 40; B builds the next one
  await until(() => d.querySelectorAll(".qc-pick").length === 1);
  assert.equal(d.querySelector(".qc-pick").title, A);
  d.querySelector(".qc-pick").click();
  await until(() => d.querySelector(".qc-win, .qc-miss"));
  assert.equal(d.querySelector(".qc-win"), null, "a wrong call never says You called it");
  assert.equal(d.querySelector(".qc-miss").textContent, "Not this time.");
  assert.match(d.getElementById("qc-out").textContent, /was built by 1BBBB/);
});

test("L-2 (Repo Lens 4): two quick taps start only one watch; the other buttons are disabled", async () => {
  const w = page(), d = w.document;
  await until(() => d.querySelectorAll(".qc-pick").length === 3);
  const [p0, p1] = d.querySelectorAll(".qc-pick");
  p0.click(); p1.click(); p0.click();
  await until(() => /You picked/.test(d.getElementById("qc-out").textContent));
  assert.equal((d.getElementById("qc-out").textContent.match(/You picked/g) || []).length, 1);
  assert.ok([...d.querySelectorAll(".qc-pick")].every((b) => b.disabled), "all choices locked during the watch");
  assert.ok(p0.classList.contains("on") && !p1.classList.contains("on"), "the first tap is the pick");
  await until(() => d.querySelector(".qc-win, .qc-miss"));
});

test("fix A (Repo Lens 3): \"You called it!\" has a dark-mode colour of 4.5:1 or more", () => {
  const css = read("web/hub-ui.css");
  assert.match(css, /@media \(prefers-color-scheme: dark\) \{ :root:not\(\[data-theme="light"\]\) \.qc-win \{ color: #5CCB9A; \} \}/);
  assert.match(css, /:root\[data-theme="dark"\] \.qc-win \{ color: #5CCB9A; \}/);
  const L = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i + 1, i + 3), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  assert.ok(ratio("#5CCB9A", "#1B1C22") >= 4.5, "dark card");
  assert.ok(ratio("#137a4b", "#FFFFFF") >= 4.5, "light card");
});

test("network down: a plain message and Retry, never a raw error", async () => {
  const w = page({ fail: true }), d = w.document;
  await until(() => d.querySelector(".qc-retry"));
  assert.equal(d.querySelector(".qc-err").textContent, "Couldn't reach the Koinos network just now. Nothing was lost.");
  assert.equal(d.getElementById("quick-call").hidden, true, "a chain that never answers leaves no empty card on Home (owner bot review bug 7)");
});

test("a block that never comes: a calm message and Retry", async () => {
  const w = page({ stuck: true }), d = w.document;
  await until(() => d.querySelector(".qc-pick"));
  d.querySelector(".qc-pick").click();
  await until(() => d.querySelector(".qc-retry"), 3000);
  assert.match(d.querySelector(".qc-err").textContent, /Nothing was lost/);
});

test("quick-call.js signs, sends and stores nothing, and builds no HTML strings", () => {
  assert.doesNotMatch(js, /KWallet|\.send\(|\.sign\(|signTransaction|localStorage|sessionStorage|indexedDB|innerHTML|insertAdjacentHTML|eval\(|fetch\(/);
});
