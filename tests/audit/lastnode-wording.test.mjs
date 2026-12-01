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
