/**
 * Test-chain stress harness, PR1 (task #54): the base. Runs ONLY against the owner's private test chain
 * (ops/testchain, tools/testchain.ts); the owner runs it, chats never do.
 *
 *   node node_modules\tsx\dist\cli.mjs tools/testchain-scenarios.ts deploy          name service + test VHP (tVHP) + funding
 *   node node_modules\tsx\dist\cli.mjs tools/testchain-scenarios.ts run [name|all]  prints SCENARIO <name>: PASS|FAIL|CHECK
 *   node node_modules\tsx\dist\cli.mjs tools/testchain-scenarios.ts upload <contract>  a built contract from contracts/<name>
 *   node node_modules\tsx\dist\cli.mjs tools/testchain-scenarios.ts owner-address     the owner for test builds (Picks)
 *
 * Guards (as tools/testchain.ts): the chain id must be THIS test chain's (C:\kg-testchain\testchain.json) and never
 * mainnet's; no .env is read; every key is a throwaway test key kept in <root>\keys\keys.json and never printed; rc
 * limits are capped per transaction; the live node folders are refused as a root.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { Provider, Signer, Contract, Transaction, utils } from "koilib";
import protoJs from "@koinos/proto-js";
const { koinos } = protoJs as any;
import { MAINNET_CHAIN_ID, DEFAULT_RPC, keysFile, newWif, readKeys, connect, send, uploadRc } from "./testchain.ts";

/** Name service (Koinos system contract, as shipped in @roamin/local-koinos 0.4.16, MIT) and its entry points. */
export const NAME_SERVICE_WASM_SHA256 = "236f3c2f89febd7625d8a1f381bb2e0ca7b4e541cbbe6683a63869ccfb959fe8";
export const NS_ENTRY = { set_record: 0xe248c73a, get_name: 0xe5070a16, get_address: 0xa61ae5e8 } as const;
export const NS_SYSCALL = { get_contract_name: 10000, get_contract_address: 10001 } as const;
/** Our test-only KCS-4 token (contracts/testtoken; `node contracts/testtoken/scripts/build.cjs` prints this hash). */
export const TESTTOKEN_SHA256 = "3a512c9dc84a74b317434882785161e7b623126660cfa9f764454a4dc1a52bfe";
/** Test VHP each test wallet gets (8 decimals). */
export const TVHP: Record<string, string> = { rich: "1000", spare: "100", poor: "10" };
/** Folders that must never be a test root (the owner's live nodes). */
export const LIVE_ROOTS = ["C:\\kpred-node", "C:\\kpred-desk-node", "C:\\koinos-personal", "C:\\kpred-testnet"];
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const say = (s: string) => console.log(s);
export const line = (name: string, verdict: "PASS" | "FAIL" | "CHECK", why: string) => `SCENARIO ${name}: ${verdict} — ${why}`;

export function refuseLiveRoot(root: string) {
  const r = path.win32.resolve(root).replace(/[\\/]+$/, "").toLowerCase();   // the owner runs it on Windows
  for (const live of LIVE_ROOTS) {
    const l = live.toLowerCase();
    if (r === l || r.startsWith(l + "\\") || l.startsWith(r + "\\")) throw new Error(`${root} is (or holds) a LIVE node folder (${live}). Nothing was done.`);
  }
}

export const sha256 = (b: Uint8Array) => crypto.createHash("sha256").update(b).digest("hex");
export function pinned(file: string, want: string, what: string): Buffer {
  if (!fs.existsSync(file)) throw new Error(`${what}: ${file} is missing`);
  const b = fs.readFileSync(file);
  if (sha256(b) !== want) throw new Error(`${what}: ${file} is not the pinned build (sha256 ${sha256(b)}, want ${want})`);
  return b;
}

/** Throwaway harness keys, added to the test chain's own keys file (never printed). */
function harnessKeys(root: string) {
  const keys: any = readKeys(root);
  keys.harness ??= {};
  let changed = false;
  for (const k of ["nameService", "testToken"]) if (!keys.harness[k]) { keys.harness[k] = newWif(); changed = true; }
  if (changed) fs.writeFileSync(keysFile(root), JSON.stringify(keys, null, 2) + "\n", { mode: 0o600 });
  return keys;
}

