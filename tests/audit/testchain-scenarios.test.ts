// Task #54 PR1: the test-chain stress harness base (tools/testchain-scenarios.ts) and the test-only token.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { vmImportProblem, refuseLiveRoot, pinned, sha256, line, SCENARIOS, TVHP, TESTTOKEN_SHA256, NAME_SERVICE_WASM_SHA256, NS_SYSCALL, NS_ENTRY, LIVE_ROOTS, checkTestBuild, TEST_BUILDS, ownerAddress } from "../../tools/testchain-scenarios.ts";

const src = fs.readFileSync("tools/testchain-scenarios.ts", "utf8");
const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");   // without comments

test("TS-1 a live node folder (or one holding it) is never a test root; the test chain's own folder is", () => {
  for (const r of ["C:\\kpred-node", "c:\\KPRED-NODE\\", "C:\\kpred-desk-node\\basedir", "C:\\koinos-personal", "C:\\kpred-testnet\\x", "C:\\"]) assert.throws(() => refuseLiveRoot(r), /LIVE node folder/, r);
  for (const r of ["C:\\kg-testchain", "D:\\tests\\kg-testchain", "C:\\kpred-node-copy"]) assert.doesNotThrow(() => refuseLiveRoot(r), r);
  assert.equal(LIVE_ROOTS.length, 4);
});

test("TS-2 pinned files: a wrong or missing build is refused with its hash", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ts-pin-"));
  const f = path.join(dir, "x.wasm");
  fs.writeFileSync(f, "abc");
  assert.equal(pinned(f, sha256(Buffer.from("abc")), "x").toString(), "abc");
  assert.throws(() => pinned(f, "00".repeat(32), "x"), /not the pinned build \(sha256 ba7816bf/);
  assert.throws(() => pinned(path.join(dir, "nope"), "00", "x"), /is missing/);
  fs.rmSync(dir, { recursive: true, force: true });
  assert.match(TESTTOKEN_SHA256, /^[0-9a-f]{64}$/);
  assert.match(NAME_SERVICE_WASM_SHA256, /^[0-9a-f]{64}$/);
  const built = "contracts/testtoken/build/release/contract.wasm";
  if (fs.existsSync(built)) assert.equal(crypto.createHash("sha256").update(fs.readFileSync(built)).digest("hex"), TESTTOKEN_SHA256, "the pinned hash is today's build of contracts/testtoken");
});

test("TS-3 scenarios: unique names, an expected result each, one SCENARIO line format", () => {
  const names = SCENARIOS.map((s) => s.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(SCENARIOS.every((s) => s.expect.length > 10));
  for (const n of ["chain-guard", "name-service", "tvhp-balances", "tvhp-approve", "tvhp-unsigned-transfer", "mana-levels", "rc-limit-too-high"]) assert.ok(names.includes(n), n);
  assert.equal(line("x", "PASS", "why"), "SCENARIO x: PASS — why");
  assert.deepEqual(TVHP, { rich: "1000", spare: "100", poor: "10" });
});

test("TS-4 name lookup wired like local Koinos: get_contract_name / get_contract_address (10000 / 10001) → the name service", () => {
  assert.deepEqual(NS_SYSCALL, { get_contract_name: 10000, get_contract_address: 10001 });
  assert.deepEqual(NS_ENTRY, { set_record: 0xe248c73a, get_name: 0xe5070a16, get_address: 0xa61ae5e8 });
});

test("TS-5 guards in the code: this test chain's id only, no .env, no key printed, capped rc limits, no pob name", () => {
  assert.match(src, /c\.chainId === MAINNET_CHAIN_ID \|\| c\.chainId !== info\.chainId/);
  assert.doesNotMatch(code, /\.env\b|process\.env/);
  assert.doesNotMatch(code, /getPrivateKey|console\.log\([^)]*(keys|wif)/i);
  assert.match(src, /await send\(signer, \[operation\], `upload \$\{what\}`, payer, uploadRc\(bytecode\.length\)\)/, "uploads go through send(), genesis paying");
  for (const m of src.matchAll(/await upload\(([^;]+)\);/g)) assert.match(m[1], /, genesis$/, `every upload has genesis pay: ${m[1].slice(-40)}`);
  assert.match(src, /`tVHP minted: \$\{done\.join\(", "\)\}`, genesis\)/, "the tVHP mint is paid by genesis too");
  assert.doesNotMatch(src, /rec\("pob"/);
});

test("TS-6 CLI: a wrong command says what it got; a live root is refused before any network call", () => {
  const run = (...a: string[]) => { try { return execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "tools/testchain-scenarios.ts", ...a], { encoding: "utf8", stdio: "pipe" }); } catch (e: any) { return String(e.stderr) + String(e.stdout); } };
  assert.match(run("bogus"), /got: \["bogus"\]/);
  assert.match(run("run", "all", "--root", "C:\\kpred-node", "--rpc", "http://127.0.0.1:9"), /LIVE node folder/);
  assert.match(run("upload", "--root", "C:\\kg-testchain"), /upload needs a contract name/);
});

