// Block X page with within 5 / within 10 (RL7 note on #265): a board list in tenths ranks, shows and gives medals on pts10.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const js = fs.readFileSync(path.resolve(process.env.APP || ".", "web/blockx.js"), "utf8");
test("the page reads pts10 when a row has it: scored, medals and the points shown", () => {
  assert.match(js, /scored: \(r\) => \(r\.pts10 !== undefined \? r\.pts10 : r\.pts\) > 0/);
  assert.match(js, /const sc = \(r\) => \(r\.pts10 !== undefined \? r\.pts10 : r\.pts\);[^\n]*\n\s+const ok = rows\.filter\(\(r\) => r\.days >= 3 && sc\(r\) > 0\);/);
  assert.match(js, /if \(!p \|\| sc\(p\) !== sc\(r\) \|\| p\.correct !== r\.correct/);
  assert.match(js, /points: r\.pts10 !== undefined \? \(Number\(r\.pts10\) \|\| 0\) \/ 1000 : \(Number\(r\.pts\) \|\| 0\) \/ 100/);
});