/** Connects and checks the chain id is the test chain's own (recorded by tools/testchain.ts bootstrap). */
async function testChain(root: string, rpc: string) {
  const f = path.join(root, "testchain.json");
  if (!fs.existsSync(f)) throw new Error(`no ${f}: run the test chain's bootstrap first`);
  const info = JSON.parse(fs.readFileSync(f, "utf8"));
  const c = await connect(rpc);
  if (c.chainId === MAINNET_CHAIN_ID || c.chainId !== info.chainId) throw new Error(`${rpc} is not this test chain (chain id ${c.chainId}). Stopping; nothing was sent.`);
  return { ...c, info };
}

const b64 = (u: Uint8Array) => utils.encodeBase64url(u);
async function nsAddress(provider: Provider, ns: string, name: string): Promise<string | null> {
  try {
    const args = koinos.contracts.name_service.get_address_arguments.encode({ name }).finish();
    const r: any = await provider.call("chain.read_contract", { contract_id: ns, entry_point: NS_ENTRY.get_address, args: b64(args) });
    if (!r?.result) return null;
    const d: any = koinos.contracts.name_service.get_address_result.decode(utils.decodeBase64url(r.result));
    return d?.value?.address?.length ? utils.encodeBase58(d.value.address) : null;
  } catch { return null; }
}
/** Whether a contract is on the chain (a read that reaches it, even with an empty answer). */
async function deployed(provider: Provider, id: string): Promise<boolean> {
  const args = b64(koinos.contracts.name_service.get_address_arguments.encode({ name: "koin" }).finish());
  try { await provider.call("chain.read_contract", { contract_id: id, entry_point: NS_ENTRY.get_address, args }); return true; }
  catch (e: any) { return !/does not exist|not found|no contract|contract.*missing/i.test(String(e?.message ?? e)); }
}

/** The Koinos VM gives a contract exactly one import, env.invoke_system_call. Anything else (e.g. AssemblyScript's
 *  env.abort) still uploads, but every later call fails with "could not instantiate module" (owner's run 6 Dec 2 AM). */
export function vmImportProblem(bytecode: Uint8Array): string | null {
  let imports: WebAssembly.ModuleImportDescriptor[];
  try { imports = WebAssembly.Module.imports(new WebAssembly.Module(bytecode)); } catch (e: any) { return `not a valid wasm file (${e?.message ?? e})`; }
  const extra = imports.filter((i) => !(i.module === "env" && i.name === "invoke_system_call" && i.kind === "function"));
  return extra.length ? `imports ${extra.map((i) => `${i.module}.${i.name}`).join(", ")}, which the Koinos VM doesn't provide; rebuild it` : null;
}

/** Uploads with the contract's own (fresh, KOIN-less) key authorizing, and `payer` (the genesis wallet) paying the Mana.
 *  Before 6 Dec the fresh key paid itself: it has no Mana, so the limit was 0 and the node refused the header. */
async function upload(signer: Signer, bytecode: Buffer, what: string, payer: Signer) {
  const bad = vmImportProblem(bytecode);
  if (bad) throw new Error(`${what}: ${bad}`);
  const c = new Contract({ id: signer.getAddress(), bytecode, signer, provider: signer.provider });
  const { operation } = await c.deploy({ onlyOperation: true });
  await send(signer, [operation], `upload ${what}`, payer, uploadRc(bytecode.length));
  say(`OK  ${what} uploaded at ${signer.getAddress()}`);
}

