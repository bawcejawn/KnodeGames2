// Shared Game Kit: the public interface a game implements (GAME_KIT.md §2, design §B).
// A game's games/<slug>/recorder.ts exports `game: GameModule`. The kit does everything else: two-node reads, stakes,
// the clock, files, pending → final, holds, boards, the vault file and alerts.

export type Wallet = string;

/** A vault week (UTC ms): Monday 00:00 → next Monday 00:00. */
export type WeekSpan = { week: number; start: number; end: number };

/** One round of a game. `day` is the UTC day it counts for (00:00 of that day); the kit marks Sunday rounds as fun
 *  rounds (D-129). Use dayOf(locksAt) from the kit unless the game's rules say otherwise. `resolvesAt`: the earliest
 *  time its result can be decided (the kit doesn't read it before). */
export type Round = {
  id: string; day: number; locksAt: number; resolvesAt: number;
  /** picks-contract games: the Picks contract round whose picks belong to this round (Fantasy: the day number). */
  pickRound?: number;
};

/** Not available YET (ruler data, a block at a time not yet irreversible): the round stays PENDING / the inputs file
 *  waits; the next run tries again. Never a guess. */
export class NotYet extends Error {}

/** resultOf's answers when there is no result: not decided yet (never a guess), or void (nothing scores). */
export const PENDING = Symbol.for("kit.pending");
export const VOID = Symbol.for("kit.void");
export type Pending = typeof PENDING;
export type Void = typeof VOID;

/** One wallet's pick in one round. `at`: the pick's time (chain ms), used for D-152's tie-break. */
export type Pick<P = unknown> = { wallet: Wallet; round: string; pick: P; at: number };

/** Points per wallet for one round: every wallet that picked must appear (0 points included). */
export type Score = Map<Wallet, { points: number; at: number }>;

/** The only way a module reads the chain: one node at a time; the kit compares the two. */
export interface NodeReader {
  readonly label: string;
  read(method: string, args?: unknown): Promise<any>;
}

/** A wallet's stake for the week, as the vault counts it (RECORDER §2.4). Decimal strings (satoshi-like units). */
export type StakeView = { stake: string; peak: string; voided: boolean };

/** This game's own published FINAL week files, and other kit games' (manifest `published`), by week; read-only,
 *  loaded by the kit before the module runs (Fantasy Phase 1 item 6). */
export type Published = { own: Record<number, any>; games: Record<string, Record<number, any>> };
/** ctx.vhp (manifest vhpData): the VHP ruler's published data (kit/recorder/sources/vhp-ruler.ts). card(settings)
 *  returns a scored ruler card, or throws NotYet while the data doesn't cover it (the kit then keeps the round PENDING,
 *  or the inputs file waits). Never null for a vhpData game: when the data can't be loaded this run, card() throws NotYet. */
/** loaded: false only for the kit's stand-in when the ruler's data didn't load this run (#G-78 G78-5). */
export type VhpCtx = {
  to: number; loaded: boolean; ruleVersion: number; card(settings: any): any;
  /** Card mode (TO-NEWGAMES-CARD-MODE-KIT): the run's block-signer index, from the same checked ruler data (one load per
   *  run, shared by every card). signer(h): the producer of block h. signedCount(a, H0, H1): blocks a signed in H0..H1.
   *  Both throw NotYet past the data's last block (the round stays PENDING, never a guess). */
  signer(h: number): string;
  signedCount(producer: string, H0: number, H1: number): number;
  /** The Ruler's producers file of block-hour n (vhp-data p/h/<n>.json), parsed; NotYet until past due, then null if
   *  still missing (void "no data", never a guess). See sources/vhp-ruler.ts. */
  producersAt(n: number): any | null;
};
/** G7: the first IRREVERSIBLE block whose time is at or after a UTC time (ms), on the node this call reads; the kit
 *  pins both nodes to the same last irreversible block and compares the answers like any read. Throws NotYet while
 *  that block isn't irreversible yet (the round stays PENDING / the inputs file waits). */
export type BlockAt = (ms: number) => Promise<number>;
/** Rolling rounds (game.json "rolling"): every published schedule file's body by round id (r#####), in round order;
 *  read-only. Only a rolling game gets it. */
