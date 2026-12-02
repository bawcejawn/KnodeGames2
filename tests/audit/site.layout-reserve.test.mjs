// Speed, layout-jump PR: pages keep space for boxes that fill in after the first paint, so the page doesn't jump
// (layout shift). Lab, 390 px phone, 3 runs: games 0.49 -> 0.17, stake 0.42 -> 0.12, fantasy 0.38 -> 0.21.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const APP = process.env.APP || fileURLToPath(new URL("../..", import.meta.url));
const read = (f) => fs.readFileSync(path.join(APP, f), "utf8");
const css = read("web/hub-ui.css");

test("the main area is at least one screen tall, so the footer starts below the first screen", () => {
  assert.match(css, /\nmain \{ min-height: 100vh; min-height: 100svh; \}/);
});

test("the games list keeps a screen of space only while it shows the loading line", () => {
  assert.match(css, /#g-live:has\(> \.note:only-child\) \{ min-height: 100vh; min-height: 100svh; \}/);
  const html = read("web/games.html");
  assert.match(html, /<div class="glist" id="g-live"><p class="note">Loading the games…<\/p><\/div>/, "games.html starts with only the loading line");
});

test("Fantasy on a phone keeps space for the team slots and the Your move line while they are empty", () => {
  assert.match(css, /@media \(max-width: 640px\) \{ #fx-slots:empty \{ min-height: 380px; \} #fx-next:empty \{ min-height: 76px; \} \}/);
  const html = read("web/fantasy.html");
  assert.match(html, /<div class="fx-slots" id="fx-slots"><\/div>/, "fx-slots starts empty");
  assert.match(html, /id="fx-next"[^>]*><\/div>/, "fx-next starts empty");
});
