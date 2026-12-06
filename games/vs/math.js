// Knode Games VS (game 17): every rule, as pure functions. The recorder (on the Shared Game Kit) and the page use this one
// file, so a score shown in the browser and a score recorded always agree. No network, no clock, no randomness, no files.
//
// RULES (owner decisions D-267, D-271, D-275 to D-277, D-295, D-297, D-309, D-317, D-327, D-334, D-345)
// - One 24-hour round a day (UTC). The Knode Games pool node plays EVERY producer on the roster that day. In each matchup
//   the one with the higher `fpct` for the day wins; exactly equal is a tie and scores nothing for players (D-295, D-276).
// - A pick is ONE number (Picks kind 3). No pick changes (D-345). Its meaning depends on the day's roster version:
//   v1 (weeks up to 7): bit i set = "producer i beats the pool node"; every unticked producer counts as "the pool node beats
//       it". Number 0 = "Knode Games vs All".
//   v2 (D-1122, D-1125; from the first roster made after this change, week 8 at the earliest): TWO bits per matchup, row i =
//       bits 2i (producer wins) and 2i+1 (pool node wins): 00 = no pick (no point, no loss), 01 = producer, 10 = pool node,
//       11 = an invalid number (the whole pick scores nothing). Up to 32 matchups. Skipping is never a call for Knode Games.
//   A week's version is fixed in its write-once roster, so a pick already on chain is never read a second way.
// - The roster (the pool node's matchups: up to 64 producers in v1, 32 in v2, sorted by address, the pool node never in it) is published
//   once, write-once, before picks open. Over 64 is a loud stop, never a silent cut (D-296).
// - 1 point per matchup called right (D-277). A matchup with no measure for one side is skipped for everyone.
// - No producer voids (D-317); the pool node's fpct comes from the Ruler's own scoring, never from here.
// - Node standings are W-L-T of the POOL NODE: monthly (reset each month) and all-time, only from final day files.

/** FNV-1a (64 bit) of a string, as 16 hex digits: a checksum that the roster is the one that was published (not a secret). */
export function fnv64(s) {
  let h = 0xcbf29ce484222325n;
  for (const b of new TextEncoder().encode(s)) { h ^= BigInt(b); h = (h * 0x100000001b3n) & 0xffffffffffffffffn; }
  return h.toString(16).padStart(16, "0");
}

export const GAME = 17;
export const DAY = 86400000;
export const LEAD = 300000;
export const AHEAD = 2 * DAY;
export const MAX_CHANGES = 0;
export const MAX_ROWS = 64;
/** Repo Lens 1 red-team (M-429): fewer producers than this is a broken list, not a thin day (today's list has about 16;
 *  week 5's write-once file was published EMPTY, VS-9). makeRoster throws, so the kit holds the file, alerts and retries
 *  every run instead of locking an empty week. checkRoster does not use it: week 5's published file must still read. */
export const MIN_ROWS = 2;
/** The week's list must have at least this many producers before its write-once inputs file is made (Repo Lens 1
 *  away-window item 3, M-748): a short list is as broken as an empty one and would be locked for the whole week, so under
 *  8 the recorder says "not yet": the file waits, the kit warns, then emails an owner error 6 h before the week, and
 *  every run retries. makeRoster keeps MIN_ROWS (2) as its own backstop. A normal day has about 16. */
export const MIN_LIST = 8;
export const MAX_NUMBER = 18446744073709551615n;
/** The newest roster version (D-1125: 2 = two bits a matchup, "no pick" possible). checkRoster reads both. */
export const ROSTER_VERSION = 2;
/** Review R-95-1: the version is fixed by the WEEK, never by when a roster happens to be (re)built: the kit recounts a
 *  published week's inputs every run (FC-9), so week 6 or 7 rebuilt as v2 would differ from its published v1 file and be
 *  held. Weeks before V2_FROM_WEEK stay v1 forever. If the change merges after week 8's inputs file is made (Fri 11 Dec
 *  00:00 UTC), this moves to 9 in the same PR. */
export const V2_FROM_WEEK = 8;
export const rosterVersionOf = (week) => (week >= V2_FROM_WEEK ? 2 : 1);
export const VERSIONS = Object.freeze([1, 2]);
/** Most matchups a day: 64 in v1 (1 bit each), 32 in v2 (2 bits each). */
export const maxRowsOf = (v) => (v === 1 ? 64 : 32);

