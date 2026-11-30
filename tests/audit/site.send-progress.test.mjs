// UI Hub M-904 item 4: the send progress line. Display only; it listens for wallet.js's "kwallet:status" event (Hub W1)
// and shows nothing until that event fires. It is loaded right after header-wallet.js (and nav.js where it follows) on every page that has the wallet button.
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
const js = read("web/send-progress.js");

function page() {
  const w = new JSDOM("<!doctype html><html><head></head><body></body></html>", { runScripts: "outside-only", url: "https://knodegames.com/race.html" }).window;
  w.eval(js);
  w.say = (phase, text, more = {}) => w.dispatchEvent(new w.CustomEvent("kwallet:status", { detail: { phase, text, ...more } }));
  return w;
}

test("every page with the wallet button loads send-progress.js right after header-wallet.js (and nav.js)", () => {
  let n = 0;
  for (const f of fs.readdirSync(path.join(APP, "web")).filter((x) => x.endsWith(".html"))) {
    const s = read(`web/${f}`);
    if (!s.includes('<script src="header-wallet.js"></script>')) { assert.ok(!s.includes("send-progress.js"), f); continue; }
    // Home is at its 25-script budget (Speed, D-982): no progress line there until the Library frees a slot (M-997 reply).
    if (f === "index.html") { assert.ok(!s.includes("send-progress.js"), "Home: not loaded (script budget)"); continue; }
    assert.match(s, /<script src="header-wallet\.js"><\/script>\s*(<script src="nav\.js"><\/script>\s*)?<script src="send-progress\.js"><\/script>/, f);
    n++;
  }
  assert.ok(n >= 20, `pages: ${n}`);
});

test("nothing shows until wallet.js fires the event", () => {
  const w = page();
  assert.equal(w.document.querySelector(".sp-bar"), null);
});

test("signing, then sent with a moving line, then done hides itself; failed hides at once", async () => {
  const w = page(), d = w.document;
  w.say("signing");
  const bar = d.querySelector(".sp-bar[role=status][aria-live=polite]");
  assert.ok(bar && !bar.hidden);
  assert.equal(d.querySelector(".sp-text").textContent, "Confirm in your wallet…");
  w.say("sent");
  assert.match(d.querySelector(".sp-text").textContent, /Waiting for the next block \(about 15–20 seconds\)/);
  w.say("done", "", { inBlock: true });
  assert.equal(d.querySelector(".sp-text").textContent, "Done! It's on the chain.");
  assert.equal(d.querySelector(".sp-fill").style.width, "100%");
  w.say("sent"); w.say("failed");
  assert.equal(bar.hidden, true, "failed: the page's own message explains");
  w.say("bogus");
  assert.equal(bar.hidden, true, "unknown phases are ignored");
});

test("Repo Lens 4 (M-980): \"on the chain\" only when inBlock is true; otherwise \"Sent. It can take a minute to show.\"", () => {
  for (const more of [{}, { inBlock: false }, { inBlock: "yes" }, { inBlock: 1 }]) {
    const w = page(), d = w.document;
    w.say("sent"); w.say("done", "", more);
    assert.equal(d.querySelector(".sp-text").textContent, "Sent. It can take a minute to show.", JSON.stringify(more));
    assert.doesNotMatch(d.querySelector(".sp-text").textContent, /on the chain/);
    w.say("failed");
  }
  const w = page(), d = w.document;
  w.say("done", "", { inBlock: true });
  assert.equal(d.querySelector(".sp-text").textContent, "Done! It's on the chain.");
  w.say("failed");
});

test("Repo Lens 4 (M-980) + M-997: a guest send says \"Sending…\" (KWallet.kind is \"guest\"), a wallet send says \"Confirm in your wallet…\"", () => {
  const w = page(), d = w.document;
  w.KWallet = { kind: "guest" };
  w.say("signing");
  assert.equal(d.querySelector(".sp-text").textContent, "Sending…");
  w.KWallet = { kind: "kondor" };
  w.say("signing");
  assert.equal(d.querySelector(".sp-text").textContent, "Confirm in your wallet…");
  delete w.KWallet;
  w.say("signing", "", { guest: true });
  assert.equal(d.querySelector(".sp-text").textContent, "Confirm in your wallet…", "no wallet layer: wallet words; an event field can't fake a guest");
  w.say("failed");
});

test("only our own plain words, never the event's detail.text (Hub, M-929)", () => {
  const w = page(), d = w.document;
  w.say("signing", "<b>RAW ERROR 0x12</b>");
  assert.equal(d.querySelector(".sp-text").textContent, "Confirm in your wallet…");
  w.say("sent", "rpc timeout at node 3");
  assert.doesNotMatch(d.querySelector(".sp-text").textContent, /rpc|timeout|node 3/);
  w.say("failed");   // stops the moving line's timer
  assert.doesNotMatch(js, /d\.text|detail\.text/, "the event text is never read");
});

test("on phones the line sits above the bottom menu (nav.tabbar 66 px, shown at 760 px and below; Repo Lens 3/4, M-929)", () => {
  assert.ok(js.includes("@media (max-width:760px){.sp-bar{bottom:calc(66px + 10px + env(safe-area-inset-bottom,0px))}}"));
  assert.match(read("web/styles.css"), /@media \(max-width: 760px\) \{[^]*?\.tabbar \{ display: grid;/, "the tab bar's own breakpoint");
});

test("send-progress.js changes no wallet code (reads KWallet.kind only), no storage, network or HTML strings", () => {
  assert.deepEqual([...new Set(js.match(/KWallet\.\w+/g))], ["KWallet.kind"], "only KWallet.kind is read");
  assert.doesNotMatch(js, /KWallet\.(send|connect|init|status)|KWallet\s*=|\.send\(|localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest|innerHTML|insertAdjacentHTML|eval\(/);
});
