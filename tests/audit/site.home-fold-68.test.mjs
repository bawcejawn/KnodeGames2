// #68 (site review, 4 Dec): Home stays short. The explainers sit in one closed "How it works" box after the games,
// and Tonight's card is described as what it holds, not as "one pick from each open game".
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const APP = process.env.APP || ".";
const html = fs.readFileSync(`${APP}/web/index.html`, "utf8");
const welcome = html.slice(html.indexOf('id="view-welcome"'), html.indexOf("<!-- ───────────── PLAY"));
const css = fs.readFileSync(`${APP}/web/hub-ui.css`, "utf8");

test("Quick Call, the steps and 'What is Knode Games?' are inside one closed How it works box, after the games", () => {
  const open = welcome.indexOf('<details class="welcome-how home-how" id="home-how">');
  assert.ok(open > 0, "the box exists");
  assert.doesNotMatch(welcome.slice(open, open + 80), /\sopen[\s>]/, "closed by default");
  assert.match(welcome.slice(open), /^<details[^>]*>\s*<summary>How it works<\/summary>/);
  assert.ok(welcome.indexOf('id="welcome-games"') < open, "the games come first");
  const end = welcome.indexOf('<section class="vc" id="vault-card"');
  const box = welcome.slice(open, end);
  for (const part of ['id="quick-call"', 'class="how-strip"', 'class="welcome-why"', '<details class="welcome-how">']) assert.ok(box.includes(part), part);
  assert.equal((box.match(/<details\b/g) || []).length, (box.match(/<\/details>/g) || []).length, "the box closes before the pool card");
  assert.equal((welcome.match(/<summary>How it works<\/summary>/g) || []).length, 1);
  assert.doesNotMatch(welcome, /<h2 id="how-h">How it works<\/h2>/, "no second 'How it works' heading inside the box");
});

test("Tonight's card words do not promise a pick from every game", () => {
  assert.doesNotMatch(welcome, /from each open game|from every open game/);
  assert.match(welcome, /Tonight's card: tonight's quick calls on one screen, about 2 minutes\./);
  assert.match(welcome, /<b>Tonight's card<\/b><p>Tonight's quick calls, on one screen\. Free to play\.<\/p>/);
});

test("on a phone the Home game tiles are compact (icon beside the name, three lines at most), only on Home", () => {
  const m = css.match(/@media \(max-width: 480px\) \{\n  #welcome-games \{[\s\S]*?\n\}/);
  assert.ok(m, "phone block present");
  assert.match(m[0], /#welcome-games \.gtile p \{[^}]*-webkit-line-clamp: 3/);
  assert.match(m[0], /#welcome-games \.gtile\[data-game="daily-card"\] \{ grid-column: 1 \/ -1; \}/);
  for (const line of m[0].split("\n").slice(1, -1)) assert.match(line.trim(), /^#welcome-games/, "every rule is scoped to Home's game list");
});
