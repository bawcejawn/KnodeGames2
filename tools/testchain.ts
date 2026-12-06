/**
 * Knode private TEST chain (D-1102): a brand-new Koinos chain on the owner's PC, for checks the frozen public testnet
 * can't do (Seed Sponsor v4: get_account_rc inside authorize). Started by ops/testchain/testchain.ps1; never by a chat.
 *
 *   npx tsx tools/testchain.ts init      --root C:\kg-testchain   throwaway keys + genesis + config (refuses if they exist)
 *   npx tsx tools/testchain.ts bootstrap --root C:\kg-testchain   upload KOIN (with Mana), fund the test wallets, point
 *                                                                 get_account_rc / consume_account_rc at KOIN (like mainnet)
 *   npx tsx tools/testchain.ts status    --root C:\kg-testchain   height, chain id, each test wallet's KOIN and Mana
 *
 * Safety (the owner's rules): every key here is NEW and throwaway (made by `init`, kept in <root>\keys\keys.json, never
 * printed); the chain id is checked to be NOT mainnet before anything is sent; the RPC is the test chain's own port
 * (127.0.0.1:8180 by default), never a live node. Nothing here reads the repository's .env.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { Provider, Signer, Contract, Transaction, utils } from "koilib";

export const MAINNET_CHAIN_ID = "EiBZK_GGVP0H_fXVAM3j6EAuz3-B-l3ejxRSewi7qIBfSA==";
export const DEFAULT_RPC = "http://127.0.0.1:8180";
/** The KOIN contract with Mana (Koinos C++ system contract, as shipped in @roamin/local-koinos 0.4.16, MIT). */
export const KOIN_WASM_SHA256 = "28b75ae3720f7b2ed2014439e5941dc3c1f7da200eed96c68c4a6cc452867e71";
/** System call ids (koinos.chain.system_call_id) and the KOIN contract's entry points for them. */
export const SYSCALL = { get_account_rc: 201, consume_account_rc: 202 } as const;
export const KOIN_ENTRY = { get_account_rc: 0x2d464aab, consume_account_rc: 0x80e3f5c9 } as const;
/** Test wallets and the KOIN each gets (8 decimals). "rich" has 25+ Mana, "poor" has less (Seed Sponsor's two cases). */
export const WALLETS: Record<string, string> = { rich: "1000", poor: "10", spare: "100" };
/** Mana every account has before KOIN is set up (genesis object max_account_resources): 10,000 Mana, so the
 *  bootstrap uploads can pay. After the bootstrap, Mana comes from KOIN, as on mainnet. */
export const BOOT_MAX_RC = 1_000_000_000_000n;

const KEY = {
  genesis: "EiC3nO+XbeKg4C8ugW7M7XdfmJKY4i3l91KoJWxosQPImA==",              // sha256("object_key::genesis_key")
  maxAccountResources: "EiB7eqyh1n1vpsS7Ggp7ZnqGSKNr+dHFvusyM/gV6rZhXg==", // sha256("object_key::max_account_resources")
};
/** The genesis objects a chain needs (mainnet's own values, from the pinned koinos/koinos config-example). */
export const KEEP_KEYS = [
  KEY.genesis, KEY.maxAccountResources,
  "EiAcNQJ8B7BQ+R1Wxk07JBFi/6X6oMQR8avARhKkydjkMg==", // resource_limit_data
  "EiBMezfqu4tFcVyqG9ZYM/6TQTvcTJJpoh9HhlYEXzI2CA==", // protocol_descriptor
  "EiDFT+hxwJ6HJQ/FD9EWzMPpwP3bYTaCQ1r1oAf1VK+Hwg==", // compute_bandwidth_registry
  "EiDdT5YKsc6rkqh1bb/k+YQpDkDPEnQPlKEZwlcv2P+4lw==", // block_hash_code
];

const varint = (n: bigint): number[] => { const out: number[] = []; do { let b = Number(n & 0x7fn); n >>= 7n; if (n) b |= 0x80; out.push(b); } while (n); return out; };

/** A test chain's genesis: mainnet's six system objects, with OUR genesis address and the boot Mana. The mainnet KOIN
 *  claim entries (zone 0x01) are left out. Any other difference is refused, so a changed template is noticed. */
