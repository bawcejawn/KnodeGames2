// Producer lookup (owner, 2 Dec): opening the page starts at the last 24 hours, whatever window was used last time.
// Only a link that names a window (a shared link) changes it. The window picker still offers 3 days, 7 days and the week.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const JS = fs.readFileSync(`${process.env.APP || "."}/web/node-page.js`, "utf8");
const HTML = fs.readFileSync(`${process.env.APP || "."}/web/node.html`, "utf8");

test("the page opens on Last 24 hours and does not recall an earlier window", () => {
  assert.match(HTML, /<option value="28800" selected>Last 24 hours<\/option>/);
  assert.doesNotMatch(JS, /recall\("nd-win"\)/, "no stored window is read back");
  assert.doesNotMatch(JS, /remember\("nd-win"/, "no window is stored");
  assert.match(JS, /w0 = q\.get\("w"\);/, "only the link's own window counts");
});

test("Last 7 days, Last 3 days and the week stay one tap away", () => {
  for (const v of ["86400", "201600", "week"]) assert.match(HTML, new RegExp(`<option value="${v}">`));
});