export const isAddr = (a) => typeof a === "string" && /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(a);

/** The roster of one day: sorted distinct producers, never the pool node. */
export function makeRoster({ week, day, pool, producers, madeAt, v = rosterVersionOf(week) }) {
  if (!VERSIONS.includes(v)) throw new Error(`roster: unknown version ${v}`);
  if (!isAddr(pool)) throw new Error("roster: bad pool node address");
  const rows = [...new Set(producers)].filter((a) => a !== pool).sort();
  for (const a of rows) if (!isAddr(a)) throw new Error(`roster: bad producer address ${a}`);
  if (rows.length > maxRowsOf(v)) throw new Error(`roster: ${rows.length} producers qualify, the limit is ${maxRowsOf(v)}: stopping, nothing is cut (D-296)`);
  if (rows.length < MIN_ROWS) throw new Error(`roster: only ${rows.length} producer(s) qualify, at least ${MIN_ROWS} are needed: not publishing a broken list (it is retried next run)`);
  if (!Number.isSafeInteger(day) || day % DAY !== 0) throw new Error("roster: a day is a whole UTC day");
  const r = { v, game: GAME, week, day, pool, rows, madeAt };
  return { ...r, sum: fnv64([r.v, r.game, r.week, r.day, r.pool, r.rows.join(","), r.madeAt].join("|")) };
}
export function checkRoster(r) {
  if (r === null || typeof r !== "object" || !VERSIONS.includes(r.v) || r.game !== GAME || !Array.isArray(r.rows)) return { ok: false, why: "shape" };
  if (r.rows.length > maxRowsOf(r.v)) return { ok: false, why: `over ${maxRowsOf(r.v)} rows` };
  if (r.rows.some((a, i) => !isAddr(a) || a === r.pool || (i > 0 && r.rows[i - 1] >= a))) return { ok: false, why: "rows must be sorted distinct producers, not the pool node" };
  if (r.sum !== fnv64([r.v, r.game, r.week, r.day, r.pool, r.rows.join(","), r.madeAt].join("|"))) return { ok: false, why: "checksum" };
  return { ok: true, why: "" };
}
/** Picks open 2 days ahead and lock 5 minutes before the day starts. */
export const opensAt = (day) => day - AHEAD;
export const locksAt = (day) => day - LEAD;
/** The roster is public before picks open, with `marginMs` to spare. */
export const publicBeforeOpen = (r, marginMs = 0) => r.madeAt + marginMs <= opensAt(r.day);

// ── a pick ──
/** v1 only: beat = the producers the player ticked (they will beat the pool node). Returns the number as a BigInt. */
export function encodePick(roster, beat) {
  if (roster.v !== 1) throw new Error("pick: encodePick is the version-1 format; use encodeCalls");
  let n = 0n;
  const set = new Set(beat);
  for (const a of set) { const i = roster.rows.indexOf(a); if (i < 0) throw new Error(`pick: ${a} is not on the roster`); n |= 1n << BigInt(i); }
  return n;
}
/** v1 only: the ticked producers, or null for an invalid number (a bit beyond the roster, or above 2^64-1). 0 = Knode Games vs All. */
export function decodePick(roster, number) {
  let n; try { n = BigInt(number); } catch { return null; }
  if (n < 0n || n > MAX_NUMBER) return null;
  if (n >> BigInt(roster.rows.length) !== 0n) return null;
  const out = new Set();
  for (let i = 0; i < roster.rows.length; i++) if ((n >> BigInt(i)) & 1n) out.add(roster.rows[i]);
  return out;
}
/** v1: Knode Games vs All. */
export const KNODE_VS_ALL = 0n;

/** Any version: calls = Map(producer -> "producer" | "node"); a producer not in it has no pick (v2 only: in v1 every
 *  producer that isn't "producer" is a call for the pool node, as before). Returns the number as a BigInt. */
export function encodeCalls(roster, calls) {
  const m = calls instanceof Map ? calls : new Map(Object.entries(calls ?? {}));
  for (const [a, c] of m) {
    if (roster.rows.indexOf(a) < 0) throw new Error(`pick: ${a} is not on the roster`);
    if (c !== "producer" && c !== "node") throw new Error(`pick: ${a}: a call is "producer" or "node"`);
  }
  if (roster.v === 1) return encodePick(roster, [...m].filter(([, c]) => c === "producer").map(([a]) => a));
  let n = 0n;
  roster.rows.forEach((a, i) => { const c = m.get(a); if (c) n |= (c === "producer" ? 1n : 2n) << BigInt(2 * i); });
  return n;
}
/** Any version: Map(producer -> "producer" | "node") of the player's calls, or null for an invalid number. v1 calls every
 *  row (unticked = "node"); v2 leaves rows with no pick out. */
