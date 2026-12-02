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
  assert.match(js, /BATCH_COST = PICKS && gd && gd\.sponsor && gd\.sponsor\.batch \? \{ b: gd\.sponsor\.batch, k: `\$\{PICKS\}:8ce33c6c` \} : null;/);
  assert.doesNotMatch(js, /A first pick is free: Knode's Mana sponsor pays/);
});

test("hotfix (RL6 audit 2 Dec): the page script parses (no name declared twice), so More or Fewer runs for every visitor", async () => {
  const { execFileSync } = await import("node:child_process");
  const os = await import("node:os"), path = await import("node:path");
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ou-parse-")), "overunder.mjs");
  fs.writeFileSync(tmp, js);
  execFileSync(process.execPath, ["--check", tmp]);   // throws on a SyntaxError such as a duplicate "BATCH"
  assert.match(js, /let BATCH_COST = null;/);
  assert.match(js, /const GAME = F\.GAME, BATCH = 10,/);
  assert.match(js, /p\.fresh\.slice\(0, BATCH\)/);
});

test("owner 3:45 PM: the page says why it shows only a few games; RL6: the next-game time is in ET", () => {
  const html = fs.readFileSync(new URL("../../../web/overunder.html", import.meta.url), "utf8");
  assert.match(html, /<p class="note ou-shared">Today's shared games: everyone sees the same few\. Your own cards, a new one for every player, are coming\.<\/p>/);
  assert.match(js, /`Next game starts \$\{hmET\(next\)\} · picks lock/);
  assert.match(js, /timeZone: "America\/New_York"/);
});
