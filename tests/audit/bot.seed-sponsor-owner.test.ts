// Seed Sponsor (vault v6.2): the owner's two settings in the bot tool. Offline: no keys, no network.
// seed-min <VHP> → set_min_sponsor; seed-hide / seed-show <wallet> → set_sponsor_hidden. Dry run unless --send (act()).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { seedSponsorCall } from "../../bot/bot.ts";
import { loadAbi } from "../../bot/chain.ts";

const W = "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr";

test("seed-min: whole VHP in 8-decimal units; never 0, never a fraction, never missing", () => {
  const c = seedSponsorCall("seed-min", "500");
  assert.equal(c.method, "set_min_sponsor");
  assert.deepEqual(c.args, { min_sponsor_vhp: "50000000000" });
  assert.match(c.note, /at least 500 VHP/);
  assert.match(c.note, /every withdrawal are not affected/);
  assert.equal(seedSponsorCall("seed-min", "1").args.min_sponsor_vhp, "100000000");
  assert.throws(() => seedSponsorCall("seed-min", "0"), /never be 0/);
  assert.throws(() => seedSponsorCall("seed-min", "1.5"), /whole numbers only/);
  assert.throws(() => seedSponsorCall("seed-min", undefined), /missing VHP/);
  assert.throws(() => seedSponsorCall("seed-min", "--send"), /missing VHP/);
});

test("seed-hide / seed-show: one wallet address, hidden true / false", () => {
  assert.deepEqual(seedSponsorCall("seed-hide", W), { method: "set_sponsor_hidden", args: { sponsor: W, hidden: true }, note: seedSponsorCall("seed-hide", W).note });
  assert.equal(seedSponsorCall("seed-show", W).args.hidden, false);
  assert.match(seedSponsorCall("seed-hide", W).note, /Anonymous Donor/);
  assert.throws(() => seedSponsorCall("seed-hide", "not-an-address"), /not a Koinos wallet address/);
  assert.throws(() => seedSponsorCall("seed-show", undefined), /missing the sponsor's wallet address/);
  assert.throws(() => seedSponsorCall("seed-hide", "--send"), /missing/);
  assert.throws(() => seedSponsorCall("seed-other", W), /not a Seed Sponsor command/);
});

test("both methods exist in the vault ABI as owner writes, with the argument names the tool sends", () => {
  const abi = loadAbi();
  for (const m of ["set_min_sponsor", "set_sponsor_hidden"]) {
    assert.ok(abi.methods[m], `${m} in the ABI`);
    assert.equal(abi.methods[m].read_only, false, `${m} is a write`);
  }
  const proto = fs.readFileSync("contracts/vault/assembly/proto/kpred.proto", "utf8");
  assert.match(proto, /message set_min_sponsor_arguments \{\s*uint64 min_sponsor_vhp = 1/);
  assert.match(proto, /message set_sponsor_hidden_arguments \{\s*bytes sponsor = 1[^;]*;\s*bool hidden = 2;/);
});

test("the commands go through act() as the owner, so they are dry runs unless --send", () => {
  const src = fs.readFileSync("bot/bot.ts", "utf8");
  assert.match(src, /case "seed-min": case "seed-hide": case "seed-show": \{\s*const c = seedSponsorCall\(cmd, a\[0\]\);\s*log\(c\.note\);\s*await act\("owner", c\.method, c\.args, send\)/);
  assert.match(src, /if \(!send\) \{ log\("\\nDry run only — nothing was sent\. Add --send to send it\."\); return false; \}/);
});
