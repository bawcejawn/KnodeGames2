// Sponsor v4 in the owner's tool (bot/sponsor.ts): the four v4 settings, the pause list and the status lines.
// Everything here is pure (no chain): the commands that send are dry runs unless --send, and refuse non-v4 code.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildConfig, v4Settings, pausePlan, pauseTarget, v4Lines, V4_DEFAULTS, V4_BUILDS, DEFAULT_CAPS, SPONSOR_V4_TRIAL, isV4Build, allowedBuilds, TESTNET_SPONSOR } from "../../bot/sponsor.ts";

const GAME = { contract: "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr", vhp: "12Y5vW6gk8GceH53YfRkRre2Rrcsgw7Naq", koin: "19GYjDBVXU7keLbYvMLazsGQn3GTWHjHkK" };
const DESK = { contract: "1FKTpXBhhHEbu5vVchM8UsVbAvPArJsRmR", vhp: GAME.vhp, koin: GAME.koin };
const WALLET = "1HsM33pF8DbXPr8Vsd4vD7hQgvZ1SHY3Vv";
const M = (n: number) => String(BigInt(Math.round(n * 1e8)));

test("no v4 flag and a v3 sponsor: no v4 settings (nothing new is sent)", () => {
  assert.equal(v4Settings([], { max_mana_per_tx: M(1) }, "1"), null);
  const c: any = buildConfig(GAME, DESK, DEFAULT_CAPS, true);
  for (const k of ["self_pay_mana", "wallet_mana", "pace_pct", "reserve_mana"]) assert.equal(k in c, false, k);
});

test("no v4 flag and a v4 sponsor: the values on chain are kept exactly (0 included)", () => {
  const cur = { self_pay_mana: M(25), wallet_mana: "0", pace_pct: 10, reserve_mana: M(2000) };
  assert.deepEqual(v4Settings([], cur, "1"), { self_pay_mana: M(25), wallet_mana: "0", pace_pct: 10, reserve_mana: M(2000) });
});

test("--v4-defaults: the owner's values (25 self-pay, 60 a wallet, 10% an hour, 2,000 reserve)", () => {
  assert.deepEqual(V4_DEFAULTS, { selfPay: "25", walletMana: "60", pacePct: "10", reserve: "2000" });
  assert.deepEqual(v4Settings(["--v4-defaults"], {}, "1"), { self_pay_mana: M(25), wallet_mana: M(60), pace_pct: 10, reserve_mana: M(2000) });
});

test("one flag changes one setting; the others stay as on chain", () => {
  const cur = { self_pay_mana: M(25), wallet_mana: M(60), pace_pct: 10, reserve_mana: M(2000) };
  assert.deepEqual(v4Settings(["--pace", "5"], cur, "1"), { self_pay_mana: M(25), wallet_mana: M(60), pace_pct: 5, reserve_mana: M(2000) });
  assert.deepEqual(v4Settings(["--wallet-mana", "0"], cur, "1"), { self_pay_mana: M(25), wallet_mana: "0", pace_pct: 10, reserve_mana: M(2000) });
  assert.deepEqual(v4Settings(["--v4-defaults", "--reserve", "500"], {}, "1").reserve_mana, M(500));
});

