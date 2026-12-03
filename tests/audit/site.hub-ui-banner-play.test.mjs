// Hub UI C: the "Play free" button in the top banner behaves like the big one (owner, 23 Nov; one popup since M-889), and stays a plain link without the script.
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

test("the banner Play free is a plain link, and with the script it opens no extra sheet", () => {
  // Repo Lens 4 R4-16 L-1: the games page week tile shows the platform week (KWeeks.short), not week + 1.
  assert.match(read("web/games.js"), /\$\("wk-num"\)\.textContent = window\.KWeeks \? window\.KWeeks\.short\(w\) : String\(w\);/);
  const dom = new JSDOM(read("web/index.html"), { runScripts: "outside-only", url: "https://knodegames.com/" });
  const w = dom.window, d = w.document, b = d.querySelector(".top .btn-play-free");
  assert.equal(b.tagName, "A");
  assert.equal(b.getAttribute("href"), "race.html#pick-zone");
  // UI Hub M-889 item 1: no start sheet any more; with the wallet layer it opens the wallet's one chooser (tested in R4-15).
  w.eval(read("web/start-sheet.js"));
  const e = new w.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
  b.dispatchEvent(e);
  assert.equal(e.defaultPrevented, false, "no wallet layer: plain link");
  assert.equal(d.querySelectorAll(".ss-card").length, 0);
});