test("TS-7 the test token is test-only: not in contracts/hashes.json, says so in its source, KCS-4 entry ids", () => {
  const hashes = JSON.parse(fs.readFileSync("contracts/hashes.json", "utf8"));
  assert.ok(!("testtoken" in hashes));
  const tt = fs.readFileSync("contracts/testtoken/assembly/TestToken.ts", "utf8");
  assert.match(tt, /for the private test chain ONLY/);
  assert.match(tt, /System\.checkAccountAuthority\(a\.from\)/, "a contract caller needs an allowance (mainnet behaviour)");
  const idx = fs.readFileSync("contracts/testtoken/assembly/index.ts", "utf8");
  for (const id of ["0x74e21680", "0x32f09fa1", "0x27f576ca", "0xdc6f17bb", "0x5c721497"]) assert.ok(idx.includes(`case ${id}:`), id);
});

test("TS-8 PR2: Picks runs on the test chain only as its audited TEST build (owner = a test wallet, timelock ≤ 10 min)", () => {
  const hashes = JSON.parse(fs.readFileSync("contracts/hashes.json", "utf8"));
  const audited: string = typeof hashes.picks === "string" ? hashes.picks : hashes.picks.source;
  const wasm = Buffer.from("test build bytes");
  const good = { sha256: sha256(wasm), auditedSha256: audited, owner: "1Owner", timelockMs: 120000 };
  assert.deepEqual(checkTestBuild("picks", wasm, good, audited, ["1Owner", "1Rich"]), []);
  assert.match(checkTestBuild("picks", Buffer.from("other"), good, audited, ["1Owner"]).join(), /doesn't match its manifest/);
  assert.match(checkTestBuild("picks", wasm, { ...good, auditedSha256: "00".repeat(32) }, audited, ["1Owner"]).join(), /today's audited picks source/);
  assert.match(checkTestBuild("picks", wasm, { ...good, owner: "1635QUrBNDp7WqmFkRvrkGwjJXTtFvH717" }, audited, ["1Owner"]).join(), /owner isn't one of this test chain's wallets/);
  assert.match(checkTestBuild("picks", wasm, { ...good, timelockMs: 172800000 }, audited, ["1Owner"]).join(), /timelock 172800000 ms/);
  assert.match(checkTestBuild("race", wasm, good, audited, ["1Owner"]).join(), /no test build/);
  assert.deepEqual(Object.keys(TEST_BUILDS), ["picks"], "Race / Vault / Desk / Sponsor need none");
  const src = fs.readFileSync("tools/testchain-scenarios.ts", "utf8");
  assert.match(src, /build-testnet-v2\.cjs --owner <owner-address> --timelock-min 2/, "120 s");
  assert.match(fs.readFileSync("contracts/picks/scripts/build-testnet-v2.cjs", "utf8"), new RegExp(`AUDITED_V2 = "${audited}"`), "the test-build script is pinned to today's Picks source");
});

test("TS-9 owner-address prints the test chain's genesis address (public); upload knows hashes.json's plain hashes", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ts-root-"));
  fs.writeFileSync(path.join(root, "testchain.json"), JSON.stringify({ genesis: "155eDg56RnPyKi129vxJDxPJuM7DaRUJiY", wallets: {} }));
  assert.equal(ownerAddress(root), "155eDg56RnPyKi129vxJDxPJuM7DaRUJiY");
  const run = (...a: string[]) => { try { return execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "tools/testchain-scenarios.ts", ...a], { encoding: "utf8", stdio: "pipe" }); } catch (e: any) { return String(e.stderr) + String(e.stdout); } };
  assert.equal(run("owner-address", "--root", root).trim(), "155eDg56RnPyKi129vxJDxPJuM7DaRUJiY");
  assert.match(run("upload", "nope", "--root", root), /unknown contract "nope" \(one of: vault, desk, picks, race, sponsor\)/);
  fs.rmSync(root, { recursive: true, force: true });
});

test("TS-10 (Review R-382-1): TEST_BUILDS.picks points at build-testnet-v2.cjs's output folder", () => {
  const s = fs.readFileSync("contracts/picks/scripts/build-testnet-v2.cjs", "utf8");
  const out = s.match(/const out = path\.join\(ROOT, "([^"]+)"\)/)![1];          // build/testnet-v2
  assert.equal(TEST_BUILDS.picks.wasm, `contracts/picks/${out}/contract.wasm`);
  assert.equal(TEST_BUILDS.picks.manifest, `contracts/picks/${out}/manifest.json`);
});