export function buildGenesis(template: { entries: any[] }, genesisAddress: string, maxRc = BOOT_MAX_RC) {
  const sys = template.entries.filter((e) => e.space && e.space.system === true && !e.space.zone && e.space.id === undefined);
  const keys = sys.map((e) => e.key).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...KEEP_KEYS].sort())) throw new Error(`the genesis template's system objects are not the 6 expected: ${keys.join(", ")}`);
  const addr = utils.decodeBase58(genesisAddress);
  if (addr.length !== 25) throw new Error("bad genesis address");
  return {
    entries: sys.map((e) => {
      if (e.key === KEY.genesis) return { space: { system: true }, key: e.key, value: Buffer.from(addr).toString("base64") };
      if (e.key === KEY.maxAccountResources) return { space: { system: true }, key: e.key, value: Buffer.from([0x08, ...varint(maxRc)]).toString("base64") };
      return { space: { system: true }, key: e.key, value: e.value };
    }),
  };
}

/** The node config: no peers, no gossip wait, the federated producer (blocks every 5 s, signed by the genesis key). */
export const CONFIG_YML = `# Knode TEST chain (D-1102). No peers: this chain talks to nobody.
global:
  amqp: amqp://guest:guest@amqp:5672/
  log-level: info
  log-color: false
  log-datetime: true
  log-dir: logs
  instance-id: KnodeTestchain
  fork-algorithm: fifo
  blacklist:
    - block_store.add_block
    - chain.propose_block

block_producer:
  algorithm: federated
  gossip-production: false

jsonrpc:
  listen: /tcp/8080

p2p:
  listen: /ip4/127.0.0.1/tcp/8888
  peer: []
  disable-gossip: true
`;

export type Keys = { genesis: string; koin: string; wallets: Record<string, string> };
export const keysFile = (root: string) => path.join(root, "keys", "keys.json");
export const newWif = () => new Signer({ privateKey: crypto.randomBytes(32).toString("hex") }).getPrivateKey("wif");
const say = (s: string) => console.log(s);

export function readKeys(root: string): Keys {
  const f = keysFile(root);
  if (!fs.existsSync(f)) throw new Error(`no ${f}: run init first (testchain.ps1 start does it)`);
  return JSON.parse(fs.readFileSync(f, "utf8"));
}

export function init(root: string, templatePath: string) {
  const f = keysFile(root);
  if (fs.existsSync(f)) throw new Error(`${f} exists: this test chain is already set up (testchain.ps1 reset starts over)`);
  const keys: Keys = { genesis: newWif(), koin: newWif(), wallets: Object.fromEntries(Object.keys(WALLETS).map((n) => [n, newWif()])) };
  const genesisAddr = Signer.fromWif(keys.genesis).getAddress();
  const genesis = buildGenesis(JSON.parse(fs.readFileSync(templatePath, "utf8")), genesisAddr);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(keys, null, 2) + "\n", { mode: 0o600 });
  const bp = path.join(root, "basedir", "block_producer");
  fs.mkdirSync(bp, { recursive: true });
  fs.writeFileSync(path.join(bp, "private.key"), keys.genesis + "\n", { mode: 0o600 });
  const cfg = path.join(root, "koinos", "config");
  fs.mkdirSync(cfg, { recursive: true });
  fs.writeFileSync(path.join(cfg, "genesis_data.json"), JSON.stringify(genesis, null, 2) + "\n");
  fs.writeFileSync(path.join(cfg, "config.yml"), CONFIG_YML);
  say(`OK  new throwaway keys in ${f} (test chain only; never printed)`);
  say(`OK  genesis address ${genesisAddr}`);
}