export type Schedules = ReadonlyMap<string, any>;
export type RoundCtx<I = unknown> = { now: number; inputs?: I; published?: Published; vhp?: VhpCtx; blockAt?: BlockAt; schedules?: Schedules };
/** resultOf's fourth argument. */
/** K8 (the owner's 48 h rule, 13 Nov): decide a round with no ruler card. Resolves only when the first irreversible
 *  block at or after the round's resolvesAt + 48 h exists on both nodes, and only when the ruler's data loaded this run
 *  (#G-69 G69-2); otherwise it throws NotYet (the round stays pending). After it resolves, the game returns its own
 *  simplest fixed result. The round is recorded with `why` in the week file's `fallbacks`, needs no ruler card, is
 *  alerted, and is never re-decided once published. */
export type Fallback = (why: string) => Promise<void>;
export const FALLBACK_GRACE_MS = 48 * 3_600_000;
/** K1 (Survivor): a season game's (game.json seasonWeeks) scoring context. seasonStaked: the wallets with a counted
 *  stake in this game (peak stake at least the week's minimum, not voided: the vault's rule) in ANY week of the season
 *  so far, this week included. Earlier weeks come only from their final week files, so nothing is guessed.
 *  AB-070 (D-1015): "counted" here ignores voided (a mid-season withdrawal keeps the board; it still isn't paid). */
/** B3 (K1b, D-212): firstStaked: the wallets with a counted stake in the season's FIRST week (equal to seasonStaked in
 *  the first week); in later weeks only they can be paid. */
export type SeasonCtx = { seasonStaked: Set<string>; firstStaked: Set<string>; seasonStart: number; seasonWeek: number };
/** B3 (K9, J12-2; season games only): each of the season's published rounds by id, decided with its ruler "card" or by
 *  the game's "fallback" (K8): the season's earlier week files and this week's published copy. */
export type Decided = Map<string, "card" | "fallback">;
/** schedule (rolling games only): this round's published schedule file body (who plays, the line). A rolling round is
 *  only ever decided with its schedule file; one without it by its cancel time is cancelled by the kit (void). */
/** picks (game.json "resultNeedsPicks", card mode): this round's picks, sorted by wallet, as the kit already read them
 *  on both nodes. Only a game that declares it gets them; its result may then depend on who picked (per-player cards). */
export type ResultCtx = { vhp?: VhpCtx; blockAt?: BlockAt; fallback?: Fallback; schedule?: any; decided?: Decided; picks?: Pick[];
  /** Card mode (resultNeedsPicks): copies of any round's picks this run already read (sorted by wallet; [] if none). */
  picksOf?: (roundId: string) => Pick[];
  /** Card mode: the id (0x-hex) of an IRREVERSIBLE block, read on both nodes and compared (a Disagree: pending + alert);
   *  NotYet above the two nodes' lower last irreversible block. */
  blockIdAt?: (height: number) => Promise<string> };
export type ReadCtx<I = unknown> = RoundCtx<I> & { read: NodeReader; decided?: Decided };

export type PicksSource = { source: "picks-contract" | "race-picks" | "vault-answers" | "none"; gameId?: number };
/** A wallet's carried game state (Fantasy: its team). JSON only; at most 4 KB each (MAX_STATE_BYTES). */
export type States<S = unknown> = Map<Wallet, S>;
/** What weekExtras sees: the week's counted points per wallet, every source's picks by round, and the inputs. */
export type ExtrasCtx<I = unknown> = { points: Map<Wallet, number>; picks: Map<number, Map<number, Pick[]>>; staked: Set<Wallet>; inputs?: I };
export type BoardColumn = { key: string; label: string };

