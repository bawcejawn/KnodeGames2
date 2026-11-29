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
  w.say = (phase, text) => w.dispatchEvent(new w.CustomEvent("kwallet:status", { detail: { phase, text } }));
  return w;
}

test("every page with the wallet button loads send-progress.js right after header-wallet.js (and nav.js)", () => {
  let n = 0;
  for (const f of fs.readdirSync(path.join(APP, "web")).filter((x) => x.endsWith(".html"))) {
    const s = read(`web/${f}`);
    if (!s.includes('<script src="header-wallet.js"></script>')) { assert.ok(!s.includes("send-progress.js"), f); continue; }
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
  w.say("done");
  assert.equal(d.querySelector(".sp-text").textContent, "Done! It's on the chain.");
  assert.equal(d.querySelector(".sp-fill").style.width, "100%");
  w.say("sent"); w.say("failed");
  assert.equal(bar.hidden, true, "failed: the page's own message explains");
  w.say("bogus");
  assert.equal(bar.hidden, true, "unknown phases are ignored");
});

test("send-progress.js touches no wallet code, storage, network or HTML strings", () => {
  assert.doesNotMatch(js, /KWallet|\.send\(|localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest|innerHTML|insertAdjacentHTML|eval\(/);
});
