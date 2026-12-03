// Owner bot review bug 5 (Wed 2 Dec): leaderboard rows with class "top" (medals, board.js) picked up the site header's
// sticky + blurred style, so they stuck to the top of the screen and covered other rows. The header rules now name
// header.top only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const css = ["web/styles.css", "web/hub-ui.css"].map((f) => fs.readFileSync(f, "utf8")).join("\n");

test("no bare .top rule: the sticky header style applies to header.top only", () => {
  assert.doesNotMatch(css, /(^|[}\s,])\.top\s*(::?[a-z-]+\s*)?\{/m, "a bare .top { … } would also hit leaderboard rows");
  assert.match(css, /header\.top \{ position: sticky;/);
});

test("a leaderboard medal row is not sticky; the site header still is", () => {
  const dom = new JSDOM(`<!doctype html><style>${css}</style><header class="top"></header><table><tr class="top"><td>1</td></tr></table><span class="rank top">1</span>`);
  const d = dom.window.document, cs = (q) => dom.window.getComputedStyle(d.querySelector(q));
  assert.equal(cs("header.top").position, "sticky");
  assert.notEqual(cs("tr.top").position, "sticky");
  assert.notEqual(cs("span.rank.top").position, "sticky");
});
