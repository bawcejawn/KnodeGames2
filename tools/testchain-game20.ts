/**
 * Test-chain rehearsal of Picks game 20 (More or Fewer Cards, task #57): announce → wait → apply → picks, on the owner's
 * PRIVATE test chain only, against the Picks TEST build uploaded by `testchain-scenarios.ts upload picks` (owner = the
 * test chain's genesis wallet, 2-minute wait). Mainnet announces game 20 only after this prints PASS on every line (D-1109).
 *
 *   node node_modules\tsx\dist\cli.mjs tools/testchain-game20.ts [--root C:\kg-testchain] [--rpc http://127.0.0.1:8180]
 *
 * Same guards as tools/testchain-scenarios.ts: the chain id must be THIS test chain's (never mainnet's), the live node
 * folders are refused, no .env is read, keys stay in <root>\keys\keys.json and are never printed. It sends only to the
 * Picks test contract listed in <root>\scenarios.json. Safe to re-run: a game 20 already in force is checked, not re-announced.
 * Every check prints `SCENARIO g20-<name>: PASS|FAIL|CHECK — why`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Signer, Contract } from "koilib";
import { MAINNET_CHAIN_ID, DEFAULT_RPC, readKeys, connect, send } from "./testchain.ts";
import { refuseLiveRoot, line } from "./testchain-scenarios.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const say = (s: string) => console.log(s);

/** The exact config `npm run picks -- announce 20` sends (bot/picks.ts CARDS_GAME; a test keeps the two equal). */
export const GAME20 = Object.freeze({
  id: 20, name: "More or Fewer Cards", kind: 3, list_size: 0, number_min: "1", number_max: "2", lock_mode: 2,
  round_size: "360000", round_offset: "0", lead: "300000", ahead: "10800000",
  max_picks_per_day: 50, max_changes: 0, enabled: true,
});
const ROUND = Number(GAME20.round_size), LEAD = Number(GAME20.lead), AHEAD = Number(GAME20.ahead);

/** Does a game read from chain carry game 20's shape and limits? Returns what differs ("" = the same). */
export function sameGame(g: any, want: any = GAME20): string {
  if (!g) return "no game";
  const diff: string[] = [];
  for (const k of Object.keys(want)) {
    const have = k === "enabled" ? !!g[k] : g[k] === undefined ? (typeof want[k] === "number" ? 0 : "0") : g[k];
    if (String(have) !== String(want[k])) diff.push(`${k} ${have} (want ${want[k]})`);
  }
  return diff.join(", ");
}

/** Rounds the rehearsal picks: one open (≥ 3 rounds ahead, inside the 3 h window), one already locked, one not open yet. */
export function rounds(now: number) {
  const cur = Math.floor(now / ROUND);
  const open = cur + 4;                                   // starts 18-24 min from now: past the 5-min lock, inside 3 h
  const locked = cur;                                     // already started
  const far = Math.floor((now + AHEAD) / ROUND) + 2;      // starts more than 3 h from now
  return { open, locked, far, ok: open * ROUND - LEAD > now && open * ROUND - AHEAD <= now && locked * ROUND - LEAD <= now && far * ROUND - AHEAD > now };
}

const refused = async (f: () => Promise<unknown>) => { try { await f(); return ""; } catch (e: any) { return String(e?.message ?? e).slice(0, 90); } };

/** A refusal proven by chain state (Review R-389-1): the attempt must fail AND the state read afterwards must be the
 *  state the refusal leaves. An error alone (no Mana, a time-out, a node hiccup) never makes a PASS. The error text is
 *  shown for information only. */
export async function provenRefusal(attempt: () => Promise<unknown>, stateHeld: () => Promise<boolean>): Promise<{ ok: boolean; why: string }> {
  const err = await refused(attempt);
  const held = await stateHeld();
  if (!held) return { ok: false, why: `the chain state changed${err ? ` (the send still reported: ${err})` : ""}` };
  if (!err) return { ok: false, why: "the send reported no error, yet nothing changed on chain" };
  return { ok: true, why: `refused, state unchanged (${err})` };
}