export async function connect(rpc: string) {
  const provider = new Provider([rpc]);
  let head: any;
  for (let i = 0; i < 60; i++) {
    try { head = await provider.getHeadInfo(); if (Number(head.head_topology?.height ?? 0) >= 1) break; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (!head || Number(head.head_topology?.height ?? 0) < 1) throw new Error(`the test chain at ${rpc} isn't producing (no block 1 after 2 minutes): testchain.ps1 status`);
  const chainId = await provider.getChainId();
  if (chainId === MAINNET_CHAIN_ID) throw new Error(`${rpc} is MAINNET. Stopping; nothing was sent.`);
  return { provider, chainId, height: Number(head.head_topology.height) };
}

/** Each boot transaction may use at most 2,000 Mana. The mempool reserves a pending transaction's whole rc limit until
 *  it is irreversible (~60 blocks, 5 minutes here): one transaction asking for ALL of a payer's Mana blocks that payer's
 *  next one ("insufficient pending account resources", the owner's first run, 3 Dec 1:25 PM). */
export const BOOT_RC_LIMIT = 200_000_000_000n;
/** Harness transactions ask for a small, fixed Mana limit instead of 95% of the payer's Mana: the mempool holds the whole
 *  limit until the block is irreversible (~5 min), so 95% made every next genesis-paid step wait (owner's run 6 Dec 2 AM:
 *  ~11 waits of 30 s per step). 10 KOIN of Mana is far above any plain call; uploads ask for uploadRc(size). */
export const SEND_RC_LIMIT = 1_000_000_000n;
/** About 1.2 KOIN of Mana per KB of code + 10 (the measured rule from the testnet Picks upload), with 50% headroom. */
export const uploadRc = (bytes: number) => (BigInt(Math.ceil((bytes / 1024) * 1.2 + 10)) * 150_000_000n);
export const rcLimitFor = async (signer: Signer, want?: bigint) => {
  const rc = BigInt(await signer.provider!.getAccountRc(signer.getAddress()));
  let cap = (rc * 95n) / 100n;
  if (want !== undefined && want < cap) cap = want;
  // A 0 limit is dropped from the signed header (protobuf leaves out zero), and the node then answers
  // "missing expected field in transaction header: rc_limit" (owner's run, 6 Dec 1:20 AM). Say what is wrong instead.
  if (cap <= 0n) throw new Error(`${signer.getAddress()} has no Mana on the test chain, so it can't pay for a transaction`);
  return (cap < BOOT_RC_LIMIT ? cap : BOOT_RC_LIMIT).toString();
};
/** Waits out the mempool's reservation (code 104) instead of stopping: up to 8 minutes, then gives up with the reason. */
export async function retrying<T>(what: string, f: () => Promise<T>): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await f(); } catch (e: any) {
      const m = String(e?.message ?? e);
      if (!/insufficient pending account resources|"code":104/.test(m) || i >= 16) throw new Error(`${what}: ${m}`);
      say(`..  ${what}: the payer's Mana is still reserved by its last transaction; waiting 30 s (try ${i} of 16)`);
      await new Promise((r) => setTimeout(r, 30_000));
    }
  }
}

/** `payer` (optional) pays the Mana and signs too; `signer` still authorizes the operations (e.g. a fresh contract key
 *  that holds no KOIN uploads its contract while the genesis wallet pays). */
export async function send(signer: Signer, operations: any[], what: string, payer?: Signer, rc: bigint = SEND_RC_LIMIT) {
  await retrying(what, async () => {
    const pay = payer ?? signer;
    const tx = new Transaction({ signer, provider: signer.provider, options: { rcLimit: await rcLimitFor(pay, rc), ...(payer && { payer: payer.getAddress() }) } });
    for (const op of operations) await tx.pushOperation(op);
    await tx.prepare();
    await tx.sign();
    if (payer && payer.getAddress() !== signer.getAddress()) await payer.signTransaction(tx.transaction);
    const receipt: any = await tx.send();
    if (receipt?.reverted) throw new Error(`${what}: reverted${receipt.logs?.length ? ` (${receipt.logs.join("; ").slice(0, 160)})` : ""}`);
    await tx.wait("byBlock", 60_000);
  });
  say(`OK  ${what}`);
}

