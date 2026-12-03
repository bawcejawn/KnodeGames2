// D-1102: the private test chain (tools/testchain.ts + ops/testchain/testchain.ps1) never touches a live node.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { Signer, utils } from "koilib";
import { buildGenesis, KEEP_KEYS, CONFIG_YML, MAINNET_CHAIN_ID, BOOT_MAX_RC, SYSCALL, KOIN_ENTRY, BOOT_RC_LIMIT, rcLimitFor } from "../../tools/testchain.ts";

const ps1 = fs.readFileSync("ops/testchain/testchain.ps1", "utf8");
const setupNode = fs.readFileSync("ops/node/setup-node.ps1", "utf8");

// A template shaped like koinos/koinos config-example/genesis_data.json: 6 system objects + mainnet claim entries.
const template = {
  entries: [
    ...KEEP_KEYS.map((key, i) => ({ space: { system: true }, key, value: Buffer.from([i + 1, 2, 3]).toString("base64") })),
    { space: { system: true, zone: "AQ==", id: 0 }, value: "CKodEAAY2emzxvnl2xEgAA==" },
    { space: { system: true, zone: "AQ==", id: 1 }, key: "1zttqFvn2uSsKn1TiOnyN+0jVFA=", value: "CJ+1l5n8pwEQAA==" },
  ],
};

test("TC-1 genesis: our own genesis address and boot Mana; mainnet's other system objects kept; claim entries dropped", () => {
  const signer = new Signer({ privateKey: crypto.randomBytes(32).toString("hex") });
  const g = buildGenesis(template, signer.getAddress());
  assert.equal(g.entries.length, 6);
  assert.ok(g.entries.every((e: any) => JSON.stringify(e.space) === '{"system":true}'));
  const gk = g.entries.find((e: any) => e.key === "EiC3nO+XbeKg4C8ugW7M7XdfmJKY4i3l91KoJWxosQPImA==")!;
  assert.equal(utils.encodeBase58(Buffer.from(gk.value, "base64")), signer.getAddress());
  const mr = g.entries.find((e: any) => e.key === "EiB7eqyh1n1vpsS7Ggp7ZnqGSKNr+dHFvusyM/gV6rZhXg==")!;
  const b = Buffer.from(mr.value, "base64");
  assert.equal(b[0], 0x08);
  let v = 0n, s = 0n; for (const x of b.subarray(1)) { v |= BigInt(x & 0x7f) << s; s += 7n; }
  assert.equal(v, BOOT_MAX_RC);
  for (const k of KEEP_KEYS.slice(2)) assert.equal(g.entries.find((e: any) => e.key === k)!.value, template.entries.find((e: any) => e.key === k)!.value);
});

test("TC-2 genesis: a template with other system objects is refused (a changed koinos setup is noticed)", () => {
  assert.throws(() => buildGenesis({ entries: template.entries.slice(1) }, new Signer({ privateKey: "11".repeat(32) }).getAddress()), /not the 6 expected/);
});

test("TC-3 the real pinned template (koinos/koinos@b05b8337, fixture): exactly these 6 system objects; claim entries dropped", () => {
  const fx = JSON.parse(fs.readFileSync("tests/fixtures/koinos-genesis-b05b8337.json", "utf8"));
  assert.ok(fx.source.includes("b05b8337d0a8d09748f9c2d1faef810ee2f5de28"));
  const g = buildGenesis(fx, new Signer({ privateKey: "22".repeat(32) }).getAddress());
  assert.equal(g.entries.length, 6);
  assert.ok(fx.entries.length > 6, "the fixture keeps some claim entries, so dropping them is tested");
});

test("TC-4 config: no peers, no gossip wait, federated producer, never a seed address", () => {
  assert.match(CONFIG_YML, /peer: \[\]/);
  assert.match(CONFIG_YML, /algorithm: federated/);
  assert.match(CONFIG_YML, /gossip-production: false/);
  assert.doesNotMatch(CONFIG_YML, /seed|dns4|\/ip4\/(?!127\.0\.0\.1)/);
});

test("TC-5 Mana like mainnet: system calls 201/202 go to KOIN's get_account_rc / consume_account_rc", () => {
  assert.deepEqual(SYSCALL, { get_account_rc: 201, consume_account_rc: 202 });
  assert.deepEqual(KOIN_ENTRY, { get_account_rc: 0x2d464aab, consume_account_rc: 0x80e3f5c9 });
  assert.notEqual(MAINNET_CHAIN_ID, "");
});

