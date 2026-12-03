// Bot review 2 Dec, bug 6: Tonight's card shows its rows before the slower chain read of the Mana meter finishes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync("web/daily-card.js", "utf8");
const body = js.slice(js.indexOf("async function refresh()"), js.indexOf("// ── render ──"));

test("refresh renders the cards once before readMeter, and again after it", () => {
  const first = body.indexOf("render();"), meter = body.indexOf("await readMeter();"), second = body.indexOf("render();", meter);
  assert.ok(first > 0 && first < meter, "first paint comes before the meter read");
  assert.ok(second > meter, "the status strip fills in after the meter read");
  assert.ok(body.indexOf("loaded = true;") < first, "loaded is set before the first paint");
});
