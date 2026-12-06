// D-1081 (owner feedback, Tue 1 Dec 9 PM): the VS page's pick list is an aligned grid of equal-height cards with one
// name style, a Select all / None row with a count, one primary button, and the "vs All" choice as a plain secondary.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const js = fs.readFileSync(new URL("../../../web/vs.js", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../../../web/vs.css", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("../../../web/vs.html", import.meta.url), "utf8");

test("the list is an aligned grid of equal-height cards; a name never wraps letter by letter", () => {
  assert.match(css, /\.vs-list \{[^}]*grid-auto-rows: 1fr/);
  assert.match(css, /\.vs-prod \{[^}]*min-height: 44px/);
  assert.match(css, /\.vs-prod span \{[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap/);
  assert.match(css, /\.vs-prod:has\(input:checked\)/, "a ticked card looks picked");
  assert.match(js, /el\("span", \{ text: cardName\(a\) \}\)/, "one name style on the cards: name alone, else short address");
});
test("Select all / None with a count; one primary button; vs All is a secondary (never looks disabled)", () => {
  assert.match(js, /"Select all"/); assert.match(js, /"Clear"/); assert.doesNotMatch(js, /"None"/, "RL3: \"None\" read as \"the pool node beats everyone\""); assert.match(js, /of \$\{roster\.rows\.length\} ticked/);
  assert.equal((js.match(/btn-primary/g) || []).length, 2, "Send (and the OK in the pop-up) only");
  assert.match(js, /class: "btn btn-ghost vs-all"[^\n]*"Or: Knode Games beats them all"/);
  assert.doesNotMatch(js, /class: "btn", onclick/);
});
test("short words: one-line lede, one kg-banner line, How it works folded", () => {
  assert.match(html, /<p class="vs-lede">Each day Knode Games plays every producer on the list\. Call each matchup: who will win\? Then send\.<\/p>/);
  assert.match(html, /<p class="kg-banner">Free test: practice only, no stake and no prizes\.<\/p>/);
  assert.match(html, /<details class="kg-more vs-card" id="how"><summary>How it works<\/summary>/, "How it works is a closed fold (RL6)");
  assert.doesNotMatch(html, /<details class="kg-more[^"]*" id="how" open/);
});

test("card mode (D-1094): one matchup at a time, Who will win?, Back, pool node beats all the rest, the list in a fold", () => {
  assert.match(js, /`Matchup \$\{step \+ 1\} of \$\{n\}`/);
  assert.match(js, /"Who will win\?"/);
  assert.match(js, /"Knode Games beats all the rest"/);
  assert.match(js, /"Each matchup's line stays hidden until picks lock\. You see names and this week's blocks only\."/, "nothing of the line before lock (owner answer 3)");
  assert.match(js, /el\("details", \{ class: "kg-more vs-listfold" \}, el\("summary", \{ text: "Pick from the full list" \}\)/);
  assert.match(js, /`All \$\{n\} matchups seen`/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.vs-enter \{ animation: none; \} \}/);
  assert.doesNotMatch(js.replace(/\/\*[\s\S]*?\*\//g, ""), /fpct|multiplier/i, "the page never reads a line before lock");
});

test("Send bar (D-1095 + RL3 #276 rule): 'Send my picks (N of 10)', always in view, fixed above the tab bar on a phone (not sticky)", () => {
  assert.match(js, /`Send my picks \(\$\{Math\.min\(sendable\(\)\.length, 10\)\} of 10\)`/);
  assert.match(js, /p\.fresh\.slice\(0, 10\)/, "max 10 per send");
  assert.match(css, /@media \(max-width: 760px\) \{ \.vs-send \{ position: fixed; left: 0; right: 0; bottom: calc\(66px \+ env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(css, /main \{ padding-bottom: calc\(66px \+ 110px\); \}/);
  assert.doesNotMatch(css, /\.vs-send \{[^}]*sticky/);
});

test("RL6 #292: one name for our side (\"Knode Games\") and rule 16: who pays + the estimate under Send", () => {
  const words = js.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  assert.doesNotMatch(words, /"[^"]*[Oo]ur pool node beats|count as a pool node win|beat our pool node/);
  assert.match(js, /"Knode Games beats all the rest"/);
  assert.match(js, /"Ready to send\. Matchups you haven't called count as a Knode Games win\."/);
  assert.match(js, /`\$\{est !== null \? `About \$\{est\.toFixed\(1\)\} Mana\. ` : ""\}Free while today's free Mana lasts; after that your own Mana pays\.`/);
  assert.match(js, /el\("small", \{ class: "vs-pays", id: "vs-pays", text: whoPays\(Math\.min\(sendable\(\)\.length, 10\)\) \}\)/);
  assert.match(js, /\[whoPays\(batch\.length\)\]/);
  assert.doesNotMatch(js, /A first pick is free: Knode's Mana sponsor pays/);
});

test("RL3 #292: lede says call each matchup; producer side shows its blocks this week (Ruler file), never a line before lock", () => {
  assert.match(html, /<p class="vs-lede">Each day Knode Games plays every producer on the list\. Call each matchup: who will win\? Then send\.<\/p>/);
  assert.match(js, /const PRODUCERS = "https:\/\/raw\.githubusercontent\.com\/bawcejawn\/KnodeGames2\/vhp-data\/p\/producers\.json";/);
  assert.match(js, /el\("small", \{ class: "vs-stat", text: statLine\(a\) \}\)/);
  assert.match(js, /`\$\{STATS\.get\(a\)\} block\$\{STATS\.get\(a\) === 1 \? "" : "s"\} this week`/);
  // statsOf reads only blocksWeek (never share, form, line or multiplier)
  const body = js.slice(js.indexOf("const statsOf"), js.indexOf("const statLine"));
  assert.match(body, /r\.blocksWeek/); assert.doesNotMatch(body, /share|form|line|mult/i);
});

test("RL6 #292 ab7b54f CHANGE + Vault nit + UI Hub SHOULD: 'No blocks this week'; the hidden-line note names this week's blocks; one name on our side (no small 'our pool node')", async () => {
  assert.match(js, /: "No blocks this week"\);/);
  assert.doesNotMatch(js, /No blocks in the last day/);
  assert.doesNotMatch(js, /text: "our pool node"/);
  const { execFileSync } = await import("node:child_process");
  const os = await import("node:os"), path = await import("node:path");
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "vs-parse-")), "vs.mjs");
  fs.writeFileSync(tmp, js); execFileSync(process.execPath, ["--check", tmp]);   // the page script parses (audit item 1 lesson)
});

test("RL3 #292 6be42624 CHANGE: the page's connect-src allows the Ruler's producers file, so the browser can fetch it", () => {
  const csp = html.match(/connect-src ([^;"]*)/)[1].split(/\s+/);
  const url = js.match(/const PRODUCERS = "([^"]+)"/)[1];
  assert.ok(csp.some((src) => src.endsWith("/") && url.startsWith(src)), `connect-src must cover ${url}`);
  assert.ok(csp.includes("https://raw.githubusercontent.com/bawcejawn/KnodeGames2/vhp-data/p/"));
});
