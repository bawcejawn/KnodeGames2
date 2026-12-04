// More or Fewer Cards (TEST FIXTURE): the conformance sample for `npm run game:check -- overunder-cards`. Vault week 6
// (Mon 30 Nov - Sun 6 Dec 2026) on a made-up ruler chain: the kit's generator (one block every 3 s from block 100,000) with
// 16 producers of equal VHP, and a pinned producers file p/h/<n>.json for every block-hour of the week (16 producers,
// share 1/16, form 100%). Wallet S answers cards 1 (More) and 2 (Fewer) of the hour that plays Wed 2 Dec 10:00 UTC; wallet
// F answers only card 2, so its card is void (card 1 wasn't answered first, Security S-4). Every other round has no answer.
import { fakeNode, world, type World } from "../../../kit/testing/fake-nodes.ts";
import { at, DAY, HOUR } from "../../../kit/testing/fake-clock.ts";
import { createHash } from "node:crypto";
import { FROM } from "../../../kit/testing/ruler-fixture.ts";
import { rulerLib } from "../../../kit/recorder/sources/vhp-ruler.ts";
import type { Sample } from "../../../kit/testing/conformance.ts";

const LETTERS = "ABCDEFGHJKLMNPQR";
export const PRODUCERS = [...LETTERS].map((c) => "1" + c.repeat(33));
const UNIT = 10n ** 15n, BURN = 408000000n, PRE = 15 * 28800, VHP = 100, HOUR_BLOCKS = 1200;
function ledger(extraBlocks: number): any {
  const N = PRE + extraBlocks, n = PRODUCERS.length;
  let s = 7n;
  const next = () => { s = (s * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n); return Number(s >> 11n) / 2 ** 53; };
  const who: string[] = new Array(N), ids: string[] = new Array(N);
  const bal = new Map(PRODUCERS.map((a) => [a, BigInt(VHP) * UNIT])), deltas: any[] = [];
  for (let i = 0; i < N; i++) {
    who[i] = PRODUCERS[Math.min(n - 1, Math.floor(next() * n))];
    ids[i] = "0x1220" + createHash("sha256").update(`kit ruler block ${FROM + i}`).digest("hex");
    deltas.push({ h: FROM + i, a: who[i], d: -BURN, inc: 0n });
    bal.set(who[i], bal.get(who[i])! - BURN);
  }
  const to = FROM + N - 1;
  const L = rulerLib().ledger({ from: FROM, to, signers: who, ids, deltas, anchors: Object.fromEntries([...bal].map(([a, v]) => [a, { h: to, v }])), bad: [], rebuilt: [], pending: [] });
  // The Ruler's pinned producers files (#371), one per block-hour, in the shape cards.js reads (a, share, form).
  L.producersHours = new Map<number, string>();
  for (let h = Math.floor(FROM / HOUR_BLOCKS); (h + 1) * HOUR_BLOCKS - 1 <= to; h++) {
    L.producersHours.set(h, JSON.stringify({ v: 1, asOfBlock: (h + 1) * HOUR_BLOCKS - 1, producers: PRODUCERS.map((a) => ({ a, share: "62500", form: "1000000" })) }));
  }
  return L;
}

export const S = "1SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS", F = "1FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF";
// The chain starts 17 days before the week and runs 10 days past its 15-day history: past the week's end plus a day, so
// a 28,800-block window that starts on Sunday still ends inside the data.
const WEEK = 6, BLOCK = 3000, T_FROM = at(WEEK) - 17 * DAY;      // block FROM's time
const blockOf = (t: number) => FROM + Math.floor((t - T_FROM) / BLOCK);
const EXTRA = 10 * 28800;
const LAST = FROM + PRE + EXTRA - 1;
const SAT_END = at(WEEK) + 7 * DAY;
const ROUND_MS = 360000, PLAY = at(WEEK) + 2 * DAY + 10 * HOUR;   // Wed 2 Dec, 10:00 UTC: card 1 of hour PLAY - 2 h
const R1 = PLAY / ROUND_MS + 1;                                    // the Picks round of card 1 (T = round x 6 min = 10:06)
const lockOf = (r: number) => r * ROUND_MS - 300000;

export function sampleWorld(t: number, decided: boolean): World {
  const wd = world(t);
  const pick = (who: string, r: number, x: string, height: number) => ({ player: who, pick: { number: x, height: String(height), time: String(lockOf(r) - 60000) } });
  wd.picks = { [`20:${R1}`]: [pick(S, R1, "1", blockOf(lockOf(R1)) - 30)], [`20:${R1 + 1}`]: [pick(F, R1 + 1, "1", blockOf(lockOf(R1)) - 25), pick(S, R1 + 1, "2", blockOf(lockOf(R1)) - 20)] };
  wd.gamePlayers = { [S]: { week_stake: "0", peak_stake: "0" }, [F]: { week_stake: "0", peak_stake: "0" } };
  const top = decided ? t : Math.min(t, SAT_END - 60000);
  wd.lib = Math.min(LAST, blockOf(top));
  wd.blockT0 = T_FROM - FROM * BLOCK;
  return wd;
}

export function sample(): Sample {
  let decided = false;
  const now = { t: 0 };
  const w = () => sampleWorld(now.t, decided);
  // hour 0: the cards' hour has started (answers are in), their rounds haven't; then the week is over and a day more
  const chain = (i: number) => (i === 0 ? PLAY - 30 * 60000 : at(WEEK + 1, 1, 1) + (i - 1) * HOUR);
  return {
    week: WEEK,
    nodes: (t) => { now.t = t; return [fakeNode("a", w), fakeNode("b", w)]; },
    vhpLedger: ledger(EXTRA),
    checkAt: chain(1),
    undecided: [],                                       // the direct checks run after the week, when both cards are decided
    hours: { chain, job: (i) => chain(i) + 5 * 60000, count: 6, decideAfter: 2, decide: () => { decided = true; } },
  };
}