test("TC-6 script: own project, own ports on 127.0.0.1, refuses the live folders and projects, no p2p, never a .env read", () => {
  assert.match(ps1, /\$Project = "kg-testchain"/);
  assert.match(ps1, /JSONRPC_PORT = 8180; AMQP_PORT = 5772; AMQP_ADMIN_PORT = 15772/);
  for (const live of ["C:\\kpred-node", "C:\\kpred-desk-node", "C:\\koinos-personal", "C:\\kpred-testnet"]) assert.ok(ps1.includes(`"${live}"`), live);
  for (const p of ["kpred-node", "kpred-desk-node", "koinos-personal", "kpred-testnet"]) assert.ok(ps1.includes(`"${p}"`), p);
  assert.match(ps1, /\$Services = @\("amqp", "chain", "mempool", "block_store", "block_producer", "jsonrpc"\)/);
  assert.doesNotMatch(ps1.replace(/^\s*#.*$/gm, "").replace(/<#[\s\S]*?#>/, ""), /"p2p"/);
  for (const i of ["JSONRPC_INTERFACE=127.0.0.1", "AMQP_INTERFACE=127.0.0.1", "AMQP_ADMIN_INTERFACE=127.0.0.1", "P2P_INTERFACE=127.0.0.1"]) assert.ok(ps1.includes(i), i);
  assert.doesNotMatch(ps1, /kprediction\\\.env|Get-Content[^\n]*\\\.env"/);
  assert.match(ps1, /Type RESET/);
});

test("TC-7 script uses the same pinned Koinos setup as the live nodes (setup-node.ps1)", () => {
  const a = /\$KoinosCommit = "([0-9a-f]{40})"/.exec(ps1)?.[1];
  const b = /\$KoinosCommit = "([0-9a-f]{40})"/.exec(setupNode)?.[1];
  assert.ok(a && a === b, `${a} vs ${b}`);
});

test("TC-8 Windows: the script passes explicit words to node.exe / docker.exe (no $args splat, no npx .ps1 shim); the tool finds its command anywhere", async () => {
  const code = ps1.replace(/<#[\s\S]*?#>/, "").replace(/^\s*#.*$/gm, "");
  assert.doesNotMatch(code, /@args\b/);
  assert.doesNotMatch(code, /\bnpx\s+tsx\b/);
  assert.match(code, /& node \(Join-Path \$repoDir "node_modules\\tsx\\dist\\cli\.mjs"\) tools\/testchain\.ts \$Cmd --root \$Root/);
  const { execFileSync } = await import("node:child_process");
  const run = (...a: string[]) => { try { return execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "tools/testchain.ts", ...a], { encoding: "utf8", stdio: "pipe" }); } catch (e: any) { return String(e.stderr) + String(e.stdout); } };
  assert.match(run("bogus", "--root", "x"), /got: \["bogus","--root","x"\]/, "a wrong command says what it got");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tc-args-")); fs.rmSync(dir, { recursive: true });
  assert.match(run("--root", dir, "init", "--template", "tests/fixtures/koinos-genesis-b05b8337.json"), /OK  genesis address/, "the command after the options still works");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("TC-9 boot transactions never ask for a payer's whole Mana (the mempool reserves it until irreversible; owner's run 3 Dec)", async () => {
  const fake = (rc: bigint) => ({ getAddress: () => "1x", provider: { getAccountRc: async () => rc.toString() } }) as any;
  assert.equal(await rcLimitFor(fake(BOOT_MAX_RC)), BOOT_RC_LIMIT.toString(), "boot Mana: capped");
  assert.ok(BOOT_RC_LIMIT * 4n <= BOOT_MAX_RC, "a payer can have 4 boot transactions pending at once");
  assert.equal(await rcLimitFor(fake(1000n)), "950", "little Mana: 95% of it");
  const src = fs.readFileSync("tools/testchain.ts", "utf8");
  assert.match(src, /koin\.deploy\(\{ rcLimit: await rcLimitFor\(koinSigner\) \}\)/, "the upload is capped too");
  assert.match(src, /insufficient pending account resources/, "a reservation is waited out, not fatal");
  assert.match(src, /already funded|> 0n\) continue/, "re-run: wallets with KOIN aren't minted again");
});