/** Safe to run again on a half-done chain (the owner's first run stopped after step 2): each step checks first. */
export async function bootstrap(root: string, rpc: string, koinWasm: string) {
  const keys = readKeys(root);
  const { provider, chainId } = await connect(rpc);
  const bytecode = fs.readFileSync(koinWasm);
  const sha = crypto.createHash("sha256").update(bytecode).digest("hex");
  if (sha !== KOIN_WASM_SHA256) throw new Error(`${koinWasm} is not the pinned KOIN contract (sha256 ${sha})`);
  const genesis = Signer.fromWif(keys.genesis); genesis.provider = provider;
  const koinSigner = Signer.fromWif(keys.koin); koinSigner.provider = provider;
  const koinId = koinSigner.getAddress();
  const koin = new Contract({ id: koinId, abi: utils.tokenAbi, provider, signer: koinSigner, bytecode });
  if (fs.existsSync(path.join(root, "testchain.json"))) { say("Already set up. Status:"); return status(root, rpc); }
  const balance = async (a: string): Promise<bigint | null> => {
    try { return BigInt((await koin.functions.balanceOf({ owner: a })).result?.value ?? "0"); } catch { return null; }
  };

  // 1. KOIN contract (skipped if it already answers).
  if ((await balance(koinId)) === null) {
    await retrying("upload KOIN", async () => {
      const { transaction } = await koin.deploy({ rcLimit: await rcLimitFor(koinSigner) });
      await transaction!.wait("byBlock", 60_000);
    });
    say(`OK  KOIN contract uploaded at ${koinId}`);
  } else say(`OK  KOIN contract already at ${koinId}`);
  // 2. System contract flag (setting it again is harmless).
  await send(genesis, [{ set_system_contract: { contract_id: koinId, system_contract: true } }], "KOIN marked as a system contract");
  // 3. Mint, only to wallets that have no KOIN yet.
  const to = { genesis: genesis.getAddress(), ...Object.fromEntries(Object.entries(keys.wallets).map(([n, w]) => [n, Signer.fromWif(w).getAddress()])) };
  const amounts: Record<string, string> = { genesis: "1000", ...WALLETS };
  const ops = [], minted: string[] = [];
  for (const [n, a] of Object.entries(to)) {
    if (((await balance(a)) ?? 0n) > 0n) continue;
    ops.push((await koin.functions.mint({ to: a, value: utils.parseUnits(amounts[n], 8) }, { onlyOperation: true })).operation);
    minted.push(`${n} ${amounts[n]}`);
  }
  if (ops.length) await send(koinSigner, ops, `KOIN minted: ${minted.join(", ")}`);
  else say("OK  test wallets already funded");
  // 4. Mana from KOIN (setting the same target again is harmless).
  await send(genesis, [
    { set_system_call: { call_id: SYSCALL.get_account_rc, target: { system_call_bundle: { contract_id: koinId, entry_point: KOIN_ENTRY.get_account_rc } } } },
    { set_system_call: { call_id: SYSCALL.consume_account_rc, target: { system_call_bundle: { contract_id: koinId, entry_point: KOIN_ENTRY.consume_account_rc } } } },
  ], "Mana now comes from KOIN (get_account_rc / consume_account_rc), like mainnet");
  const info = { rpc, chainId, koin: koinId, genesis: to.genesis, wallets: Object.fromEntries(Object.entries(to).filter(([n]) => n !== "genesis")), keysFile: keysFile(root), at: new Date().toISOString() };
  fs.writeFileSync(path.join(root, "testchain.json"), JSON.stringify(info, null, 2) + "\n");
  return status(root, rpc);
}

export async function status(root: string, rpc: string) {
  const { provider, chainId, height } = await connect(rpc);
  say(`RPC       ${rpc}`);
  say(`Chain id  ${chainId}   (not mainnet ✔)`);
  say(`Block     ${height}`);
  const f = path.join(root, "testchain.json");
  if (!fs.existsSync(f)) { say("Not set up yet: run testchain.ps1 start"); return; }
  const info = JSON.parse(fs.readFileSync(f, "utf8"));
  const koin = new Contract({ id: info.koin, abi: utils.tokenAbi, provider });
  say(`KOIN      ${info.koin}`);
  for (const [n, a] of Object.entries<string>({ genesis: info.genesis, ...info.wallets })) {
    const bal = (await koin.functions.balanceOf({ owner: a })).result?.value ?? "0";
    const rc = await provider.getAccountRc(a);
    say(`${n.padEnd(8)}  ${a}  KOIN ${utils.formatUnits(bal, 8).padStart(10)}  Mana ${utils.formatUnits(rc, 8).padStart(10)}`);
  }
  say(`Test-wallet keys: ${info.keysFile} (test chain only)`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  // The command is the first known word (a Windows shell can put words before it); options are --name value pairs.
  const CMDS = ["init", "bootstrap", "status"];
  const cmd = argv.find((a) => CMDS.includes(a));
  const rest = argv;
  const opt = (k: string, d?: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : d; };
  const root = opt("root", "C:\\kg-testchain")!;
  const rpc = opt("rpc", DEFAULT_RPC)!;
  const run = async () => {
    if (cmd === "init") return init(root, opt("template", path.join(root, "koinos", "config-example", "genesis_data.json"))!);
    if (cmd === "bootstrap") return bootstrap(root, rpc, opt("koin", path.join(root, "downloads", "package", "system-contracts", "koin.wasm"))!);
    if (cmd === "status") return status(root, rpc);
    throw new Error(`usage: testchain.ts init|bootstrap|status [--root C:\\kg-testchain] [--rpc http://127.0.0.1:8180] (got: ${JSON.stringify(argv)})`);
  };
  run().catch((e) => { console.error(`✖ ${e?.message ?? e}`); process.exitCode = 1; });
}