export function decodeCalls(roster, number) {
  if (roster.v === 1) {
    const set = decodePick(roster, number);
    return set === null ? null : new Map(roster.rows.map((a) => [a, set.has(a) ? "producer" : "node"]));
  }
  let n; try { n = BigInt(number); } catch { return null; }
  if (n < 0n || n > MAX_NUMBER) return null;
  if (n >> BigInt(2 * roster.rows.length) !== 0n) return null;
  const out = new Map();
  for (let i = 0; i < roster.rows.length; i++) {
    const b = (n >> BigInt(2 * i)) & 3n;
    if (b === 3n) return null;
    if (b !== 0n) out.set(roster.rows[i], b === 1n ? "producer" : "node");
  }
  return out;
}
/** Any version: "Knode Games beats all" (every matchup called for the pool node). */
export const nodeBeatsAllOf = (roster) => encodeCalls(roster, new Map(roster.rows.map((a) => [a, "node"])));

// ── a matchup and a pick's score ──
/** "producer", "node" or "tie" (equal) or "skip" (no measure for one side). fpct values are whole numbers (BigInt, number or decimal text). */
export function matchupOf(producerFpct, nodeFpct) {
  if (producerFpct === null || producerFpct === undefined || nodeFpct === null || nodeFpct === undefined) return "skip";
  const p = BigInt(producerFpct), n = BigInt(nodeFpct);
  return p > n ? "producer" : p < n ? "node" : "tie";
}
/** results = { node: fpct|null, rows: { addr: fpct|null } }. */
export function matchups(roster, results) {
  return roster.rows.map((a) => ({ addr: a, who: matchupOf(results.rows[a], results.node) }));
}
/** 1 point per matchup called right (the call equals the winner). Tie and no-measure score nothing. A matchup with no
 *  pick (v2) scores nothing and costs nothing. An invalid number = no points. v1 scores as before (unticked = "node"). */
export function scorePick(roster, number, results) {
  const calls = decodeCalls(roster, number);
  if (calls === null) return 0;
  let pts = 0;
  for (const m of matchups(roster, results)) {
    if (m.who === "tie" || m.who === "skip") continue;
    if (calls.get(m.addr) === m.who) pts++;
  }
  return pts;
}
/** The two no-skill scores the page shows next to every player's score: "pool node beats all" (0) and "every producer beats the pool node". */
export function baselines(roster, results) {
  const all = encodeCalls(roster, new Map(roster.rows.map((a) => [a, "producer"])));
  return { nodeBeatsAll: scorePick(roster, nodeBeatsAllOf(roster), results), producersBeatNode: scorePick(roster, all, results) };
}

// ── the pool node's standings (W-L-T of the NODE), from FINAL day files only, append-only ──
export const monthOf = (day) => { const d = new Date(day); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
const zero = () => ({ w: 0, l: 0, t: 0 });
/** Adds one final day. Returns new tables; the input is not changed. A day already added is refused (append-only). */
export function addDay(tables, roster, results) {
  const month = monthOf(roster.day);
  if (tables.days.includes(roster.day)) throw new Error(`day ${roster.day} is already in the standings (append-only)`);
  const t = { days: [...tables.days, roster.day], alltime: { ...tables.alltime }, byProducer: { ...tables.byProducer }, monthly: { ...tables.monthly } };
  const m = (t.monthly[month] = { ...(t.monthly[month] ?? zero()) });
  const a = t.alltime;
  for (const x of matchups(roster, results)) {
    if (x.who === "skip") continue;
    const k = x.who === "node" ? "w" : x.who === "producer" ? "l" : "t";
    a[k] = (a[k] ?? 0) + 1; m[k]++;
    const p = (t.byProducer[x.addr] = { ...(t.byProducer[x.addr] ?? zero()) }); p[k]++;
  }
  return t;
}
export const emptyTables = () => ({ days: [], alltime: zero(), byProducer: {}, monthly: {} });
