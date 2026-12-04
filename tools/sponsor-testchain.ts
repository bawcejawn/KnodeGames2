/**
 * Sponsor v4 on the PRIVATE TEST CHAIN (Architecture's D-1102, ops/testchain): the one check the 236 contract tests
 * can't make. The MockVM has no get_account_rc, so it proves on a real chain that sponsor v4 reads a wallet's own
 * Mana inside `authorize` (and `would_pay`), and refuses a wallet with 25+ Mana of its own.
 *
 *   npx tsx tools/sponsor-testchain.ts C:\kg-testchain            dry run: shows the plan, reads only
 *   npx tsx tools/sponsor-testchain.ts C:\kg-testchain --send     runs it on the test chain
 *
 * What it does (each step prints OK / PASS / FAIL):
 *   1. Reads <root>\testchain.json (RPC, chain id, KOIN, wallets). The node's chain id must be that one, never mainnet.
 *   2. The sponsor build must be the v4 trial (sha256 SPONSOR_V4_TRIAL in bot/sponsor.ts).
 *   3. Uploads it on the test chain's "spare" wallet (100 test KOIN), unless it's there already.
 *   4. Settings: switched on, the owner's v4 values (self-pay 25, wallet 60, pace off) and a 100,000 Mana reserve,
 *      so a wallet without 25 Mana is told "at its reserve" (the sponsor holds under 100).
 *   5. would_pay "rich" (1000 Mana): must say it has its own Mana.          (get_account_rc, read)
 *   6. would_pay "poor" (10 Mana): must say the sponsor is at its reserve.  (the sponsor's own Mana, read)
 *   7. "rich" sends a tiny KOIN transfer with the sponsor as payer: must be REFUSED, and the node's error
 *      should name "has its own Mana" (get_account_rc inside authorize: THE proof).
 *
 * Safety: test chain only. The keys are the test chain's own throwaway keys (<root>\keys\keys.json, made by
 * tools/testchain.ts). They are never printed, and the repository's .env is never read. It refuses the mainnet chain
 * id, and any chain id but the one in testchain.json.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { Signer, Provider, Contract, Transaction } from "koilib";
import { tokenAbi } from "../bot/token-abi.ts";

export const MAINNET_CHAIN_ID = "EiBZK_GGVP0H_fXVAM3j6EAuz3-B-l3ejxRSewi7qIBfSA==";
export const SPONSOR_V4_TRIAL = "d079d3399ef9b923a72f518de9d9557ba5ab4e62b0bbf6705a250b70de0d7cee";
const WASM = "contracts/sponsor/build/release/contract.wasm";
const ABI = "contracts/sponsor/abi/sponsor.koilib.json";
const MANA = (n: number) => String(BigInt(Math.round(n * 1e8)));
export const OWN_MANA_TEXT = "has its own Mana, so it pays for itself";
export const RESERVE_TEXT = "at its reserve";

/** The settings for the check: the owner's v4 values, a reserve above what the test sponsor holds. */
export function testConfig(a: { game: string; desk: string; koin: string }) {
  return {
    enabled: true, game: a.game, desk: a.desk, tokens: [a.koin], vhp: a.koin, min_vhp: "1",
    max_mana_per_tx: MANA(4.5), max_mana_per_account_day: MANA(40), max_mana_per_account_week: MANA(280),
    max_mana_per_day: MANA(5000), max_mana_free_day: MANA(2000), allowed: [], mana_caps: [], game_has_vault: false,
    self_pay_mana: MANA(25), wallet_mana: MANA(60), pace_pct: 0, reserve_mana: MANA(100000),
  };
}

/** The test chain's files: testchain.json (public facts) and keys/keys.json (throwaway keys, never printed). */
export function readTestchain(root: string) {
  const info = JSON.parse(fs.readFileSync(path.join(root, "testchain.json"), "utf8"));
  const keys = JSON.parse(fs.readFileSync(path.join(root, "keys", "keys.json"), "utf8"));
  for (const n of ["rich", "poor", "spare"]) if (!info.wallets?.[n] || !keys.wallets?.[n]) throw new Error(`testchain.json / keys.json has no "${n}" wallet: run testchain.ps1 start first.`);
  if (!info.rpc || !info.chainId || !info.koin || !info.genesis) throw new Error("testchain.json is incomplete: run testchain.ps1 start first.");
  if (info.chainId === MAINNET_CHAIN_ID) throw new Error("testchain.json names the MAINNET chain id. Stopping.");
  return { info, keys };
}

/** A pass/fail line for a would_pay answer. */
export function judge(step: string, reason: string | undefined, want: string) {
  const ok = String(reason ?? "").includes(want);
  return { ok, line: `${ok ? "PASS" : "FAIL"}  ${step}: ${reason ? `"${reason}"` : "(no reason: it would pay)"}${ok ? "" : `  (expected "${want}")`}` };
}

