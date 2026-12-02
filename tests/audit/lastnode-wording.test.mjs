// Last Node page wording (owner, 23 Nov 2026, option A; M-454/M-463/M-494): "Last Node Standing" in solid letters and one
// spelling, the tagline, "unluckiest" (never "slowest") in the description, no stray "null" in "Your run".
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
const read = (f) => fs.readFileSync(new URL(`../../web/${f}`, import.meta.url), "utf8");
const html = read("lastnode.html"), css = read("lastnode.css"), js = read("lastnode.js");

test("the title is 'Last Node Standing' in solid letters, with the tagline", () => {
  assert.match(html, /<h1>Last Node <span>Standing<\/span><\/h1>/);
  assert.match(html, /<p class="ln-tagline">Every hour one node is knocked out\. Be on the last one\.<\/p>/);
  assert.match(html, /<title>Last Node Standing · Every hour one node is knocked out<\/title>/);
  assert.doesNotMatch(css, /text-stroke/);
  assert.doesNotMatch(css, /\.ln-hero h1 \{[^}]*text-transform/);
});

test("the cut is the unluckiest node, not the slowest", () => {
  assert.doesNotMatch(html, /slowest/i);
  assert.match(html, /<meta name="description" content="[^"]*unluckiest node is knocked out/);
});

test("labels spell the name one way, and 'Your run' never shows null", () => {
  assert.doesNotMatch(js, /"last node standing"|"The last node standing"/);
  assert.doesNotMatch(js, /"Play free"\) : null\)/);
});

test("DoD-4 share: 'Copy my race' text once a run is over, nothing while it runs, no gambling words", async () => {
  const { pathToFileURL } = await import("node:url");
  await import(pathToFileURL(new URL("../../web/lastnode-math.js", import.meta.url).pathname).href);
  const L = globalThis.KLastNode, name = (a) => `N-${a}`;
  assert.equal(typeof L.shareText, "function");
  assert.equal(L.shareText({ entered: true, node: "x", survived: 3, points: 3, out: 0, rode: false }, name, "Wed 1:00 AM"), "", "still riding");
  assert.equal(L.shareText({ entered: false }, name, "Wed 1:00 AM"), "");
  assert.equal(L.shareText({ entered: true, node: "x", survived: 9, points: 14, out: 0, rode: true, jumped: false }, name, "Wed 1:00 AM"),
    "Last Node Standing, the Wed 1:00 AM race: I rode N-x home. 9 cuts survived, 14 points.\nhttps://knodegames.com/lastnode.html");
  assert.equal(L.shareText({ entered: true, node: "y", survived: 1, points: 1, out: 2, rode: false }, name, "Wed 1:00 AM"),
    "Last Node Standing, the Wed 1:00 AM race: My node N-y was knocked out at cut 2. 1 cut survived, 1 point.\nhttps://knodegames.com/lastnode.html");
  assert.match(L.shareText({ entered: true, node: "x", survived: 9, points: 12, out: 0, rode: true, jumped: true }, name, "Wed 1:00 AM"), /home after a jump\./);
  assert.match(js, /parts\.push\(runCard\(st, df, res\), shareRow\(st, ev\)\)/, "the button shows under the finished run card");
  assert.match(js, /box\.replaceChildren\(\.\.\.parts\.filter\(Boolean\)\)/, "no 'null' text while there is nothing to share");
  assert.match(js, /"Copy my race"/);
  for (const w of ["bet", "wager", "odds", "jackpot", "pot"]) assert.doesNotMatch(js.slice(js.indexOf("function shareRow")), new RegExp(`\\b${w}\\b`, "i"));
});

test("DoD-4 standard page (1 Dec): Your run under the title, reference parts folded and closed", () => {
  const i = (s) => html.indexOf(s);
  assert.ok(i('id="event-box"') < i('id="me-box"') && i('id="me-box"') < i('id="arena"'), "Your run sits between the title and the arena");
  assert.match(html, /<details class="ln-panel ln-fold kg-more" id="field-box">/, "the Scouting report is a fold-out, closed");
  assert.match(html, /<details class="ln-panel explain ln-fold kg-more" id="how"[^>]*>/, "How it works is a fold-out, closed");
  assert.doesNotMatch(html, /<details[^>]*\bopen\b[^>]*id="(field-box|how)"/);
  assert.match(html, /<details class="ln-fold-note kg-more"><summary>How points and the two boards work<\/summary>/);
  assert.doesNotMatch(html, /ln-grid2/);
  for (const id of ["field-rows", "field-sub", "me", "me-who", "track", "ln-board", "board-box", "lastnode-stake"]) assert.ok(html.includes(`id="${id}"`), id);
});

test("DoD-4 arena: more than 7 nodes shows the leader, your node, the node at risk and the 4 nearest the cut", () => {
  const a = js.indexOf("  let lanesAll = false;"), b = js.indexOf("  function moreLanes(");
  const make = (all) => new Function(`${js.slice(a, b).replace("let lanesAll = false;", `let lanesAll = ${all};`)}\nreturn shortLanes;`)();
  const list = Array.from({ length: 12 }, (_, k) => ({ a: "n" + k }));
  const short = make(false)(list, ["n5", null]);
  assert.deepEqual(short.shown.map((x) => x.a), ["n0", "n5", "n8", "n9", "n10", "n11"]);
  assert.equal(short.hidden, 6);
  assert.equal(make(false)(list, [null, undefined]).shown.length, 5);
  assert.equal(make(true)(list, []).shown.length, 12, "Show all");
  assert.equal(make(false)(list.slice(0, 7), []).shown.length, 7, "7 or fewer: all shown");
  assert.match(js, /`Show all \$\{SL\.total\} nodes \(\$\{SL\.hidden\} more\)`/);
  assert.equal((js.match(/moreLanes\(track, SL\);/g) || []).length, 2, "both arena paths");
});

test("Last Node doc: week-7 rule, free-prize switch, hold gap and runbook", () => {
  const doc = fs.readFileSync(new URL("../../docs/games/LastNodeStanding.md", import.meta.url), "utf8");
  assert.match(doc, /FINAL_LUCK_FROM_WEEK = 7/);
  assert.match(doc, /off through week 6 and on from week 7/);
  assert.match(doc, /a held Last Node week rolls over/);
  assert.match(doc, /## If something goes wrong \(runbook\)/);
  assert.match(doc, /npm run prizes -- on 13 --send --from <week>/);
  assert.doesNotMatch(doc, /Paused \(D-113\)/);
});

test("follow-up to #269 (UI Hub, RL6): kit folds, short waiting line, no 'ruler' above the folds", () => {
  assert.equal((html.match(/<details class="[^"]*\bkg-more\b[^"]*"/g) || []).length, 3, "the three folds use the kit's More row");
  assert.doesNotMatch(css, /content: "Show"|content: "Hide"/, "the kit's › replaces Show / Hide");
  assert.match(html, /id="picks-soon">Picks open soon\. Watch the race meanwhile\.</);
  assert.doesNotMatch(js, /VHP ruler's field card/);
  assert.match(js, /nodes, from the field list \(VHP as of/);
});
