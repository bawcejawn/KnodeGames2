// Sponsor v4 on Architecture's private test chain (D-1102): tools/sponsor-testchain.ts. Offline: files and pure helpers
// only, no node. The chain run itself is the owner's (runbook "Test chain" section).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Signer } from "koilib";
import { testConfig, readTestchain, judge, MAINNET_CHAIN_ID, SPONSOR_V4_TRIAL, OWN_MANA_TEXT, RESERVE_TEXT } from "../../tools/sponsor-testchain.ts";
import { SPONSOR_V4_TRIAL as TOOL_TRIAL, MAINNET_CHAIN_ID as TOOL_MAINNET } from "../../bot/sponsor.ts";

const src = fs.readFileSync("tools/sponsor-testchain.ts", "utf8");
const contract = fs.readFileSync("contracts/sponsor/assembly/Sponsor.ts", "utf8");
const w = (n: string) => Signer.fromSeed(`sponsor testchain test ${n}`);

function folder(info: any, keys: any) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kg-tc-"));
  fs.mkdirSync(path.join(root, "keys"));
  fs.writeFileSync(path.join(root, "testchain.json"), JSON.stringify(info));
  fs.writeFileSync(path.join(root, "keys", "keys.json"), JSON.stringify(keys));
  return root;
}
const good = () => ({
  info: { rpc: "http://127.0.0.1:8180", chainId: "EiAtestchain", koin: w("k").getAddress(), genesis: w("g").getAddress(), wallets: { rich: w("r").getAddress(), poor: w("p").getAddress(), spare: w("s").getAddress() } },
  keys: { wallets: { rich: w("r").getPrivateKey("wif"), poor: w("p").getPrivateKey("wif"), spare: w("s").getPrivateKey("wif") } },
});

test("the check runs only the v4 trial build and refuses mainnet (same constants as the sponsor tool)", () => {
  assert.equal(SPONSOR_V4_TRIAL, TOOL_TRIAL);
  assert.equal(MAINNET_CHAIN_ID, TOOL_MAINNET);
  assert.match(src, /if \(id === MAINNET_CHAIN_ID\) throw/);
  assert.match(src, /if \(id !== info\.chainId\) throw/);
  assert.match(src, /if \(sha !== SPONSOR_V4_TRIAL\) throw/);
  assert.match(src, /if \(!send\) \{[^}]*Dry run only/, "a dry run unless --send");
});

test("it reads the test chain's own files and refuses incomplete ones or a mainnet chain id", () => {
  const g = good();
  const r = readTestchain(folder(g.info, g.keys));
  assert.equal(r.info.wallets.spare, w("s").getAddress());
  assert.throws(() => readTestchain(folder({ ...g.info, chainId: MAINNET_CHAIN_ID }, g.keys)), /MAINNET/);
  assert.throws(() => readTestchain(folder({ ...g.info, wallets: { rich: g.info.wallets.rich } }, g.keys)), /no "poor" wallet/);
  assert.throws(() => readTestchain(folder({ ...g.info, koin: "" }, g.keys)), /incomplete/);
});

test("keys are never printed and the repository's .env is never read", () => {
  assert.doesNotMatch(src, /console\.(log|error)\([^)]*keys\./);
  assert.doesNotMatch(src, /getPrivateKey/);
  assert.doesNotMatch(src, /\.env\b(?![^\n]*never)/);
  assert.match(src, /keys\.json/);
});

test("the settings pass set_config's rules: self-pay 25, wallet 60, pace off, reserve at the 100,000 maximum", () => {
  const c = testConfig({ game: w("g").getAddress(), desk: w("d").getAddress(), koin: w("k").getAddress() });
  const n = (x: string) => Number(x) / 1e8;
  assert.equal(c.enabled, true);
  assert.notEqual(c.game, c.desk);
  assert.deepEqual(c.tokens, [c.vhp]);
  assert.ok(Number(c.min_vhp) > 0);
  assert.ok(n(c.max_mana_per_tx) <= n(c.max_mana_per_account_day) && n(c.max_mana_per_account_day) <= n(c.max_mana_per_account_week) && n(c.max_mana_per_account_day) <= n(c.max_mana_per_day));
  assert.ok(n(c.max_mana_free_day) <= n(c.max_mana_per_day) && n(c.max_mana_per_day) <= 5000);
  assert.equal(n(c.self_pay_mana), 25); assert.ok(n(c.self_pay_mana) >= n(c.max_mana_per_tx));
  assert.equal(n(c.wallet_mana), 60);
  assert.equal(c.pace_pct, 0);
  assert.equal(c.reserve_mana, "10000000000000");
  assert.match(contract, /export const MAX_RESERVE_MANA: u64 = 10000000000000;/, "the reserve is exactly the contract's maximum");
});

test("the expected words are the contract's own refusal texts", () => {
  assert.match(contract, new RegExp(`OWN_MANA = "SPONSOR: this wallet ${OWN_MANA_TEXT}"`));
  assert.match(contract, /out\.reason = "this wallet has its own Mana, so it pays for itself"/);
  assert.match(contract, new RegExp(`out\\.reason = "the sponsor's Mana is ${RESERVE_TEXT}, so only withdrawals are paid now"`));
  assert.deepEqual(judge("x", "this wallet has its own Mana, so it pays for itself", OWN_MANA_TEXT).ok, true);
  assert.deepEqual(judge("x", undefined, OWN_MANA_TEXT).ok, false);
  assert.match(judge("x", undefined, RESERVE_TEXT).line, /^FAIL .*it would pay/);
});

test("the own-Mana check runs in authorize before anything reads another contract (so the test chain needs no game)", () => {
  const a = contract.indexOf("authorize(args: authority.authorize_arguments)");
  const own = contract.indexOf("ownMana(payee) < cfg.self_pay_mana, OWN_MANA", a);
  const ops = contract.indexOf("checkOperation(ops[i], cfg, payee)", a);
  const player = contract.indexOf("isPlayer(cfg, payee", a);
  assert.ok(a > 0 && own > a && own < ops && own < player);
});

test("it never calls get_contract_metadata (system call 112 isn't enabled on the test chain)", () => {
  assert.doesNotMatch(src, /contractMetadata|invokeGetContractMetadata|get_contract_metadata\b(?![^\n]*thunk)/);
  assert.match(src, /get_config\(\{\}\)\.then\(\(\) => true, \(\) => false\)/);
});