async function main() {
  const args = process.argv.slice(2);
  const root = args.find((x) => !x.startsWith("--"));
  const send = args.includes("--send");
  if (!root) throw new Error("Usage: npx tsx tools/sponsor-testchain.ts <test chain folder, e.g. C:\\kg-testchain> [--send]");
  const { info, keys } = readTestchain(root);
  const provider = new Provider([info.rpc]);
  const id = await provider.getChainId();
  if (id === MAINNET_CHAIN_ID) throw new Error(`${info.rpc} is MAINNET. Stopping; nothing was sent.`);
  if (id !== info.chainId) throw new Error(`${info.rpc} answers chain id ${id}, not the test chain's ${info.chainId}. Stopping; nothing was sent.`);
  console.log(`TEST-CHAIN CHECK  ${new Date().toISOString()}\nRPC ${info.rpc}  chain id ${id} (test chain, not mainnet)`);

  const wasm = fs.readFileSync(WASM);
  const sha = crypto.createHash("sha256").update(wasm).digest("hex");
  if (sha !== SPONSOR_V4_TRIAL) throw new Error(`${WASM} is not the v4 trial build (sha256 ${sha}). Build it: cd contracts/sponsor; npm test; npm run check.`);
  console.log(`OK    build is the v4 trial (${sha.slice(0, 12)}…)`);

  const sponsorSigner = Signer.fromWif(keys.wallets.spare); sponsorSigner.provider = provider;
  const rich = Signer.fromWif(keys.wallets.rich); rich.provider = provider;
  const sp = sponsorSigner.getAddress();
  if (sp !== info.wallets.spare || rich.getAddress() !== info.wallets.rich) throw new Error("keys.json doesn't match testchain.json. Stopping.");
  const desk = Signer.fromSeed("kg-testchain sponsor check: desk placeholder").getAddress();   // a valid address with no account
  const abi = JSON.parse(fs.readFileSync(ABI, "utf8"));
  const sponsor = new Contract({ id: sp, abi, provider, signer: sponsorSigner, bytecode: wasm });
  const mana = async (a: string) => Number(await provider.getAccountRc(a)) / 1e8;
  console.log(`      sponsor (spare) ${sp}: ${await mana(sp)} Mana · rich ${info.wallets.rich}: ${await mana(info.wallets.rich)} · poor ${info.wallets.poor}: ${await mana(info.wallets.poor)}`);
  if (!send) { console.log("\nDry run only: nothing was sent. Add --send to upload, set the settings and run the three checks on the TEST chain."); return; }

  // The test chain doesn't enable get_contract_metadata (system call 112, "thunk 112 is not enabled"), so ask the
  // sponsor itself: a contract that answers get_config is already uploaded; anything else means "not there yet".
  const uploaded = await (sponsor.functions as any).get_config({}).then(() => true, () => false);
  if (!uploaded) {
    const { operation } = await sponsor.deploy({ abi: JSON.stringify(abi), authorizesCallContract: false, authorizesTransactionApplication: true, authorizesUploadContract: false, onlyOperation: true } as any);
    const up = new Transaction({ signer: sponsorSigner, provider, options: { payer: sp, payee: sp, rcLimit: MANA(90) } });
    await up.pushOperation(operation);
    const rec: any = await up.send();
    if (rec?.reverted) throw new Error(`upload reverted: ${JSON.stringify(rec.logs)}`);
    await up.wait("byBlock", 60_000);
    console.log("OK    sponsor v4 uploaded on the spare wallet");
  } else console.log("OK    sponsor already uploaded on the spare wallet");

  const r = await (sponsor.functions as any).set_config({ config: testConfig({ game: info.genesis, desk, koin: info.koin }) }, { rcLimit: MANA(5) });
  await r.transaction.wait("byBlock", 60_000);
  console.log("OK    settings: on, self-pay 25, wallet 60, pace off, reserve 100,000");

  const results: boolean[] = [];
  const wp = async (who: string) => ((await (sponsor.functions as any).would_pay({ account: who, rc_limit: MANA(1) })).result ?? {});
  const a = judge("would_pay rich (1000 Mana)", (await wp(info.wallets.rich)).reason, OWN_MANA_TEXT); console.log(a.line); results.push(a.ok);
  const b = judge("would_pay poor (10 Mana)", (await wp(info.wallets.poor)).reason, RESERVE_TEXT); console.log(b.line); results.push(b.ok);

  // THE proof: a real transaction from "rich" naming the sponsor as payer is refused inside authorize.
  const koin = new Contract({ id: info.koin, abi: tokenAbi as any, provider, signer: rich });
  const op = (await (koin.functions as any).transfer({ from: rich.getAddress(), to: info.wallets.poor, value: "1" }, { onlyOperation: true })).operation;
  const tx = new Transaction({ signer: rich, provider, options: { payer: sp, payee: rich.getAddress(), rcLimit: MANA(1) } });
  await tx.pushOperation(op);
  let err = "";
  try { await tx.prepare(); await tx.sign(); const s = await tx.send(); await s.wait?.("byBlock", 30_000); } catch (e) { err = String((e as Error).message || e); }
  const c = { ok: err !== "" && err.includes(OWN_MANA_TEXT), line: "" };
  c.line = err === "" ? "FAIL  rich sends with the sponsor as payer: it was ACCEPTED (expected a refusal)"
    : `${c.ok ? "PASS" : "CHECK"}  rich sends with the sponsor as payer: refused: ${err.slice(0, 300)}`;
  console.log(c.line); results.push(c.ok);
  console.log(results.every(Boolean) ? "\nALL PASS: sponsor v4 reads a wallet's own Mana on a real chain." : "\nNot all PASS: paste everything from TEST-CHAIN CHECK down into the Seed Sponsor chat.");
  if (!results.every(Boolean)) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => { console.error(`✖ ${(e as Error).message}`); process.exitCode = 1; });
}
