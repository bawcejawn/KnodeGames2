/**
 * Block X Within 5 / Within 10: the replay of one real week (D-1099, Vault's go/no-go list). READ-ONLY: it reads the
 * chain from two nodes and one published week file, and writes one report file next to where it is run. It never signs,
 * sends or needs a key.
 *
 *   npm run blockx:within-replay -- --week 6
 *
 * For every scored target of the week (not void) it reads, on BOTH nodes:
 *   - the signers of the 9 blocks after it (X+1 … X+9), the data the recorder keeps once BLOCKX_WITHIN_FROM is set;
 *   - the Within 5 / Within 10 picks for that round (Picks games 18 and 19).
 * It says CLEAN when both nodes agree on every target and the shadow rule leaves the week's results unchanged (in a
 * shadow week Within picks never reach the board, the vault file or the 3-day prize rule: Vault V318-3, proven byte for
 * byte by tests/audit/blockx-recorder.test.mjs). Otherwise NOT CLEAN, with each difference listed.
 *
 * Options: --week N (default 6) · --file <W00N.json> (default: the published games-data file) · --rpc, --check (the two
 * nodes; default the recorder's). Report: blockx-within-replay-W00N.json in the current folder.
 */
import * as fs from "node:fs";
import { pathToFileURL } from "node:url";
import { nodeProvider, DEFAULT_RPC, DEFAULT_CHECK } from "../bot/node.ts";
import { headOf, blockReader, readPicks, defaultPicksContract, pool, WITHIN_SPAN, WITHIN_GAMES } from "../bot/games/blockx.ts";

export type Reader = (h: number) => Promise<{ signer: string; time: number }>;
export type PickReader = (round: number, game: number) => Promise<{ player: string; producer: string; time: number }[]>;
export type Report = {
  week: number; targets: number; voidSkipped: number; signersAgree: number; picksAgree: number;
  withinPicks: { game: number; round: number; n: number }[]; problems: string[]; verdict: "CLEAN" | "NOT CLEAN";
};

const key = (x: { player: string; producer: string; time: number }[]) => JSON.stringify([...x].map((p) => [p.player, p.producer, p.time]).sort());

/** The replay of one week file against two nodes (each a block reader and a picks reader). Pure reads. */
export async function replayWeek(wf: any, a: { block: Reader; picks: PickReader | null }, b: { block: Reader; picks: PickReader | null }, limit = 8): Promise<Report> {
  if (!wf || wf.v !== 1 || !Number.isSafeInteger(wf.week) || !Array.isArray(wf.targets)) throw new Error("not a Block X week file");
  const live = wf.targets.filter((t: any) => t && t.void == null && Number.isSafeInteger(t.height) && Number.isSafeInteger(t.round));
  const problems: string[] = [], withinPicks: Report["withinPicks"] = [];
  let signersAgree = 0, picksAgree = 0;
  await pool(live, limit, async (t: any) => {
    try {
      const x0a = await a.block(t.height), x0b = await b.block(t.height);
      if (x0a.signer !== t.signer || x0b.signer !== t.signer) { problems.push(`block ${t.height}: its signer reads differently from the published week file`); return; }
      let same = true;
      for (let k = 1; k <= WITHIN_SPAN; k++) {
        const s1 = await a.block(t.height + k), s2 = await b.block(t.height + k);
        if (s1.signer !== s2.signer || s1.time !== s2.time) { same = false; problems.push(`block ${t.height + k} (after target ${t.height}): the two nodes disagree`); break; }
      }
      if (same) signersAgree++;
      if (a.picks && b.picks) {
        let ok = true;
        for (const g of [WITHIN_GAMES[5], WITHIN_GAMES[10]]) {
          const p1 = await a.picks(t.round, g), p2 = await b.picks(t.round, g);
          if (key(p1) !== key(p2)) { ok = false; problems.push(`round ${t.round}: the two nodes disagree about the game ${g} picks`); }
          else if (p1.length) withinPicks.push({ game: g, round: t.round, n: p1.length });
        }
        if (ok) picksAgree++;
      }
    } catch (e) { problems.push(`block ${t.height}: couldn't read (${String((e as Error)?.message ?? e).slice(0, 120)})`); }
  });
  if (!a.picks || !b.picks) problems.push("the Picks contract address is unknown: the Within picks were not read");
  problems.sort();
  return { week: wf.week, targets: live.length, voidSkipped: wf.targets.length - live.length, signersAgree, picksAgree, withinPicks, problems, verdict: problems.length ? "NOT CLEAN" : "CLEAN" };
}

/** Plain lines for the owner to paste to Vault and Block X. */
export function reportLines(r: Report): string[] {
  const pad = (w: number) => String(w).padStart(3, "0");
  return [
    `Block X Within 5 / Within 10 replay, week ${r.week} (W${pad(r.week)}.json)`,
    `Targets checked: ${r.targets} (void, skipped: ${r.voidSkipped})`,
    `Signers of the 9 blocks after each target, both nodes agree: ${r.signersAgree} of ${r.targets}`,
    `Within 5 / Within 10 picks (games 18, 19), both nodes agree: ${r.picksAgree} of ${r.targets}; picks found: ${r.withinPicks.reduce((s, x) => s + x.n, 0)}`,
    `Shadow-week results: not re-checked here (the recorder tests prove a shadow week's board and vault file equal the exact-only week).`,
    ...r.problems.map((p) => `PROBLEM: ${p}`),
    `VERDICT: ${r.verdict}`,
  ];
}

const arg = (name: string, def: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def; };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  (async () => {
    const week = Number(arg("week", "6"));
    if (!Number.isSafeInteger(week) || week < 1) throw new Error("--week must be a week number");
    const name = `W${String(week).padStart(3, "0")}.json`, file = arg("file", "");
    const wf = file ? JSON.parse(fs.readFileSync(file, "utf8"))
      : await (await fetch(`https://raw.githubusercontent.com/bawcejawn/KnodeGames2/games-data/blockx/${name}`)).json();
    const p = nodeProvider(arg("rpc", DEFAULT_RPC)), c = nodeProvider(arg("check", DEFAULT_CHECK));
    const [hp, hc] = [await headOf(p), await headOf(c)];
    const contract = defaultPicksContract();
    const side = (node: any, headId: string) => ({ block: blockReader(node, headId), picks: contract ? (r: number, g: number) => readPicks(node, contract, g, r) : null });
    const r = await replayWeek(wf, side(p, hp.id), side(c, hc.id));
    const out = `blockx-within-replay-${name}`;
    fs.writeFileSync(out, JSON.stringify(r, null, 2) + "\n");
    for (const l of reportLines(r)) console.log(l);
    console.log(`Report written: ${out} (no keys, nothing sent)`);
    process.exit(r.verdict === "CLEAN" ? 0 : 1);
  })().catch((e) => { console.log(`Replay stopped: ${String(e?.message ?? e).replace(/::/g, ": ")}`); process.exit(2); });
}
