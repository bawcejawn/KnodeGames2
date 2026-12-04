// Home's "can't reach the network" toast never shows a raw error such as "Unexpected token" (Hub, Thu 3 Dec).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync(new URL("../../web/app.js", import.meta.url), "utf8");

test("Home toast on a failed live read is plain words with no error text", () => {
  assert.ok(app.includes("Couldn't reach the Koinos network just now. Nothing was lost."));
  assert.ok(!/Couldn't reach the Koinos network: \$\{/.test(app), "no raw error in the toast");
});