export async function deploy(root: string, rpc: string) {
  refuseLiveRoot(root);
  const { provider, info } = await testChain(root, rpc);
  const keys = harnessKeys(root);
  const genesis = Signer.fromWif(keys.genesis); genesis.provider = provider;
  const ns = Signer.fromWif(keys.harness.nameService); ns.provider = provider;
  const tt = Signer.fromWif(keys.harness.testToken); tt.provider = provider;
  const nsId = ns.getAddress(), ttId = tt.getAddress();
  // 1. name service: our contracts find KOIN / VHP / PoB through System.getContractAddress.
  if (!(await deployed(provider, nsId))) {
    await upload(ns, pinned(path.join(root, "downloads", "package", "system-contracts", "name_service.wasm"), NAME_SERVICE_WASM_SHA256, "name service"), "name service", genesis);
  } else say(`OK  name service already at ${nsId}`);
  await send(genesis, [
    { set_system_contract: { contract_id: nsId, system_contract: true } },
    { set_system_call: { call_id: NS_SYSCALL.get_contract_name, target: { system_call_bundle: { contract_id: nsId, entry_point: NS_ENTRY.get_name } } } },
    { set_system_call: { call_id: NS_SYSCALL.get_contract_address, target: { system_call_bundle: { contract_id: nsId, entry_point: NS_ENTRY.get_address } } } },
  ], "name service is the chain's name lookup");
  // 2. test VHP (our KCS-4 test token, with approve / allowance like mainnet).
  const token = new Contract({ id: ttId, abi: utils.tokenAbi, provider, signer: tt });
  let has = true;
  try { await token.functions.balanceOf({ owner: ttId }); } catch { has = false; }
  if (!has) await upload(tt, pinned(path.join(REPO, "contracts", "testtoken", "build", "release", "contract.wasm"), TESTTOKEN_SHA256, "test token"), "test VHP (tVHP)", genesis);
  else say(`OK  test VHP already at ${ttId}`);
  // 3. names: koin → the test chain's KOIN, vhp → tVHP. (No "pob": the test chain has no Proof-of-Burn.)
  const rec = (name: string, id: string) => ({ call_contract: { contract_id: nsId, entry_point: NS_ENTRY.set_record, args: b64(koinos.contracts.name_service.set_record_arguments.encode({ name, address: utils.decodeBase58(id) }).finish()) } });
  const recs = [];
  if ((await nsAddress(provider, nsId, "koin")) !== info.koin) recs.push(rec("koin", info.koin));
  if ((await nsAddress(provider, nsId, "vhp")) !== ttId) recs.push(rec("vhp", ttId));
  if (recs.length) await send(genesis, recs, "names set: koin, vhp");
  else say("OK  names already set");
  // 4. fund the test wallets with tVHP (only wallets that have none).
  const ops = [], done: string[] = [];
  for (const [n, a] of Object.entries<string>(info.wallets)) {
    if (!TVHP[n]) continue;
    const bal = BigInt((await token.functions.balanceOf({ owner: a })).result?.value ?? "0");
    if (bal > 0n) continue;
    ops.push((await token.functions.mint({ to: a, value: utils.parseUnits(TVHP[n], 8) }, { onlyOperation: true })).operation);
    done.push(`${n} ${TVHP[n]}`);
  }
  if (ops.length) await send(tt, ops, `tVHP minted: ${done.join(", ")}`, genesis);
  else say("OK  test wallets already hold tVHP");
  const out = { nameService: nsId, tvhp: ttId, contracts: {} as Record<string, string>, at: new Date().toISOString() };
  const f = path.join(root, "scenarios.json");
  const prev = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
  fs.writeFileSync(f, JSON.stringify({ ...prev, ...out, contracts: prev.contracts ?? {} }, null, 2) + "\n");
  say(`Done. Name service ${nsId}, tVHP ${ttId}. Next: ...testchain-scenarios.ts run all`);
}

/** Picks hard-codes its owner and its 48 h timelock, so on the test chain it runs as the TEST build made by
 *  contracts/picks/scripts/build-testnet-v2.cjs: the audited source with exactly 3 lines changed (owner, timelock,
 *  expiry), checked there. Here we only accept that build: its manifest must match the file, come from today's audited
 *  Picks source (hashes.json), name an owner that is one of THIS test chain's wallets, and wait at most 10 minutes. */
