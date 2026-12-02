// D-1081 (pattern note, UI Hub): the More or Fewer page shows the next game first and folds the rest under one closed
// "More" row, gives each game ONE name style, and its one primary button is never grey when it can be pressed.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../../../web/overunder.js", import.meta.url), "utf8");

test("card mode (D-1094): one card at a time, Skip for now, All done, Your answers fold, the 10th pick sends", () => {
  assert.match(js, /const queue = starts\.filter\(\(s\) => open\(s, now\) && !saved\.has\(s\) && !draft\.has\(s\)\)/);
  assert.match(js, /`Card \$\{doneN \+ 1\} of \$\{openN\}`/);
  assert.match(js, /"Skip for now"/);
  assert.match(js, /"All done for now"/);
  assert.match(js, /`Your answers \(\$\{answered\.length\}\)`/);
  assert.match(js, /if \(draft\.size >= 10 && me\(\) && !sending\) send\(\);/);
  assert.doesNotMatch(js, /el\("details"[^)]*open: ""/, "never open on load by markup");
  const css = fs.readFileSync(new URL("../../../web/overunder.css", import.meta.url), "utf8");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.ou-enter \{ animation: none; \} \}/);
});
test("one name style on a game: the name alone, else the short address; the full label is the tooltip", () => {
  assert.match(js, /el\("p", \{ class: "ou-g-who", title: nameOf\(e\.producer\) \}, el\("b", \{ text: cardName\(e\.producer\) \}\)/);
});
test("the button is never grey when it can be pressed: with no wallet it says Connect a wallet and is enabled", () => {
  assert.match(js, /\$\("ou-send"\)\.disabled = sending \|\| \(me\(\) \? \(!picks \|\| n === 0\) : false\);/);
  assert.match(js, /!me\(\) \? "Connect a wallet" :/);
  assert.doesNotMatch(js, /"Connect to send"/);
});
