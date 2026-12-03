// RL6 audit #4 (Wed 2 Dec): when koilib from jsdelivr fails to load, Survivor, Last Node and Race say so with Reload
// instead of "Reading the chain…" forever.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const JS = fs.readFileSync("web/lib-check.js", "utf8");
const PAGES = ["survivor", "lastnode", "race"];

function run(withLib) {
  const dom = new JSDOM('<!doctype html><p class="status" id="status">Reading the chain…</p>', { runScripts: "outside-only", url: "https://knodegames.com/survivor.html" });
  const w = dom.window;
  if (withLib) w.koinos = { Provider: function () {} };
  w.eval(JS);
  return w;
}

test("lib check: no koilib → the plain message and a Reload button; with koilib nothing changes", async () => {
  const off = run(false);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(off.document.getElementById("status").textContent, "Couldn't load the game code. Check your connection or ad-blocker, then reload.");
  const b = off.document.getElementById("kg-lib-reload");
  assert.ok(b, "Reload button");
  assert.equal(b.textContent, "Reload");
  assert.equal(off.KG_NO_CHAIN_LIB, true);
  off.dispatchEvent(new off.Event("load"));
  assert.equal(off.document.querySelectorAll("#kg-lib-reload").length, 1, "one button only");
  const on = run(true);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(on.document.getElementById("status").textContent, "Reading the chain…");
  assert.equal(on.document.getElementById("kg-lib-reload"), null);
});

test("lib check: loaded after koilib and before the page script on Survivor, Last Node and Race; safe by construction", () => {
  for (const p of PAGES) {
    const html = fs.readFileSync(`web/${p}.html`, "utf8");
    const lib = html.indexOf("npm/koilib@"), chk = html.indexOf('<script src="lib-check.js"></script>');
    const page = Math.max(html.indexOf(`src="${p}.js"`), html.indexOf(`src="${p}.js"`));
    assert.ok(lib > 0 && chk > html.indexOf("<script src=\"https://cdn.jsdelivr.net/npm/koilib@") && page > chk, p);
    assert.match(html, /id="status"/, p);
  }
  assert.doesNotMatch(JS, /innerHTML|fetch\(|KWallet|XMLHttpRequest/);
});
