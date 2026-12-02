// Fantasy page, players list: price movers (IDEAS #5, Wed 2 Dec 2026) and the 320 px fit of the list. Page only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const h = fs.readFileSync(`${APP}/web/fantasy.html`, "utf8");
const css = fs.readFileSync(`${APP}/web/fantasy.css`, "utf8");
const js = fs.readFileSync(`${APP}/web/fantasy.js`, "utf8");

// IDEAS #5 price movers: each price against last week's list (already loaded: weeks wNow-1..wNow+1), display only.
test("Price movers: ▲/▼ change from last week's price, 'new' when not on last week's list; nothing when unchanged", () => {
  const js = fs.readFileSync(`${APP}/web/fantasy.js`, "utf8"), css = fs.readFileSync(`${APP}/web/fantasy.css`, "utf8");
  assert.match(js, /const prevList = listOf\(weekOf\(l\.start\) - 1\), before = prevList \? priceMap\(prevList\) : null;/);
  assert.match(js, /if \(!before\.has\(r\.a\)\) return el\("span", \{ class: "fx-move new", title: "Not on last week's list", text: "new" \}\);/);
  assert.match(js, /if \(!d\) return null;/);
  assert.match(js, /el\("span", \{ class: "fx-price", text: String\(r\.price\) \}\), move\(r\)\)/);
  assert.match(css, /\.fx-move\.up \{ color: #b4232f; \}/);
  assert.match(css, /:root\[data-theme="dark"\] \.fx-move\.up/);
  const mv = js.slice(js.indexOf("const move = (r) =>"), js.indexOf("const move = (r) =>") + 600);
  assert.doesNotMatch(mv, /\b(bet|odds|wager|payout|pot)\b|×/i);
});

test("320 px: the players table's hidden header text and the search box stay inside the screen", () => {
  const css = fs.readFileSync(`${APP}/web/fantasy.css`, "utf8");
  assert.match(css, /\.fx-scroll \{ position: relative; \}/);
  assert.match(css, /\.fx-search \{ min-width: 0; max-width: 100%; box-sizing: border-box; \}/);
});
