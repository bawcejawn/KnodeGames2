// Home: Tonight's card is one tap from the top (bot review 2 Dec, bug 7), and an empty Quick Call leaves no blank box.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync("web/index.html", "utf8"), css = readFileSync("web/hub-ui.css", "utf8");

test("Home hero has a Tonight's card button next to Play free, before Quick Call", () => {
  const hero = html.slice(html.indexOf('class="home-hero'), html.indexOf('id="quick-call"'));
  assert.match(hero, /id="welcome-go">Play free<\/a>/);
  assert.match(hero, /<a class="btn btn-ghost btn-big" href="daily-card\.html" id="welcome-tonight">Tonight's card<\/a>/);
});

test("Quick Call keeps no reserved height when it has no producers to show", () => {
  assert.match(css, /\.qc-picks:empty\s*\{\s*min-height:\s*0/);
});
