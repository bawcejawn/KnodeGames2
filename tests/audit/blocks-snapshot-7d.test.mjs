// Owner 7:05 PM, 2 Dec: the producer lookup's "Last 3 days" / "Last 7 days" read from the bot's snapshot, not the chain.
// The snapshot must reach back the page's full 7 days (plus the bot's lag), and the publish step's shape check and size
// cap must let that file through.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const bot = fs.readFileSync("bot/bot.ts", "utf8"), yml = fs.readFileSync(".github/workflows/bot.yml", "utf8"), page = fs.readFileSync("web/node-page.js", "utf8");
const snap = Number(/export const SNAPSHOT_BLOCKS = ([0-9_]+);/.exec(bot)[1].replace(/_/g, ""));
const maxBlocks = Number(/MAX_BLOCKS = ([0-9]+)/.exec(page)[1]);
const cap = Number(/assert 1000 <= n <= ([0-9]+) and len\(d\["dts"\]\)/.exec(yml)[1]);
const bytes = Number(/"\$\(stat -c %s "\$SNAP"\)" -gt ([0-9]+) \]/.exec(yml)[1]);

test("the snapshot covers the page's 7 days plus at least 2 hours of bot lag", () => {
  assert.ok(snap >= maxBlocks + 2400, `${snap} >= ${maxBlocks} + 2400`);
});
test("the publish step's shape check and size cap let a full snapshot through", () => {
  assert.ok(cap >= snap, `shape check allows ${cap} blocks`);
  assert.ok(bytes >= snap * 10, `size cap ${bytes} bytes fits ~9 bytes a block (measured: 508 KB for 57,600)`);
});