export const TEST_BUILDS: Record<string, { wasm: string; manifest: string; maxTimelockMs: number }> = {
  picks: { wasm: "contracts/picks/build/testnet-v2/contract.wasm", manifest: "contracts/picks/build/testnet-v2/manifest.json", maxTimelockMs: 600_000 },
};
/** Race, Vault, Desk, Sponsor need no test build: Race has no timelock and takes its owner at first setup; Vault's and
 *  Desk's timelocks are init settings (the scenario PRs set 120 s); Sponsor has none. */
export function checkTestBuild(name: string, wasm: Buffer, manifest: any, auditedSource: string, testAddresses: string[]): string[] {
  const t = TEST_BUILDS[name], why: string[] = [];
  if (!t) return [`${name} has no test build`];
  if (!manifest || manifest.sha256 !== sha256(wasm)) why.push("the build doesn't match its manifest (rebuild it)");
  if (manifest?.auditedSha256 !== auditedSource) why.push(`it wasn't made from today's audited ${name} source (${String(manifest?.auditedSha256).slice(0, 12)}…, want ${auditedSource.slice(0, 12)}…)`);
  if (!testAddresses.includes(manifest?.owner)) why.push("its owner isn't one of this test chain's wallets (build it with --owner from `owner-address`)");
  if (!(Number(manifest?.timelockMs) > 0 && Number(manifest?.timelockMs) <= t.maxTimelockMs)) why.push(`its timelock ${manifest?.timelockMs} ms is not 1 ms to ${t.maxTimelockMs / 60000} min`);
  if (sha256(wasm) === auditedSource) why.push("it is the mainnet build, not the test build");
  return why;
}

/** Uploads one of our built contracts from a new throwaway key (no init: the scenario PRs set each one up).
 *  Release builds are sha-checked against contracts/hashes.json "source"; Picks uploads its test build (above). */
export async function uploadContract(root: string, rpc: string, name: string) {
  refuseLiveRoot(root);
  const hashes = JSON.parse(fs.readFileSync(path.join(REPO, "contracts", "hashes.json"), "utf8"));
  if (!hashes[name] || typeof hashes[name] !== "string" && !hashes[name]?.source || name === "_" || name === "emergency") throw new Error(`unknown contract "${name}" (one of: ${Object.keys(hashes).filter((k) => k !== "_" && k !== "emergency").join(", ")})`);
  const source: string = typeof hashes[name] === "string" ? hashes[name] : hashes[name].source;
  const { provider, info } = await testChain(root, rpc);
  let bytecode: Buffer;
  if (TEST_BUILDS[name]) {
    const t = TEST_BUILDS[name], wf = path.join(REPO, t.wasm), mf = path.join(REPO, t.manifest);
    if (!fs.existsSync(wf) || !fs.existsSync(mf)) throw new Error(`${name}: no test build yet. Build it: node contracts/picks/scripts/build-testnet-v2.cjs --owner <owner-address> --timelock-min 2`);
    bytecode = fs.readFileSync(wf);
    const why = checkTestBuild(name, bytecode, JSON.parse(fs.readFileSync(mf, "utf8")), source, [info.genesis, ...Object.values<string>(info.wallets)]);
    if (why.length) throw new Error(`${name} test build refused: ${why.join("; ")}`);
  } else bytecode = pinned(path.join(REPO, "contracts", name, "build", "release", "contract.wasm"), source, name);
  const keys: any = harnessKeys(root);
  keys.harness.contracts ??= {};
  if (!keys.harness.contracts[name]) { keys.harness.contracts[name] = newWif(); fs.writeFileSync(keysFile(root), JSON.stringify(keys, null, 2) + "\n", { mode: 0o600 }); }
  const s = Signer.fromWif(keys.harness.contracts[name]); s.provider = provider;
  const genesis = Signer.fromWif(keys.genesis); genesis.provider = provider;
  await upload(s, bytecode, TEST_BUILDS[name] ? `${name} (test build)` : name, genesis);
  const f = path.join(root, "scenarios.json");
  const j = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
  j.contracts = { ...(j.contracts ?? {}), [name]: s.getAddress() };
  fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
}

