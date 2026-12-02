// D-1081 (pattern note, UI Hub): the More or Fewer page shows the next game first and folds the rest under one closed
// "More" row, gives each game ONE name style, and its one primary button is never grey when it can be pressed.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../../../web/overunder.js", import.meta.url), "utf8");

test("the next game first; the others in one closed kg-more row that keeps its state across re-renders", () => {
  assert.match(js, /el\("details", \{ class: "kg-more ou-more" \}, el\("summary", \{ text: `\$\{rest\.length\} more open game/);
  assert.match(js, /if \(moreOpen \|\| restStarts\.some\(\(s\) => draft\.has\(s\)\)\) more\.open = true;/);
  assert.match(js, /const lead = Math\.max\(0, starts\.findIndex\(\(s\) => open\(s, now\)\)\);/, "the card in front is the first OPEN game");
  assert.match(js, /more\.addEventListener\("toggle", \(\) => \{ moreOpen = more\.open; \}\)/);
  assert.doesNotMatch(js, /el\("details"[^)]*open: ""/, "never open on load by markup");
});
test("one name style on a game: the name alone, else the short address; the full label is the tooltip", () => {
  assert.match(js, /el\("p", \{ class: "ou-g-who", title: nameOf\(e\.producer\) \}, el\("b", \{ text: cardName\(e\.producer\) \}\)/);
});
test("the button is never grey when it can be pressed: with no wallet it says Connect a wallet and is enabled", () => {
  assert.match(js, /\$\("ou-send"\)\.disabled = sending \|\| \(me\(\) \? \(!picks \|\| n === 0\) : false\);/);
  assert.match(js, /!me\(\) \? "Connect a wallet" :/);
  assert.doesNotMatch(js, /"Connect to send"/);
});