test("TS-11 (owner's run 6 Dec 1:20 AM): a KOIN-less contract key uploads with genesis paying; the header keeps rc_limit", async () => {
  const { send, rcLimitFor } = await import("../../tools/testchain.ts");
  const { Signer, Contract, Provider } = await import("koilib");
  const fresh = Signer.fromSeed("ts11 fresh contract key"), genesis = Signer.fromSeed("ts11 genesis");
  const sent: any[] = [];
  const provider: any = {
    getAccountRc: async (a: string) => (a === genesis.getAddress() ? "100000000000" : "0"),
    getNextNonce: Provider.prototype.getNextNonce, getNonce: async () => 0,
    getChainId: async () => "EiCUjhs5s7c6JhIaJW3H5YMWjXdzpzQ0byOUqQc4mcBxWQ",
    sendTransaction: async (tx: any) => { sent.push(tx); return { transaction: { ...tx, wait: async () => ({}) }, receipt: {} }; },
  };
  fresh.provider = provider; genesis.provider = provider;
  // The old way: the fresh key pays itself, has no Mana -> now a clear error, not a header without rc_limit.
  await assert.rejects(rcLimitFor(fresh), /has no Mana on the test chain/);
  const { operation } = await new Contract({ id: fresh.getAddress(), bytecode: new Uint8Array([0, 97, 115, 109]), signer: fresh, provider }).deploy({ onlyOperation: true });
  await send(fresh, [operation], "upload ts11", genesis);
  assert.equal(sent.length, 1);
  const tx = sent[0];
  assert.equal(tx.header.payer, genesis.getAddress(), "genesis pays");
  assert.equal(tx.header.rc_limit, "1000000000", "rc_limit is set: the small fixed harness limit (10 KOIN of Mana), not 95%");
  assert.equal(tx.signatures.length, 2, "contract key + payer both sign");
  assert.equal(tx.operations[0].upload_contract.contract_id, fresh.getAddress());
});

test("TS-12 (owner's run 6 Dec 12:40 AM): setup unpacks every system-contracts file the tools read", () => {
  const ps1 = fs.readFileSync("ops/testchain/testchain.ps1", "utf8");
  const unpacked = new Set([...ps1.matchAll(/package\/system-contracts\/([\w.]+\.wasm)/g)].map((m) => m[1]));
  for (const f of ["tools/testchain.ts", "tools/testchain-scenarios.ts"]) {
    for (const m of fs.readFileSync(f, "utf8").matchAll(/"system-contracts", "([\w.]+\.wasm)"/g)) assert.ok(unpacked.has(m[1]), `${f} reads ${m[1]}, which testchain.ps1 never unpacks`);
  }
  assert.ok(unpacked.has("name_service.wasm") && unpacked.has("koin.wasm"));
});

test("TS-13 (owner's run 6 Dec 2 AM): uploads refuse wasm the Koinos VM can't run; tVHP builds without env.abort; small Mana limits", async () => {
  const { uploadRc, rcLimitFor, SEND_RC_LIMIT } = await import("../../tools/testchain.ts");
  // Minimal wasm modules: one importing env.abort (as plain AssemblyScript does), one importing only invoke_system_call.
  const mod = (names: string[]) => {
    const str = (t: string) => [t.length, ...Buffer.from(t)];
    const types = [0x01, 0x04, 0x01, 0x60, 0x00, 0x00];
    const imps = names.flatMap((n) => [...str("env"), ...str(n), 0x00, 0x00]);
    const imp = [0x02, imps.length + 1, names.length, ...imps];
    return new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, ...types, ...imp]);
  };
  assert.match(vmImportProblem(mod(["abort", "invoke_system_call"]))!, /imports env\.abort, which the Koinos VM doesn't provide/);
  assert.equal(vmImportProblem(mod(["invoke_system_call"])), null);
  assert.match(vmImportProblem(new Uint8Array([1, 2, 3]))!, /not a valid wasm/);
  assert.match(fs.readFileSync("contracts/testtoken/scripts/build.cjs", "utf8"), /"--use", "abort="/, "tVHP is built like koinos-sdk-as-cli builds");
  assert.match(src, /const bad = vmImportProblem\(bytecode\);\s+if \(bad\) throw/, "upload() checks before sending");
  const built = "contracts/testtoken/build/release/contract.wasm";
  if (fs.existsSync(built) && sha256(fs.readFileSync(built)) === TESTTOKEN_SHA256) assert.equal(vmImportProblem(fs.readFileSync(built)), null, "the pinned tVHP build only imports invoke_system_call");
  // Mana: a plain call asks for 10 KOIN of Mana; an 88 KB upload (vault) for ~170 KOIN; never more than 95% of what the payer has.
  assert.equal(SEND_RC_LIMIT, 1_000_000_000n);
  assert.equal(uploadRc(87_857), 16_950_000_000n);
  const fake = (rc: bigint) => ({ getAddress: () => "1x", provider: { getAccountRc: async () => rc.toString() } }) as any;
  assert.equal(await rcLimitFor(fake(100_000_000_000n), SEND_RC_LIMIT), "1000000000");
  assert.equal(await rcLimitFor(fake(500_000_000n), SEND_RC_LIMIT), "475000000", "little Mana: still 95% of it");
});