test("bad values are refused here, before anything is signed (the same limits as the contract)", () => {
  const no = (a: string[], re: RegExp, perTx = "1") => assert.throws(() => v4Settings(a, {}, perTx), re);
  no(["--pace", "101"], /--pace is a whole percent from 0 to 100/);
  no(["--pace", "2.5"], /--pace is a whole percent/);
  no(["--self-pay", "0.5"], /--self-pay must be 0 or between the per-transaction cap \(1\) and 5,000 Mana/);
  no(["--self-pay", "5001"], /--self-pay must be 0 or between/);
  no(["--wallet-mana", "1001"], /--wallet-mana must be 0 or between the per-transaction cap \(1\) and 1,000 Mana/);
  no(["--wallet-mana", "3"], /--wallet-mana must be 0 or between the per-transaction cap \(4.5\)/, "4.5");
  no(["--reserve", "100001"], /--reserve can't be above 100,000 Mana/);
  no(["--self-pay", "abc"], /--self-pay must be a number of Mana/);
  for (const ok of [["--self-pay", "0"], ["--self-pay", "1"], ["--self-pay", "5000"], ["--wallet-mana", "1000"], ["--pace", "0"], ["--pace", "100"], ["--reserve", "100000"]]) assert.ok(v4Settings(ok, {}, "1"), ok.join(" "));
});

test("buildConfig carries the v4 settings only when given", () => {
  const v4 = v4Settings(["--v4-defaults"], {}, "1");
  const c: any = buildConfig(GAME, DESK, DEFAULT_CAPS, true, undefined, undefined, [], false, false, undefined, v4);
  assert.equal(c.self_pay_mana, M(25));
  assert.equal(c.wallet_mana, M(60));
  assert.equal(c.pace_pct, 10);
  assert.equal(c.reserve_mana, M(2000));
  assert.equal(c.max_mana_per_day, M(5000), "the v3 caps are still sent");
});

test("pause: 1 to 30 whole days, ending just inside the contract's 30-day limit; a real Koinos address", () => {
  const now = 1_764_000_000_000;
  const p = pausePlan(WALLET, "30", now);
  assert.equal(p.account, WALLET);
  assert.ok(Number(p.until_ms) > now && Number(p.until_ms) - now <= 30 * 86400000);
  assert.equal(Number(pausePlan(WALLET, "1", now).until_ms) - now, 86400000 - 60000);
  for (const d of ["0", "31", "", "1.5", "x"]) assert.throws(() => pausePlan(WALLET, d, now), /--days must be a whole number from 1 to 30/, d);
  for (const w of ["", "0xabc", "2HsM33pF8DbXPr8Vsd4vD7hQgvZ1SHY3Vv", "1Hs0"]) assert.throws(() => pausePlan(w, "3", now), /isn't a Koinos address/, w);
});

test("pause / unpause read the wallet as the first word that isn't a flag or the days number", () => {
  assert.equal(pauseTarget([WALLET, "--days", "3", "--send"]), WALLET);
  assert.equal(pauseTarget(["--days", "3", WALLET]), WALLET);
  assert.equal(pauseTarget(["--send", WALLET]), WALLET);
  assert.equal(pauseTarget(["--days", "3"]), "");
});

test("status: no v4 lines on a v3 sponsor; plain words on a v4 sponsor", () => {
  assert.deepEqual(v4Lines({ max_mana_per_tx: M(1) }), []);
  const l = v4Lines({ self_pay_mana: M(25), wallet_mana: M(60), pace_pct: 10, reserve_mana: M(2000) }).join("\n");
  assert.match(l, /a wallet with 25 Mana or more of its own pays itself/);
  assert.match(l, /60 Mana, refilled over 24 hours/);
  assert.match(l, /at most 10% of the sponsor's own Mana an hour \(the daily total no longer limits\)/);
  assert.match(l, /below 2000 Mana only withdrawals are paid/);
  const off = v4Lines({ self_pay_mana: "0", wallet_mana: "0", pace_pct: 0, reserve_mana: "0" }).join("\n");
  assert.match(off, /Self-pay\s+off/);
  assert.match(off, /Hourly pace\s+off \(the daily total above limits\)/);
});

test("v4 stays locked until its build is pinned: no v4 build is listed yet", () => {
  assert.deepEqual(V4_BUILDS, []);
});

test("the v4 trial build is v4 on the TESTNET only; mainnet never accepts it", () => {
  assert.match(SPONSOR_V4_TRIAL, /^[0-9a-f]{64}$/);
  assert.equal(isV4Build(SPONSOR_V4_TRIAL, true), true);
  assert.equal(isV4Build(SPONSOR_V4_TRIAL, false), false);
  assert.equal(allowedBuilds(true).includes(SPONSOR_V4_TRIAL), false, "mainnet upload list");
  assert.equal(isV4Build("b84e1add3ffa14a7d1933d5ce5a4ad33caa4bca887a489f87f710b3c121c83a6", true), false, "v3 guest fix is not v4");
});

test("the README's draft v4 hash is the pinned trial build", () => {
  assert.ok(fs.readFileSync("contracts/sponsor/README.md", "utf8").includes(SPONSOR_V4_TRIAL));
});

test("--testnet reads KnodeGames2's testnet settings file (the old testnet/ folder did not come over)", () => {
  assert.equal(TESTNET_SPONSOR, "ops/testnet/config/sponsor.json");
  const t = JSON.parse(fs.readFileSync(TESTNET_SPONSOR, "utf8"));
  for (const k of ["rpc", "chainId", "koin", "vhp", "picks", "game", "desk"]) assert.ok(t[k], k);
  assert.match(t.rpc, /testnet/);
});
