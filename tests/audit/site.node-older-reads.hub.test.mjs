// Producer lookup (owner 2 Dec 7:05 PM): the page opens on the 24-hour view (inside the bot's 2-day snapshot, no older read);
// "Reading older blocks" only runs for 3 days / 7 days / the week, each request has an 8 s limit with the other node as backup,
// and the player can Cancel and keep what was read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync("web/node-page.js", "utf8"), html = readFileSync("web/node.html", "utf8");

test("the default window is 24 hours, which the 2-day snapshot covers", () => {
  assert.match(html, /<option value="28800" selected>Last 24 hours<\/option>/);
  assert.ok(28800 < 57600, "28,800 blocks is inside the snapshot's 57,600");
});

test("each block request is limited to 8 seconds and then goes to the other node", () => {
  assert.match(js, /READ_MS = 8000/);
  assert.match(js, /new lib\.Provider\(\["https:\/\/api\.koinos\.io"\]\)/);
  assert.match(js, /useBackup = !useBackup/);
  assert.match(js, /\.finally\(\(\) => clearTimeout\(timer\)\)/, "a request that answered must not flip the node later");
  const rr = js.slice(js.indexOf("async function readRange"), js.indexOf("The bot publishes the last two days"));
  assert.doesNotMatch(rr, /provider\.call\(/, "readRange goes through readBlocks");
  assert.match(rr, /readBlocks\(/);
});

test("Cancel appears only while older blocks are read, and a cancel keeps the shorter window", () => {
  const older = js.slice(js.indexOf("if (needFrom < B.from)"), js.indexOf("const cut = B.sig.length - MAX_BLOCKS"));
  assert.match(older, /id: "nd-cancel"/);
  assert.match(older, /finally \{ stop\.remove\(\); \}/);
  assert.match(older, /if \(!cancelRead\) throw err;/, "only a cancel is swallowed; real errors still show");
  assert.equal((js.match(/nd-cancel/g) || []).length, 1, "no Cancel on the new-blocks read");
});
