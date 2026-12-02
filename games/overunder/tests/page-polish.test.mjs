// D-1081 (pattern note, UI Hub): the More or Fewer page shows the next game first and folds the rest under one closed
// "More" row, gives each game ONE name style, and its one primary button is never grey when it can be pressed.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../../../web/overunder.js", import.meta.url), "utf8");

test("card mode (D-1094): one card at a time, Skip for now, All done, Your answers fold, 10 picks stop the cards", () => {
  assert.match(js, /const queue = draft\.size >= 10 \? \[\] : starts\.filter\(\(s\) => open\(s, now\) && !saved\.has\(s\) && !draft\.has\(s\)\)/);
  assert.match(js, /`Card \$\{doneN \+ 1\} of \$\{openN\}`/);
  assert.match(js, /"Skip for now"/);
  assert.match(js, /"All done for now"/);
  assert.match(js, /`Your answers \(\$\{answered\.length\}\)`/);
  assert.doesNotMatch(js, /draft\.size >= 10 && me\(\) && !sending\) send\(\)/, "RL3 / D-1095: never sends by itself");
  assert.match(js, /draft\.size >= 10 \? "Your 10 picks are ready: Send"/);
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

test("UI Hub (D-1095 wording): the Send bar is always in view and says 'Send my picks (N of 10)'", () => {
  assert.match(js, /\$\("ou-actions"\)\.classList\.toggle\("ready", true\);/);
  assert.match(js, /`Send my picks \(\$\{n\} of 10\)`/);
});

test("RL6 #276 (rule 16 / F1): the Mana estimate and who pays under Send, same words as Block X", () => {
  assert.match(js, /`\$\{est !== null \? `About \$\{est\.toFixed\(1\)\} Mana\. ` : ""\}Free while today's free Mana lasts; after that your own Mana pays\.`/);
  assert.match(js, /n \? `\$\{whoPays\(n\)\} Picks can't be changed once sent\.`/);
  assert.match(js, /BATCH = PICKS && gd && gd\.sponsor && gd\.sponsor\.batch \? \{ b: gd\.sponsor\.batch, k: `\$\{PICKS\}:8ce33c6c` \} : null;/);
  assert.doesNotMatch(js, /A first pick is free: Knode's Mana sponsor pays/);
});
