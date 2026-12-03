// The swap page's "can't reach the network" toast never shows a raw error such as "Unexpected token" (Hub, Thu 3 Dec; RL6 item 10).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const swap = fs.readFileSync(new URL("../../web/swap.js", import.meta.url), "utf8");

test("Swap toast on a failed live read is plain words with no error text", () => {
  assert.ok(swap.includes("Couldn't reach the Koinos network just now. Nothing was lost."));
  assert.ok(!/Couldn't reach the Koinos network: \$\{/.test(swap), "no raw error in the toast");
});