export async function rehearse(root: string, rpc: string) {
  refuseLiveRoot(root);
  const f = path.join(root, "testchain.json"), sf = path.join(root, "scenarios.json");
  if (!fs.existsSync(f)) throw new Error(`no ${f}: run the test chain's bootstrap first`);
  if (!fs.existsSync(sf)) throw new Error(`no ${sf}: run testchain-scenarios.ts deploy first`);
  const info = JSON.parse(fs.readFileSync(f, "utf8")), sc = JSON.parse(fs.readFileSync(sf, "utf8"));
  const { provider, chainId } = await connect(rpc);
  if (chainId === MAINNET_CHAIN_ID || chainId !== info.chainId) throw new Error(`${rpc} is not this test chain (chain id ${chainId}). Stopping; nothing was sent.`);
  const picks: string | undefined = sc.contracts?.picks;
  if (!picks) throw new Error("no Picks test contract yet: run testchain-scenarios.ts upload picks first");
  const abi = JSON.parse(fs.readFileSync(path.join(REPO, "contracts", "picks", "abi", "picks.koilib.json"), "utf8"));
  const keys: any = readKeys(root);
  const signer = (wif: string) => { const s = Signer.fromWif(wif); s.provider = provider; return s; };
  const owner = signer(keys.genesis), rich = signer(keys.wallets.rich), spare = signer(keys.wallets.spare);
  const as = (s: Signer) => new Contract({ id: picks, abi, provider, signer: s }).functions as any;
  const view = new Contract({ id: picks, abi, provider }).functions as any;
  const call = async (s: Signer, method: string, args: any, what: string) => send(s, [(await as(s)[method](args, { onlyOperation: true })).operation], what);
  const getGame = async () => ((await view.get_game({ game: 20 })).result ?? {}) as any;
  const out: string[] = [];
  const put = (name: string, v: "PASS" | "FAIL" | "CHECK", why: string) => { const s = line(`g20-${name}`, v, why); out.push(s); say(s); };

  // 1. The contract is the Picks test build, owned by the test chain's genesis wallet.
  const cfg = (await view.get_config({})).result ?? {};
  put("owner", cfg.owner === owner.getAddress() ? "PASS" : "FAIL", cfg.owner === owner.getAddress() ? `Picks ${picks} is owned by the test genesis wallet` : `owner on chain ${cfg.owner}, want the test genesis wallet ${owner.getAddress()}`);
  if (cfg.owner !== owner.getAddress()) return finish(out);

  let g = await getGame();
  if (g.game && !sameGame(g.game)) {
    put("announce", "CHECK", "game 20 is already in force on this test chain with the right settings (a re-run): announce and apply skipped");
  } else if (g.game) {
    put("announce", "FAIL", `game 20 is in force with OTHER settings: ${sameGame(g.game)}. Reset the test chain (testchain.ps1 reset) and start over`);
    return finish(out);
  } else {
    // 2. Only the owner can announce.
    const pendingBefore = JSON.stringify((await getGame()).pending ?? null);
    const r = await provenRefusal(() => call(rich, "announce_game", { game: GAME20 }, "rich announces game 20"),
      async () => { const x = await getGame(); return !x.game && JSON.stringify(x.pending ?? null) === pendingBefore; });
    put("announce-not-owner", r.ok ? "PASS" : "FAIL", r.why);
    // 3. The owner announces; the pending settings read back exactly.
    if (!g.pending) await call(owner, "announce_game", { game: GAME20 }, "owner announces game 20");
    g = await getGame();
    const pd = g.pending, eta = Number(pd?.eta ?? 0);
    const d = sameGame(pd?.game);
    put("announce", pd && !d ? "PASS" : "FAIL", pd && !d ? `pending with the exact settings; can be applied from ${new Date(eta).toISOString()}` : `pending reads ${d || "nothing"}`);
    if (!pd || d) return finish(out);
    // 4. Not before the wait.
    if (Date.now() < eta - 15_000) {
      const r2 = await provenRefusal(() => call(owner, "apply_game", { game: 20 }, "apply game 20 before the wait"),
        async () => { const x = await getGame(); return !x.game && !!x.pending && !sameGame(x.pending.game); });
      put("apply-early", r2.ok ? "PASS" : "FAIL", r2.why);
      if (!r2.ok) return finish(out);
    } else put("apply-early", "CHECK", "the wait had already passed on this re-run: not tested");
    // 5. After the wait (2 minutes on the test build), anyone may apply; the game reads back exactly.
    const ms = eta + 15_000 - Date.now();
    if (ms > 0) { say(`..  waiting ${Math.ceil(ms / 1000)} s for the 2-minute wait to end`); await new Promise((res) => setTimeout(res, ms)); }
    await call(spare, "apply_game", { game: 20 }, "apply game 20 (a player's key: anyone may apply)");
    g = await getGame();
    const d2 = sameGame(g.game);
    put("apply", g.game && !d2 && !g.pending ? "PASS" : "FAIL", g.game && !d2 ? "game 20 in force with the exact settings; nothing pending" : `game reads ${d2 || "nothing"}`);
    if (!g.game || d2) return finish(out);
  }

  // 6. Picks: an open card takes 1 (More); no change; 3 is refused; a locked and a not-yet-open card are refused.
  const R = rounds(Date.now());
  if (!R.ok) put("rounds", "FAIL", "couldn't place the test rounds (clock?)");
  const pickArgs = (p: Signer, round: number, number: string) => ({ player: p.getAddress(), game: 20, round: String(round), producers: [], number });
  const have = (await view.get_pick({ game: 20, round: String(R.open), player: rich.getAddress() })).result?.pick;
  const r = have ? "" : await refused(() => call(rich, "pick", pickArgs(rich, R.open, "1"), `rich picks More on card round ${R.open}`));
  const pk = (await view.get_pick({ game: 20, round: String(R.open), player: rich.getAddress() })).result?.pick;
  put("pick", pk && String(pk.number) === "1" ? "PASS" : "FAIL", pk ? `round ${R.open} reads number ${pk.number} (1 = More)` : `no pick recorded${r ? ` (refused: ${r})` : ""}`);
  const pickOf = async (p: Signer, round: number) => JSON.stringify((await view.get_pick({ game: 20, round: String(round), player: p.getAddress() })).result?.pick ?? null);
  const held = async (p: Signer, round: number, before: string) => (await pickOf(p, round)) === before;
  const tryPick = async (name: string, p: Signer, round: number, n: string, what: string) => {
    const before = await pickOf(p, round);
    const r = await provenRefusal(() => call(p, "pick", pickArgs(p, round, n), what), () => held(p, round, before));
    put(name, r.ok ? "PASS" : "FAIL", r.why);
  };
  await tryPick("no-change", rich, R.open, "2", "rich tries to change to Fewer");
  await tryPick("range", spare, R.open, "3", "spare picks 3");
  await tryPick("locked", spare, R.locked, "2", "spare picks a locked card");
  await tryPick("not-open", spare, R.far, "2", "spare picks a card more than 3 h ahead");
  // Control: spare CAN send a good pick, so its refusals above were the contract's, not a wallet or node problem.
  const ctl = R.open + 1, had = (await view.get_pick({ game: 20, round: String(ctl), player: spare.getAddress() })).result?.pick;
  const ce = had ? "" : await refused(() => call(spare, "pick", pickArgs(spare, ctl, "2"), `spare picks Fewer on card round ${ctl}`));
  const cp = (await view.get_pick({ game: 20, round: String(ctl), player: spare.getAddress() })).result?.pick;
  put("spare-ok", cp && String(cp.number) === "2" ? (had ? "CHECK" : "PASS") : "FAIL",
    cp ? `round ${ctl} reads number ${cp.number} (2 = Fewer)${had ? ": already there from a re-run" : ""}` : `spare's good pick didn't land${ce ? ` (${ce})` : ""}`);
  return finish(out);
}

function finish(out: string[]) {
  const fails = out.filter((s) => /: FAIL/.test(s)).length;
  say(fails ? `REHEARSAL game 20: FAIL (${fails} of ${out.length} lines failed). Do not announce game 20 on mainnet.` : `REHEARSAL game 20: PASS (${out.length} lines). Paste this block to the Platform chat.`);
  if (fails) process.exitCode = 1;
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  const opt = (k: string, d: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
  rehearse(opt("root", "C:\\kg-testchain"), opt("rpc", DEFAULT_RPC)).catch((e) => { console.error(`✖ ${e?.message ?? e}`); process.exitCode = 1; });
}
