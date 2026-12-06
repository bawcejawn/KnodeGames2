// Audit AB-058 switch-on (Library, 3 Dec 2026): game-data/deployment.json carries the results seal's PUBLIC key and the
// first vault week that must be sealed. A malformed key would make the vault bot hold every week, and a missing or
// non-whole week would make it hold weeks published before the key existed, so both are checked here.
// Run: node --test tests/audit/deployment-seal-key.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createPublicKey } from "node:crypto";

const dep = JSON.parse(fs.readFileSync(new URL("../../game-data/deployment.json", import.meta.url), "utf8"));

test("resultsSealKey is an Ed25519 public key (base64 SPKI DER), and nothing private", () => {
  assert.equal(typeof dep.resultsSealKey, "string");
  assert.match(dep.resultsSealKey, /^[A-Za-z0-9+/]+=*$/);
  const k = createPublicKey({ key: Buffer.from(dep.resultsSealKey, "base64"), format: "der", type: "spki" });
  assert.equal(k.type, "public");
  assert.equal(k.asymmetricKeyType, "ed25519");
  assert.doesNotMatch(JSON.stringify(dep), /PRIVATE KEY/);
});

test("resultsSealFromWeek is a whole vault week, so weeks published before the key never hold", () => {
  assert.ok(Number.isSafeInteger(dep.resultsSealFromWeek) && dep.resultsSealFromWeek >= 1, String(dep.resultsSealFromWeek));
});
