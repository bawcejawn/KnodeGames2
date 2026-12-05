// H2 (Audit-fix, AB-057 follow-up): the hourly bot emails the owner once for each Picks owner step that is announced and
// waiting (code upgrade, handover, new game), and when the owner on chain isn't the one picks-data/deployment.json records.
// Run: node --import tsx --test tests/audit/picks-watch.H2.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { picksViewOf, picksWatch } from "../../bot/code-watch.ts";

const OWNER = "1LMV8EcRFLFGRMFSC7rKw3eQ3PSzLRRFmd", OLD = "1635QUrBNDp7WqmFkRvrkGwjJXTtFvH717", EVIL = "1" + "E".repeat(33);
const SHA = "92d555d0680157854452e35162c1b1c5c100904996194b8c1c848df50e5e1c3d";
const ETA = Date.UTC(2026, 11, 5, 17, 0);
const run = (cfg: any, pending: any[] = [], file: any = { owner: OWNER, wasmSha256: SHA }) => {
  const out: [string, string][] = [];
  picksWatch(picksViewOf(cfg, pending), file, (k, t) => out.push([k, t]));
  return out;
};

test("H2: nothing waiting and the recorded owner: no email", () => {
  assert.deepEqual(run({ owner: OWNER, upgrade_eta: "0", pending_owner_eta: "0" }), []);
});

test("H2: an announced code upgrade is emailed once per hash and time, with the clear command", () => {
  const a = run({ owner: OWNER, upgrade_hash: "0x1220" + "ab".repeat(32), upgrade_eta: String(ETA) });
  assert.equal(a.length, 1);
  assert.equal(a[0][0], `picks-upgrade:0x1220${"ab".repeat(32)}:${ETA}`);
  assert.match(a[0][1], /can be uploaded from 2026-12-05 17:00 UTC/);
  assert.match(a[0][1], /npm run picks -- upgrade-clear \(dry run first\)/);
  // A hash with no time (cleared) is not waiting: no email.
  assert.deepEqual(run({ owner: OWNER, upgrade_hash: "0x1220" + "ab".repeat(32), upgrade_eta: "0" }), []);
});

test("H2: a handover to the planned new owner is a calm note; to anyone else it says cancel", () => {
  const planned = run({ owner: OLD, pending_owner: OWNER, pending_owner_eta: String(ETA) }, [], { nextOwner: OWNER });
  assert.equal(planned.length, 1); assert.match(planned[0][1], /the planned new owner/); assert.doesNotMatch(planned[0][1], /owner-cancel/);
  const other = run({ owner: OWNER, pending_owner: EVIL, pending_owner_eta: String(ETA) }, [], { owner: OWNER, nextOwner: OWNER });
  assert.equal(other.length, 1); assert.equal(other[0][0], `picks-handover:${EVIL}:${ETA}`);
  assert.match(other[0][1], /NOT the planned new owner/); assert.match(other[0][1], /npm run picks -- owner-cancel \(dry run first\)/);
});

test("H2: each announced game is emailed once, with the pause command", () => {
  const a = run({ owner: OWNER }, [{ game: { id: 20, name: "More or Fewer cards" }, eta: String(ETA) }, { game: { id: 21, name: "" }, eta: "0" }]);
  assert.deepEqual(a.map((x) => x[0]), [`picks-announce:20:${ETA}`, "picks-announce:21:0"]);
  assert.match(a[0][1], /can apply it from 2026-12-05 17:00 UTC/);
  assert.match(a[0][1], /npm run picks -- pause 20/);
});

test("Review R-373-1: a second announcement of the same game (a new eta, same name) gets a new key, so it emails again", () => {
  const first = run({ owner: OWNER }, [{ game: { id: 20, name: "More or Fewer Cards" }, eta: "1765000000000" }]);
  const again = run({ owner: OWNER }, [{ game: { id: 20, name: "More or Fewer Cards" }, eta: "1765100000000" }]);
  assert.notEqual(first[0][0], again[0][0]);
});

test("H2: an owner on chain that differs from the file is emailed; a file without an owner is not compared", () => {
  const a = run({ owner: EVIL });
  assert.equal(a.length, 1); assert.equal(a[0][0], `picks-owner:${EVIL}`); assert.match(a[0][1], /owner-sync/);
  assert.deepEqual(run({ owner: EVIL }, [], { nextOwner: OWNER }), [], "no recorded owner: nothing to compare");
});

test("H2: the hourly bot runs the Picks watch, read-only, and a failed read only waits an hour", () => {
  const src = fs.readFileSync(new URL("../../bot/bot.ts", import.meta.url), "utf8");
  assert.match(src, /picksWatch\(picksViewOf\(r\.cfg, r\.pending\), pd, ownerAlert\)/);
  assert.match(src, /couldn't read the Picks contract this run/);
  const reader = src.slice(src.indexOf("picksConfig: async"), src.indexOf("picksConfig: async") + 600);
  assert.match(reader, /get_config/); assert.match(reader, /list_pending/);
  assert.doesNotMatch(reader, /sign|send|Signer/i, "the reader only reads");
});