/** The public address a test build's owner should be: the test chain's genesis wallet (prints no key). */
export function ownerAddress(root: string): string {
  refuseLiveRoot(root);
  const f = path.join(root, "testchain.json");
  if (!fs.existsSync(f)) throw new Error(`no ${f}: run the test chain's bootstrap first`);
  return JSON.parse(fs.readFileSync(f, "utf8")).genesis;
}

type Ctx = { provider: Provider; chainId: string; info: any; keys: any; sc: any; token: Contract; signer: (w: string) => Signer };
type Scenario = { name: string; expect: string; run: (c: Ctx) => Promise<string> };
const ok = (name: string, why: string) => line(name, "PASS", why);
const bad = (name: string, why: string) => line(name, "FAIL", why);

/** PR1's base scenarios. Each states its expected result first; later PRs add Vault, Picks, Race, Desk, Sponsor. */
export const SCENARIOS: Scenario[] = [
  { name: "chain-guard", expect: "the chain id is this test chain's, not mainnet's",
    run: async (c) => (c.chainId !== MAINNET_CHAIN_ID && c.chainId === c.info.chainId ? ok("chain-guard", `chain id ${c.chainId}`) : bad("chain-guard", "wrong chain")) },
  { name: "name-service", expect: "koin → the test KOIN, vhp → tVHP",
    run: async (c) => {
      const k = await nsAddress(c.provider, c.sc.nameService, "koin"), v = await nsAddress(c.provider, c.sc.nameService, "vhp");
      return k === c.info.koin && v === c.sc.tvhp ? ok("name-service", "koin and vhp resolve") : bad("name-service", `koin → ${k}, vhp → ${v}`);
    } },
  { name: "tvhp-balances", expect: "rich 1000, spare 100, poor 10 tVHP (at least: scenarios may move some)",
    run: async (c) => {
      const got: string[] = [];
      for (const n of Object.keys(TVHP)) got.push(`${n} ${utils.formatUnits((await c.token.functions.balanceOf({ owner: c.info.wallets[n] })).result?.value ?? "0", 8)}`);
      const zero = got.filter((g) => / 0$/.test(g));
      return zero.length ? bad("tvhp-balances", got.join(", ")) : ok("tvhp-balances", got.join(", "));
    } },
  { name: "tvhp-approve", expect: "rich approves spare for 5 tVHP; allowance reads 5; then back to 0",
    run: async (c) => {
      const rich = c.signer("rich"), spare = c.info.wallets.spare;
      const t = new Contract({ id: c.sc.tvhp, abi: utils.tokenAbi, provider: c.provider, signer: rich });
      const approve = async (v: string) => send(rich, [(await t.functions.approve({ owner: rich.getAddress(), spender: spare, value: v }, { onlyOperation: true })).operation], `approve ${v}`);
      await approve(utils.parseUnits("5", 8));
      const a = (await t.functions.allowance({ owner: rich.getAddress(), spender: spare })).result?.value ?? "0";
      await approve("0");
      return a === utils.parseUnits("5", 8) ? ok("tvhp-approve", "allowance 5, reset to 0") : bad("tvhp-approve", `allowance ${a}`);
    } },
  { name: "tvhp-unsigned-transfer", expect: "spare cannot move rich's tVHP by calling the token directly (refused)",
    run: async (c) => {
      const spare = c.signer("spare");
      const t = new Contract({ id: c.sc.tvhp, abi: utils.tokenAbi, provider: c.provider, signer: spare });
      try {
        await send(spare, [(await t.functions.transfer({ from: c.info.wallets.rich, to: spare.getAddress(), value: "1" }, { onlyOperation: true })).operation], "spare moves rich's tVHP");
        return bad("tvhp-unsigned-transfer", "the transfer went through");
      } catch (e: any) { return ok("tvhp-unsigned-transfer", `refused (${String(e?.message ?? e).slice(0, 80)})`); }
    } },
  { name: "mana-levels", expect: "rich has 25+ Mana, poor has less than 25 (Seed Sponsor's two cases)",
    run: async (c) => {
      const m = async (n: string) => Number(utils.formatUnits(await c.provider.getAccountRc(c.info.wallets[n]), 8));
      const r = await m("rich"), p = await m("poor");
      return r >= 25 && p < 25 ? ok("mana-levels", `rich ${r}, poor ${p}`) : bad("mana-levels", `rich ${r}, poor ${p}`);
    } },
  { name: "rc-limit-too-high", expect: "a send whose rc limit is above the payer's Mana is refused before any block",
    run: async (c) => {
      const poor = c.signer("poor");
      const rc = BigInt(await c.provider.getAccountRc(poor.getAddress()));
      const t = new Contract({ id: c.sc.tvhp, abi: utils.tokenAbi, provider: c.provider, signer: poor });
      try {
        const tx = new Transaction({ signer: poor, provider: c.provider, options: { rcLimit: (rc * 2n + 1n).toString() } });
        await tx.pushOperation((await t.functions.approve({ owner: poor.getAddress(), spender: c.info.wallets.spare, value: "0" }, { onlyOperation: true })).operation);
        await tx.prepare(); await tx.sign(); await tx.send();
        return bad("rc-limit-too-high", "accepted");
      } catch (e: any) { return ok("rc-limit-too-high", `refused (${String(e?.message ?? e).slice(0, 80)})`); }
    } },
];