export interface GameModule<P = unknown, R = unknown, I = unknown> {
  /** Must equal game.json `slug`. */
  slug: string;
  /** Every round counting for the week. Pure: from the week, ctx.now and ctx.inputs only. */
  roundsFor(week: WeekSpan, ctx: RoundCtx<I>): Round[];
  /** Inputs published before picks open (cards, seeding, prices), or a game's own chain snapshot. Read through
   *  ctx.read only; the kit reads it on both nodes and requires them to agree. With inputsFile (FC-9) it is called
   *  when the file is made and again at the week's end (the recount): it must give the same answer both times, so
   *  read fixed heights or times, never "the latest", and don't use ctx.now. */
  inputsFor?(week: WeekSpan, ctx: ReadCtx<I>): Promise<I>;
  /** Where picks come from (declared, not coded). A list: the first source is scored; the others (other Picks games,
   *  e.g. Fantasy's Weekly Rival, game 5) reach only weekExtras. */
  picks: PicksSource | PicksSource[];
  /** The Picks contract rounds an extra source is read at for the week (pure). Default: none. */
  extraPickRounds?(week: WeekSpan, source: PicksSource): number[];
  /** A round's result from chain data (called once per node). PENDING until decided; VOID if nothing scores. */
  resultOf(round: Round, read: NodeReader, inputs?: I, ctx?: ResultCtx): Promise<R | Pending | Void>;
  /** Default: canonical-JSON equality. */
  same?(a: R, b: R): boolean;
  /** Points for every wallet that picked in the round (and, with carried state, every wallet with a state). Pure and
   *  deterministic (use the game's math.js). `state`: each wallet's state for this round, after nextState. */
  scoreRound(round: Round, picks: Pick<P>[], result: R, inputs?: I, state?: States<any>, season?: SeasonCtx): Score;
  /** Optional, parts games (game.json "parts"): display columns for each wallet's row in a round's part, from its pick
   *  this round (or null) and its carried state after the round (or null). Not part of the week file: shown, not
   *  scored. Types are kit/parts': "a" (an address, or null), "i", "s", "n", "b", "j". Names may not be player,
   *  round, pts or at. */
  partCols?: { cols: [string, "a" | "i" | "s" | "n" | "b" | "j"][]; row(pick: P | null, state: any): unknown[] };
  /** Carried state (FC-5). carryIn: each wallet's state at the week's start, from the last week's `next` (pure; e.g. drop
   *  a team that doesn't fit this week's price list). nextState: the states after one round's picks (pure; called for
   *  every round in lock order, picks known, results not needed). A week is recorded only once the week before it is
   *  final: the kit never carries from an unfinished week. */
  carryIn?(last: States<any>, week: WeekSpan, inputs?: I): States<any>;
  nextState?(state: States<any>, picks: Pick<P>[], round: Round, inputs?: I): States<any>;
  /** Records-only JSON for the week file (Weekly Rival). Pure; never paid from; at most 256 KB. */
  weekExtras?(week: WeekSpan, ctx: ExtrasCtx<I>): unknown;
  /** Extra board columns the page shows. */
  columns?: BoardColumn[];
  /** Rolling rounds (game.json "rolling"): the body of round n's write-once schedule file (who plays, the line, the
   *  queue position), made once, between scheduleFromMin and scheduleToMin minutes before its start, on both nodes
   *  (they must agree). Read through ctx.read, ctx.vhp and ctx.blockAt only, at fixed heights or times, never "the
   *  latest". ctx.schedules holds every earlier published schedule (the queue so far; a cancelled round has none, so the
   *  queue is unchanged by it, D-344). Return a JSON object; throw NotYet to wait (a round that misses its window is
   *  cancelled). Required for a rolling game. */
  scheduleFor?(n: number, start: number, ctx: ReadCtx<I>): Promise<Record<string, unknown>>;
}

/** Who gets paid (RECORDER §4.3): today's rule, or D-152. A migration never changes it (D-158 #2). */
export type PayoutRule = "legacy-tied-whole" | "d152";
/** Vault values: dense 255 → 1 by place, or the real points (game 1: the contract checks points ≤ answers). */
export type VaultValues = "dense255" | "points";

export type VaultFile = {
  game: number; week: number; final: true;
  rows: { player: Wallet; points: number }[];
  first: Wallet[]; second: Wallet[];
};

/** A source's answer for one week, on one node: picks per round, stakes per wallet, and the source's own inputs. */
export type SourceRead<P = unknown, I = unknown> = {
  /** false: the week isn't paid from a results file (not live on chain): nothing is recorded. */
  active?: boolean;
  picks: Map<string, Pick<P>[]>;
  /** Extra sources' picks: gameId → Picks round → picks. */
  extra?: Map<number, Map<number, Pick<P>[]>>;
  stakes: Map<Wallet, StakeView>;
  /** B3: an open copy's stakes weren't read (all zero; the file says stakesUnread). */
  unread?: boolean;
  min: string;
  inputs?: I;
};