export async function run(root: string, rpc: string, which: string) {
  refuseLiveRoot(root);
  const { provider, chainId, info } = await testChain(root, rpc);
  const f = path.join(root, "scenarios.json");
  if (!fs.existsSync(f)) throw new Error(`no ${f}: run deploy first`);
  const sc = JSON.parse(fs.readFileSync(f, "utf8"));
  const keys: any = readKeys(root);
  const signer = (w: string) => { const s = Signer.fromWif(keys.wallets[w]); s.provider = provider; return s; };
  const token = new Contract({ id: sc.tvhp, abi: utils.tokenAbi, provider });
  const ctx: Ctx = { provider, chainId, info, keys, sc, token, signer };
  const list = which === "all" ? SCENARIOS : SCENARIOS.filter((s) => s.name === which);
  if (!list.length) throw new Error(`no scenario "${which}" (one of: ${SCENARIOS.map((s) => s.name).join(", ")})`);
  let fails = 0;
  for (const s of list) {
    let out: string;
    try { out = await s.run(ctx); } catch (e: any) { out = line(s.name, "FAIL", `error: ${String(e?.message ?? e).slice(0, 120)}`); }
    if (/: FAIL/.test(out)) fails++;
    say(out);
  }
  say(`${list.length - fails} of ${list.length} scenarios passed.`);
  if (fails) process.exitCode = 1;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  const cmd = argv.find((a) => ["deploy", "run", "upload", "owner-address"].includes(a));
  const opt = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
  const root = opt("root", "C:\\kg-testchain")!, rpc = opt("rpc", DEFAULT_RPC)!;
  const arg = cmd ? argv[argv.indexOf(cmd) + 1] : undefined;
  const go = async () => {
    if (cmd === "deploy") return deploy(root, rpc);
    if (cmd === "run") return run(root, rpc, arg && !arg.startsWith("--") ? arg : "all");
    if (cmd === "owner-address") return say(ownerAddress(root));
    if (cmd === "upload") { if (!arg || arg.startsWith("--")) throw new Error("upload needs a contract name"); return uploadContract(root, rpc, arg); }
    throw new Error(`usage: testchain-scenarios.ts deploy | run [name|all] | upload <contract> | owner-address [--root C:\\kg-testchain] (got: ${JSON.stringify(argv)})`);
  };
  go().catch((e) => { console.error(`✖ ${e?.message ?? e}`); process.exitCode = 1; });
}
