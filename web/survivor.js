/* Survivor: the game page (Koinos MAINNET, Picks game 3), on the Shared Game Kit's files.
 *
 * Reads (games-data branch, survivor/ folder, written by the kit's recorder and checked by its publish job):
 *   W<NNN>/manifest.json + its parts   a week (KG parts v1, one part a day): each day's points per player, the producer
 *                                      each player picked (display column "pk"), the players' stakes, the carried picks
 *   W<NNN>.json                        the same week as one file (read only if a week has no parts folder)
 *   The current week is an open copy (K4, liveWeek), rewritten every hour with the days decided so far.
 * and your picks from the Picks contract. It sends one thing, confirmed in your wallet: your producer for a play day
 * (Picks game 3, round = the UTC day number). The rules are games/survivor/math.js, the same file the recorder uses.
 * A day's points are the change in a player's season standing, so a player's lives, days and score come straight from
 * the published points (math.js decodeStanding): the page never re-scores a day. Everything on screen is built with
 * textContent: no HTML strings. */
import * as S from "./games/survivor/math.js";
import * as SP from "./js/lib/send-picks.js";

const isAddr = (a) => typeof a === "string" && /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(a);
const pad3 = (w) => String(w).padStart(3, "0");
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ── the kit's files, read (pure: tested in tests/audit/site.survivor-page.test.mjs on files the real kit wrote) ──

/** A KG parts v1 part's text → { part, extra, rows: [{ col: value }] } with addresses resolved. Throws on anything that
 *  isn't a kgparts v1 part (the page then shows the week as not available). */
export function decodePart(text) {
  const o = JSON.parse(text);
  if (!o || o.kgparts !== 1 || !Array.isArray(o.cols) || !Array.isArray(o.a) || !Array.isArray(o.rows)) throw new Error("not a kgparts v1 part");
  for (const a of o.a) if (!isAddr(a)) throw new Error("a part's address table holds a non-address");
  for (const c of o.cols) if (!Array.isArray(c) || !/^[a-z][a-z0-9]{0,15}$/.test(String(c[0])) || !/^[aisnbj]$/.test(String(c[1]))) throw new Error("a part column isn't a kgparts column");
  const rows = o.rows.map((r) => {
    if (!Array.isArray(r) || r.length !== o.cols.length) throw new Error("a part row has the wrong length");
    const x = Object.create(null);                       // column names come from the file: no prototype to reach
    o.cols.forEach(([n, t], i) => {
      if (t === "a") { const k = r[i]; if (!Number.isSafeInteger(k) || k < -1 || k >= o.a.length) throw new Error("bad address index"); x[n] = k === -1 ? null : o.a[k]; }
      else if (t === "j") x[n] = JSON.parse(r[i]);
      else x[n] = r[i];
    });
    return x;
  });
  return { part: o.part, extra: o.extra && typeof o.extra === "object" ? o.extra : {}, rows };
}

/** A week from its decoded parts: { week, start, state, min, players: [[a, stake, peak, voided]], rounds: [[id, day, fun,
 *  status, rows: [[a, pts]]]], pk: Map round id → Map wallet → producer, next: [[a, state]], fallbacks: [id] }. */
export function weekFromParts(parts) {
  const wk = parts.find((p) => p.part === "wk");
  if (!wk || !Array.isArray(wk.extra.head)) throw new Error("no wk part");
  const [, , week, start, , min, state] = wk.extra.head;
  const opt = typeof wk.extra.opt === "string" ? JSON.parse(wk.extra.opt) : {};
  const players = [], next = [];
  for (const p of parts.filter((q) => /^p\//.test(q.part))) {
    for (const r of p.rows) players.push([r.player, r.stake, r.peak, r.voided]);
    for (const c of Array.isArray(p.extra.next) ? p.extra.next : []) next.push([c[0], JSON.parse(c[1])]);
  }
  players.sort((a, b) => cmp(a[0], b[0]));
  const rounds = [], pk = new Map();
  for (const p of parts.filter((q) => /^d[1-7]$/.test(q.part))) {
    const meta = Array.isArray(p.extra.rounds) ? p.extra.rounds : [];
    for (const [ri, id, day, fun, status] of meta) {
      const rows = p.rows.filter((r) => r.round === ri).map((r) => [r.player, r.pts]);
      rounds.push([id, day, fun, status, rows]);
      pk.set(id, new Map(p.rows.filter((r) => r.round === ri).map((r) => [r.player, r.pk ?? null])));
    }
  }
  rounds.sort((a, b) => a[1] - b[1] || cmp(a[0], b[0]));
  const fallbacks = Array.isArray(opt.fallbacks) ? opt.fallbacks.map((f) => f[0]) : [];
  return { week, start, state, min, players, rounds, pk, next, fallbacks, stakesUnread: opt.stakesUnread === true };
}

/** A week from the one-file form (W<NNN>.json): the same shape as weekFromParts (no pk column). */
export function weekFromFile(j) {
  if (!j || !Array.isArray(j.rounds) || !Array.isArray(j.players)) throw new Error("not a kit week file");
  const rounds = j.rounds.map(([id, day, fun, status, rows]) => [id, day, fun, status, rows.map((r) => [j.players[r[0]][0], r[1]])]);
  const fallbacks = Array.isArray(j.fallbacks) ? j.fallbacks.map((f) => f[0]) : [];
  return { week: j.week, start: j.start, state: j.state, min: j.min, players: j.players, rounds, pk: new Map(), next: Array.isArray(j.next) ? j.next : [], fallbacks, stakesUnread: j.stakesUnread === true };
}

/** Is a player on the season's Staked board (the kit's K1 rule: peak ≥ the week's minimum)? A withdrawal (voided) keeps
 *  the board: AB-070 (D-1015, kit B3); the vault still pays a voided wallet nothing that week. */
const staked = (p, min) => { try { return BigInt(p[2]) >= BigInt(min); } catch { return false; } };
/** A part's file name as the kit writes it (never a path elsewhere). */
const PART_FILE = /^(wk|d[1-7]|p\/[0-9a-f]{1,2})\.[0-9a-f]{12}\.json$/;

/** The season so far from its weeks' files (oldest first, the season's own weeks only; the staked board is the first
 *  week's counted stakes): every player with
 *  { a, board, standing, days, lives, total, outN, log: [{ n, id, pick, what }] }, and the days decided.
 *  what: "safe" (a day played, no life lost), "life" (a life lost), "skip" (the day didn't count), "pending". */
export function seasonView(weeks) {
  const P = new Map(), boardOf = new Set();
  let decided = 0;
  const dayList = [];
  for (const wk of weeks) {
    // The staked board is the season's FIRST week's stakers (owner 16 Nov, J12-1): a later stake changes nothing.
    if (wk === weeks[0]) for (const p of wk.players) if (staked(p, wk.min)) boardOf.add(p[0]);
    const run = new Map();                             // this week's points so far
    wk.rounds.forEach(([id, day, , status, rows]) => {
      const n = dayList.length + 1;
      dayList.push({ n, id, day, status, skip: wk.fallbacks.includes(id) });
      if (status !== "s") {
        for (const [a, x] of P) if (x.outN === null) x.log.push({ n, id, pick: wk.pk.get(id)?.get(a) ?? null, what: "pending" });
        return;
      }
      decided = n;
      const skip = wk.fallbacks.includes(id);
      for (const [a, pts] of rows) {
        const sum = (run.get(a) ?? 0) + pts;
        run.set(a, sum);
        let x = P.get(a);
        // A wallet in the season always stands above 0 (its lives count); 0 points on its first row means not in it.
        if (!x) { if (sum <= 0) continue; x = { a, standing: 0, days: 0, lives: S.LIVES, total: 0, outN: null, log: [] }; P.set(a, x); }
        const was = { days: x.days, lives: x.lives };
        // The week's first play day carries the whole standing; later days add to it (math.js POINTS).
        x.standing = sum;
        const d = S.decodeStanding(x.standing);
        if (x.outN !== null) continue;
        x.days = d.days; x.lives = d.lives; x.total = d.total;
        // A day that didn't count (no ruler card) changes nobody; a board that has ended stops its players' days.
        if (!skip && d.days === was.days) continue;
        const what = skip ? "skip" : d.lives < was.lives ? "life" : "safe";
        x.log.push({ n, id, pick: wk.pk.get(id)?.get(a) ?? null, what });
        if (d.lives <= 0) x.outN = n;
      }
    });
  }
  for (const x of P.values()) x.board = boardOf.has(x.a) ? "staked" : "free";
  // B3: the season's first week as an open copy has its stakes unread (all zero) until its own run after the week ends.
  const stakesUnread = weeks.length > 0 && weeks[0].stakesUnread === true;
  return { players: [...P.values()], decided, days: dayList, stakesUnread };
}

/** The Picks contract's limits for game 3 (bot/picks.ts SURVIVOR_GAME maxChanges, picksPerDay; pinned by picks-pin.test.ts). */
export const MAX_CHANGES = 5, PICKS_PER_DAY = 20;
/** Shown while the season's first week is still open (kit B3 stakesUnread). Repo Lens 3 checks the words. */
export const STAKES_UNREAD = "Stakes show after the week ends: until then everyone is on the Free play board.";

/** The play days a pick can be offered for at time `t` (ms): only season play days (so nothing before Season 1's day 1,
 *  Mon 30 Nov 2026, even while the contract already takes picks for earlier days), open on the contract (7 days ahead,
 *  locking 5 minutes before the day) and more than `margin` ms before the lock. The page's own list (openDays). */
export function pickDays(t, margin = 2 * 60000) {
  const out = [];
  for (let d = (S.dayNo(t) + 1) * S.DAY; d - t <= S.AHEAD_MS; d += S.DAY) if (S.isOpen(d, t) && S.seasonDayOf(d) && S.lockTime(d) - t > margin) out.push(d);
  return out;
}

/** D-211 / D-1095: the basket. Up to 10 picks go out in one send (one signature). The sponsor takes 1 to 10 operations a
 *  send; its limit is 4.5 Mana a send, and 10 picks ask 3.9 (Vault, 2 Dec). Survivor has at most 6 play days open. */
export const BASKET_MAX = 10;
/** What "Send my picks" would send now. drafts: Map day → producer; mine: Map day → { producers }; open: the open days.
 *  Keeps only open days whose draft differs from the pick on chain, in day order; a producer drafted for two days is
 *  refused (each producer once a season), so the player fixes it before anything is signed. */
export function basketPlan(drafts, mine, open) {
  const openSet = new Set(open), items = [], seen = new Map(), doubled = new Set();
  for (const [d, a] of [...drafts.entries()].sort((x, y) => x[0] - y[0])) {
    if (!openSet.has(d) || !a) continue;
    const p = mine.get(d), existing = p && p.producers && p.producers[0] ? p.producers[0] : null;
    if (existing === a) continue;
    if (seen.has(a)) doubled.add(a); else seen.set(a, d);
    items.push({ d, producer: a, existing });
  }
  return { items: items.filter((x) => !doubled.has(x.producer)), doubled: [...doubled] };
}

/** F1 / D-1095: the Mana a send of n picks asks for, from the live batch numbers in game-data/deployment.json "sponsor"
 *  (fixed + n × per pick + margin; base units, 1 Mana = 100000000; 6 picks ≈ 2.9 Mana). null when not measured. */
export function batchMana(sponsor, picksContractId, n) {
  const b = sponsor && sponsor.batch, k = picksContractId ? `${picksContractId}:8ce33c6c` : "";
  const raw = (v) => (typeof v === "string" && /^[0-9]{1,16}$/.test(v) ? Number(v) / 1e8 : null);
  if (!b || typeof b !== "object" || !b.perOp || typeof b.perOp !== "object" || !k) return null;
  const f = raw(b.fixed), m = raw(b.margin), p = raw(b.perOp[k]);
  return f === null || m === null || p === null ? null : f + n * p + m;
}

/** F4: the "last night" line. The last decided play day of the season view: how many players lost a life or went out
 *  that day, and what happened to `who` (life / safe / null when not in it). null before any day is decided. */
export function lastNight(view, who) {
  if (!view || !view.decided) return null;
  const n = view.decided, day = view.days.find((x) => x.n === n);
  if (!day || day.skip) return day ? { n, day: day.day, skip: true, lost: 0, out: 0, mine: null } : null;
  let lost = 0, out = 0, mine = null;
  for (const x of view.players) {
    const e = x.log.find((l) => l.n === n);
    if (!e) continue;
    if (e.what === "life") { lost++; if (x.outN === n) out++; }
    if (x.a === who) mine = e.what === "life" ? (x.outN === n ? "out" : "life") : e.what === "safe" ? "safe" : null;
  }
  return { n, day: day.day, skip: false, lost, out, mine };
}

/** Owner bot review (2 Dec): when can a newcomer join a season? Day 1's picks open 7 days ahead and lock 5 minutes
 *  before day 1 (23:55 UTC the night before). { day1, opens, locks } in ms, or null for no such season. */
export function joinWindow(season) {
  const d = S.seasonDays(season);
  if (!d.length) return null;
  const day1 = d[0].day;
  return { day1, opens: day1 - S.AHEAD_MS, locks: S.lockTime(day1) };
}

/** IDEAS A1 part 2: the "Copy my run" line a player can paste to a friend, e.g.
 *  "Knode Games Survivor · Season 1, day 3: still in ♥♥ · knodegames.com/survivor.html". null when `mine` isn't in
 *  the season or no day is decided yet. Plain text only: no wallet address, nothing about stakes. */
export function runLine(season, decided, mine) {
  if (!mine || !Number.isInteger(season) || !Number.isInteger(decided) || decided < 1) return null;
  const lives = Math.max(0, Math.min(S.LIVES, mine.lives | 0));
  const where = mine.outN === null ? `still in ${"♥".repeat(lives)}${"♡".repeat(S.LIVES - lives)}` : `out on day ${mine.outN}`;
  return `Knode Games Survivor · Season ${season}, day ${decided}: ${where} · knodegames.com/survivor.html`;
}

/** One board's places (math.js rank: lasted longest, then lives, then total; equal on all three share a place). */
export const placesOf = (players, board) => S.rank(players.filter((x) => x.board === board));

// ── the page ──
const $ = (id) => (typeof document === "undefined" ? null : document.getElementById(id));
if (typeof document !== "undefined" && $("days")) start();

function start() {
  "use strict";
  // The Rules link opens the closed Rules row and scrolls to it (same as Block X).
  const rulesLink = $("rules-link");
  if (rulesLink) rulesLink.addEventListener("click", (e) => { const d = $("rules"); if (!d) return; e.preventDefault(); d.open = true; d.scrollIntoView({ block: "start" }); });
  const lib = window.koilib || window.koinos || window;
  const ROOT = new URL("./", location.href);
  const DATA = "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/games-data/survivor/";
  const RPC = "https://koinos.armana.io";
  const EXPLORER = "https://koinosscan.com/address/";
  const PRIZES_URL = "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/prize-settings/free-prizes.json";
  const NAMES = { "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr": "Knode pool", "1FKTpXBhhHEbu5vVchM8UsVbAvPArJsRmR": "Knode Swap" };
  const MARGIN = 2 * 60000;                     // the page offers a day only while its lock is more than 2 minutes away
  const provider = new lib.Provider([RPC]);
  const W = window.KWallet;

  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v == null) continue; if (k === "text") e.textContent = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); } for (const c of kids) if (c != null && c !== false) e.append(c); return e; };
  const nameOf = (a) => (!isAddr(a) ? "–" : window.KNames && typeof window.KNames.of === "function" ? window.KNames.of(a) : NAMES[a] || a.slice(0, 5) + "…" + a.slice(-4));
  const fmt = (n, d = 0) => Number(n).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
  const dayName = (day) => new Date(day).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const addrLink = (a) => el("a", { href: EXPLORER + a, target: "_blank", rel: "noopener noreferrer", text: nameOf(a) });
  /** Owner standard: times players read are in ET (RL6, #296). 23:55 UTC is 6:55 PM ET in winter, 7:55 PM in summer. */
  const etTime = (t) => `${new Date(t).toLocaleString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} ET`;
  /** A day and time in ET for player text (RL6, #329): "Wed 6:55 PM ET". */
  const etWhen = (t) => `${new Date(t).toLocaleDateString("en-US", { weekday: "short", timeZone: "America/New_York" })} ${etTime(t)}`;
  const nextReset = () => (S.dayNo(now()) + 1) * S.DAY;   // the contract's day counter resets at 00:00 UTC
  const dur = (ms) => { const m = Math.max(0, Math.ceil(ms / 60000)); return m >= 1440 ? `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h` : m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`; };
  const hearts = (n) => "♥".repeat(Math.max(0, n)) + "♡".repeat(Math.max(0, S.LIVES - n));
  const say = (t) => { $("status").textContent = t; $("status").hidden = !t; };
  async function fetchJson(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }
  async function fetchText(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(String(r.status)); return r.text(); }
  const me = () => (W && W.address) || null;

  // The chain's clock decides the lock: the page keeps the largest forward difference it has seen (Repo Lens SV-A21, S3-12).
  let skew = 0;
  const now = () => Date.now() + skew;
  /** IDEAS A5 / owner bot review bug 2 (one countdown for every game): time to a lock in the site's shared wording and
   *  rounding (countdown.js KCountdown.text, as Fantasy): "· in 28 min", "· in 3 h 40 min". A lock more than a day away
   *  shows only its ET day and time (already in the row). Falls back to this page's own wording if countdown.js is missing. */
  const lockLeft = (lockMs) => {
    const K = window.KCountdown;
    if (K && typeof K.text === "function") { const t = K.text(lockMs, now()); return !t ? " · locked" : /^in /.test(t) ? ` · ${t}` : ""; }
    return ` · in ${dur(lockMs - now())}`;
  };

  let view = null;                 // seasonView of the current (or last) season
  let viewSeason = null;           // its number
  let producers = [];              // recent signers [{ a, blocks }]
  let switches = null;
  let picksContract = null, myPicks = new Map(), usage = null, sending = false, gameChanged = false;
  // A prize shows only when the free-prize switch is on AND the vault has game 3 (stakeOpen: KStake.stakeable(); Vault, M-790).
  let stakeOpen = false;
  const pays = (n) => Number.isInteger(n) && S.freePrizeOn(switches, n) && stakeOpen;
  const drafts = new Map();
  let sponsorCfg = null, picksId = null;   // F1: the live batch numbers, for the Mana estimate before Send
  // D-1095: the basket survives closing the tab, per wallet. Only days still open are kept; a failed read keeps nothing.
  const basketKey = (who) => `kg.survivor.basket.v1.${who}`;
  let basketWho = null;
  function loadBasket(who) {
    drafts.clear(); basketWho = who;
    if (!who) return;
    try {
      const xs = JSON.parse(localStorage.getItem(basketKey(who)) || "[]"), open = new Set(openDays());
      if (Array.isArray(xs)) for (const x of xs) if (Array.isArray(x) && open.has(Number(x[0])) && isAddr(x[1])) drafts.set(Number(x[0]), x[1]);
    } catch { /* no saved basket */ }
  }
  function saveBasket() {
    if (!basketWho) return;
    try { if (drafts.size) localStorage.setItem(basketKey(basketWho), JSON.stringify([...drafts.entries()])); else localStorage.removeItem(basketKey(basketWho)); } catch { /* storage off: the basket lasts until the tab closes */ }
  }

  /** The season to show: the one running today, else the last one that started, else none yet. */
  function seasonNow() {
    const w = S.weekOf(now());
    const s = S.seasonOfWeek(w);
    if (s) return s;
    return null;
  }

  // ── data: the season's week files ──
  async function loadWeek(w) {
    try {
      const m = await fetchJson(`${DATA}W${pad3(w)}/manifest.json`);
      if (!m || m.kgparts !== 1 || !Array.isArray(m.parts)) throw new Error("not a manifest");
      if (!m.parts.every((p) => p && PART_FILE.test(String(p.name)))) throw new Error("a part name isn't the kit's");
      const texts = await Promise.all(m.parts.map((p) => fetchText(`${DATA}W${pad3(w)}/${p.name}`)));
      return weekFromParts(texts.map(decodePart));
    } catch { /* no parts folder: the one-file form, or nothing yet */ }
    try { return weekFromFile(await fetchJson(`${DATA}W${pad3(w)}.json`)); } catch { return null; }
  }
  async function loadData() {
    try { switches = await fetchJson(PRIZES_URL); } catch { switches = null; }
    const s = seasonNow();
    if (!s) { view = null; viewSeason = null; return; }
    const weeks = [];
    for (let w = s.startWeek; w < s.startWeek + S.SEASON_WEEKS && w <= S.weekOf(now()); w++) {
      const wk = await loadWeek(w);
      if (!wk) break;
      weeks.push(wk);
    }
    view = weeks.length ? seasonView(weeks) : null;
    viewSeason = s.season;
  }

  // ── producers to pick from: who signed blocks in the last day (chain-blocks.js) ──
  async function refreshBlocks(first = false) {
    try {
      const r = await window.KBlocks.ensure(provider, { blocks: 30500, onStatus: first ? (t) => t && say(t) : null });
      const B = r.B, from = now() - S.DAY, m = new Map();
      for (let i = B.ts.length - 1; i >= 0 && B.ts[i] >= from; i--) { const a = B.signers[B.sig[i]]; m.set(a, (m.get(a) || 0) + 1); }
      producers = [...m.entries()].filter(([a]) => isAddr(a)).map(([a, blocks]) => ({ a, blocks })).sort((x, y) => y.blocks - x.blocks || cmp(x.a, y.a));
      say("");
    } catch { say("Couldn't reach the Koinos network. Trying again in a moment…"); }
  }

  // ── the Picks contract ──
  async function setupPicks() {
    let pdep = null, dep = null;
    try { pdep = await fetchJson(new URL("picks-data/deployment.json", ROOT)); } catch { return; }
    try { dep = await fetchJson(new URL("game-data/deployment.json", ROOT)); } catch { /* the wallet keeps its defaults */ }
    if (!pdep || !isAddr(pdep.contract)) return;
    const abi = await fetchJson(new URL("contracts/picks/abi/picks.koilib.json", ROOT));
    picksContract = new lib.Contract({ id: pdep.contract, abi, provider });
    // The page times the lock with its own copy of game 3's settings; if the chain's differ, picking pauses (S3-29). A
    // game 3 that isn't registered yet reads as no game: picking stays off.
    try {
      const g = ((await picksContract.functions.get_game({ game: S.GAME_ID })).result || {}).game;
      const want = { lock_mode: 2, round_size: S.DAY, round_offset: 0, lead: S.LEAD_MS, ahead: S.AHEAD_MS };
      if (!g || Object.entries(want).some(([k, v]) => Number(g[k] || 0) !== v)) gameChanged = true;
    } catch { gameChanged = true; }
    sponsorCfg = dep && dep.sponsor; picksId = pdep.contract;
    if (W) W.init({ provider, chainId: dep && dep.chainId, payer: dep && dep.payer, sponsor: dep && dep.sponsor, onChange: () => loadMine() });
    $("picks-soon").hidden = !gameChanged;
    loadMine();
  }

  /** The play days a pick can be made for now (open on the contract, more than 2 minutes before the lock). */
  function openDays() { return pickDays(now(), MARGIN); }
  /** The season's play days up to the last open one. */
  function seasonDaysFor(season) { return S.seasonDays(season).map((x) => x.day); }

  // mineOk: my picks were read in full for the wallet shown (Repo Lens SV-A6); a clean read in the last 3 minutes keeps
  // picking on through one bad pass. Sent picks stay in the list until a read shows them (S2-6, S3-14).
  let mineOk = false, mineWho = null, mineAt = 0, mineSeq = 0;
  const sentPicks = new Map(), unseen = new Set();
  const twice = (f) => f().catch(() => new Promise((res) => setTimeout(res, 1500)).then(f));
  async function loadMine() {
    const who = me(), seq = ++mineSeq;
    if (who !== mineWho) { myPicks = new Map(); usage = null; mineOk = false; mineAt = 0; mineWho = who; sentPicks.clear(); unseen.clear(); loadBasket(who); }
    if (picksContract && who && !gameChanged) {
      const s = seasonNow(), days = new Set([...(s ? seasonDaysFor(s.season) : []), ...openDays()]);
      for (const d of openDays()) { const sd = S.seasonDayOf(d); if (sd) for (const x of seasonDaysFor(sd.season)) days.add(x); }
      const list = [...days].filter((d) => d <= now() + S.AHEAD_MS).sort((a, b) => a - b);
      const got = await Promise.allSettled(list.map((d) => twice(() => picksContract.functions.get_pick({ game: S.GAME_ID, round: String(S.dayNo(d)), player: who }))
        .then((x) => [d, x.result && x.result.pick && Array.isArray(x.result.pick.producers) && x.result.pick.producers.length ? x.result.pick : null])));
      const use = await Promise.allSettled([twice(() => picksContract.functions.get_usage({ game: S.GAME_ID, player: who }))]);
      if (me() !== who || seq !== mineSeq) return;
      if (got.every((x) => x.status === "fulfilled") && use[0].status === "fulfilled") {
        myPicks = new Map(got.map((x) => x.value).filter(([, p]) => p));
        for (const [k, p] of sentPicks) {
          if (!k.startsWith(`${who}|`)) { sentPicks.delete(k); continue; }
          const seen = myPicks.get(p.d);
          if (seen && seen.producers[0] === p.producers[0]) { sentPicks.delete(k); unseen.delete(p.d); }
          else if (seen || S.lockTime(p.d) <= now() || Date.now() - p.at > 3 * 60000) { sentPicks.delete(k); if (!seen) unseen.add(p.d); }
          else myPicks.set(p.d, p);
        }
        usage = use[0].value.result || null;
        mineOk = true; mineAt = Date.now();
      } else mineOk = mineAt > 0 && Date.now() - mineAt < 3 * 60000;
      try {
        const h = await provider.getHeadInfo();
        const t = Number(h && h.head_block_time);
        if (t > 0 && t - Date.now() > 30000) skew = Math.max(skew, t - Date.now());
        // The shared countdown uses the same clock as this page (the chain's, when it runs ahead of the device).
        if (window.KCountdown && typeof window.KCountdown.setChainOffset === "function") window.KCountdown.setChainOffset(Date.now() + skew, Date.now());
      } catch { /* the viewer's clock */ }
    }
    renderDays(true); renderStandings(); renderMine();
  }

  // ── where I stand ──
  const myRow = () => (view && me() ? view.players.find((x) => x.a === me()) || null : null);
  /** Can I pick for the play day starting at `d`? Day 1 is open to everyone; later days only to players still in whose
   *  board hasn't ended. */
  function canPickDay(d) {
    const sd = S.seasonDayOf(d);
    if (!sd) return false;
    if (sd.n === 1) return true;
    const mine = viewSeason === sd.season ? myRow() : null;
    if (mine) return mine.outN === null && !boardEnded(mine.board);
    // Not recorded yet: you're in if you picked for day 1.
    return myPicks.has(S.seasonDays(sd.season)[0].day);
  }
  /** A board ends after the day that leaves 2 or fewer of its players in (if it started with more), when none is left. */
  function boardEnded(board) {
    if (!view) return false;
    const rows = view.players.filter((x) => x.board === board);
    const left = rows.filter((x) => x.outN === null).length;
    return rows.length > 2 ? left <= 2 : rows.length > 0 && left === 0;
  }
  /** Producers I can't pick for day d: each producer counts once a season, so any other day's pick this season blocks
   *  it, except a day that didn't count (no ruler card: the pick isn't used). Safe side: an earlier pick that might not
   *  have counted still blocks, because a used producer costs a life. */
  function blockedFor(d) {
    const out = new Map(), sd = S.seasonDayOf(d);
    if (!sd) return out;
    const skipped = new Set(view && viewSeason === sd.season ? view.days.filter((x) => x.skip).map((x) => x.day) : []);
    for (const [x, p] of myPicks) {
      const sx = S.seasonDayOf(x), a = p.producers && p.producers[0];
      if (x === d || !sx || sx.season !== sd.season || !isAddr(a) || out.has(a) || skipped.has(x)) continue;
      out.set(a, `picked for ${dayName(x)}`);
    }
    for (const [x, a] of drafts) {
      const sx = S.seasonDayOf(x);
      if (x === d || !sx || sx.season !== sd.season || !isAddr(a) || out.has(a)) continue;
      out.set(a, `in your basket for ${dayName(x)}`);
    }
    return out;
  }
  /** Producers I picked for two or more days of the same season: all but one of those picks will cost a life (S2-6). */
  function doubles() {
    const seen = new Map(), out = new Set();
    for (const [d, p] of myPicks) {
      const sd = S.seasonDayOf(d), a = p.producers && p.producers[0];
      if (!sd || !a) continue;
      const k = `${sd.season}|${a}`;
      if (seen.has(k)) out.add(a); else seen.set(k, d);
    }
    return [...out];
  }

  // ── the open days ──
  let daysKey = "";
  function renderDays(force = false) {
    const list = $("days");
    if (!force && (list.contains(document.activeElement) || $("days-ahead").contains(document.activeElement)) && document.activeElement.tagName === "INPUT") return;
    const who = me(), t = now(), days = openDays();
    const key = JSON.stringify([who, W && W.kind, days[0], sending, mineOk, !!picksContract, gameChanged, producers.length, usage && usage.picks_today, [...myPicks.entries()].map(([d, p]) => [d, p.producers && p.producers[0]]), view && view.decided, [...drafts.entries()]]);
    if (!force && key === daysKey && list.childElementCount) { updateTimes(); return; }
    daysKey = key;
    const s = seasonNow(), mine = myRow();
    const first = S.weekStart(S.FIRST_WEEK);
    $("season-line").textContent = t < first ? `Season 1 starts ${dayName(first)} (practice: nothing is paid). Picks for its day 1 open ${dayName(first - S.AHEAD_MS)}.`
      : !s ? "" : mine ? (mine.outN === null ? `Season ${s.season}: you're in, ${hearts(mine.lives)} (${mine.lives} ${mine.lives === 1 ? "life" : "lives"} left).` : `Season ${s.season}: you went out on day ${mine.outN}. Season ${s.season + 1} starts ${dayName(S.weekStart(s.startWeek + S.SEASON_WEEKS))}.`)
      : `Season ${s.season}. Join Season ${s.season + 1} by picking for its day 1, ${dayName(S.weekStart(s.startWeek + S.SEASON_WEEKS))}.`;
    const max = usage ? Number(usage.max_picks_per_day) || PICKS_PER_DAY : PICKS_PER_DAY, used = usage ? Number(usage.picks_today) || 0 : 0;
    $("picks-left").textContent = usage && max - used <= 5 ? `${Math.max(0, max - used)} of ${max} picks left today` : "";
    const dbl = doubles();
    $("picks-who").textContent = !picksContract || gameChanged ? "" : who ? `Picking as ${nameOf(who)}${W.kind === "guest" ? " (guest)" : ""}.${mineOk ? "" : " Couldn't read your picks from the chain yet, so picking is paused; it tries again every minute."}${dbl.length ? ` Warning: you picked ${dbl.map(nameOf).join(", ")} for more than one day this season; each producer counts once, so change all but one of those picks or they cost a life.` : ""}` : "Connect a wallet to pick (Kondor, KOIN Vault or a guest wallet).";
    const rows = [];
    for (const d of days) {
      const sd = S.seasonDayOf(d), pick = myPicks.get(d), mineP = pick && pick.producers && pick.producers[0];
      const blocked = blockedFor(d);
      const when = el("div", { class: "bx-when" },
        el("b", { text: dayName(d) }),
        el("span", { class: "bx-eta", text: `Season ${sd.season} · day ${sd.n} of ${S.SEASON_DAYS}` }),
        el("span", { class: "bx-eta", "data-lock": String(S.lockTime(d)), text: `locks ${etWhen(S.lockTime(d))}${lockLeft(S.lockTime(d))}` }));
      let cell;
      if (!picksContract || gameChanged) cell = el("div", { class: "bx-now", text: "Picks open soon" });
      else if (who && !mineOk) cell = el("div", { class: "bx-now", text: "Couldn't read your picks from the chain yet; retrying every minute." });
      else if (!canPickDay(d)) cell = el("div", { class: "bx-now", text: `You're not in season ${sd.season} (or you're out). Join the next one by picking for its day 1.` });
      else if (!who) cell = el("div", { class: "bx-now", text: mineP ? `Your pick: ${nameOf(mineP)}` : "–" });
      else {
        // F4 (UI Hub plan): the producers as a grid of cards, one tap = into your basket. The meter is the producer's
        // blocks in the last day against the busiest producer's (steady signers fill it). A used producer is greyed.
        const guestChange = !!(mineP && W && W.kind === "guest");   // D-278: a change uses your own Mana; a guest wallet has none
        const off = !producers.length || guestChange || sending || !mineOk || (pick && Number(pick.changes) >= MAX_CHANGES);
        const top = producers.reduce((m, p) => Math.max(m, p.blocks), 0) || 1, chosen = drafts.get(d) || mineP;
        const grid = el("div", { class: "kg-grid sv-grid", role: "radiogroup", "aria-label": `Producer for ${dayName(d)}` },
          ...producers.map((p) => {
            const why = p.a !== mineP ? blocked.get(p.a) : null;
            const input = el("input", { type: "radio", name: `sv-pick-${d}`, value: p.a });
            if (p.a === chosen) input.checked = true;
            if (why || off) input.disabled = true;
            input.addEventListener("change", () => { if (input.value !== mineP) drafts.set(d, input.value); else drafts.delete(d); saveBasket(); renderDays(true); });
            const meter = el("span", { class: "kg-meter", "aria-hidden": "true" }, el("i", {}));
            meter.style.setProperty("--v", String(Math.round((100 * p.blocks) / top)));
            return el("label", { class: `sv-prod${why ? " used" : ""}${p.a === mineP ? " mine" : ""}`, title: `${nameOf(p.a)}: ${fmt(p.blocks)} blocks in the last day${why ? ` (${why})` : ""}` },
              input, el("span", { class: "sv-prod-body" }, el("span", { class: "kg-who", text: nameOf(p.a) }),
                el("span", { class: "sv-prod-sub" }, meter, el("span", { text: why ? why : `${fmt(p.blocks)} blocks` }))));
          }));
        if (!producers.length) grid.replaceChildren(el("div", { class: "bx-now", text: "Reading the producers…" }));
        const notes = [], drafted = drafts.get(d);
        if (drafted && drafted !== mineP) notes.push(el("div", { class: "bx-now sv-in-basket", text: `In your basket: ${nameOf(drafted)}${mineP ? ` (a change from ${nameOf(mineP)})` : ""}. Send it with "Send my picks".` }));
        if (guestChange) notes.push(el("div", { class: "bx-now", text: SP.GUEST_CHANGE }));
        const mineWhy = mineP ? blocked.get(mineP) : null;
        if (mineP) notes.push(el("div", { class: `bx-now${mineWhy ? " warn" : ""}`, text: `Your pick: ${nameOf(mineP)}${mineWhy ? ` (${mineWhy}: each producer counts once, so this pick costs a life; change it)` : ""}` }));
        else if (unseen.has(d)) notes.push(el("div", { class: "bx-now warn", text: "Your last pick for this day was sent but never showed on the chain: it didn't count. Pick again." }));
        else if (sd.n > 1 && d === days[0]) notes.push(el("div", { class: "bx-now warn", text: "No pick yet: a day without a pick costs a life." }));
        if (W && W.kind === "guest" && !mineP) notes.push(el("div", { class: "bx-now", text: "Guest picks use the shared free Mana pool, which can run out late in the day: pick early." }));
        if (d === days[0]) notes.push(el("div", { class: "bx-now", text: "Tip: pick a producer that signs blocks steadily. One with too few blocks that day costs a life." }));
        cell = el("div", { class: "bx-pick" }, grid, ...notes);
      }
      rows.push(el("div", { class: `bx-row${mineP ? " mine" : ""}${drafts.has(d) ? " drafted" : ""}`, "data-day": String(d) }, when, cell));
    }
    if (!rows.length) rows.push(el("div", { class: "bx-now", text: t < first ? `No play day is open yet. The first opens ${etWhen(first - S.AHEAD_MS)}.` : "No play day is open right now (Sundays rest, and a new season opens 7 days ahead)." }));
    // D-1081: the next day stays open; the days after it fold under "Pick ahead".
    list.replaceChildren(rows[0]);
    const ahead = rows.slice(1);
    $("days-ahead").replaceChildren(...ahead);
    $("ahead").hidden = !ahead.length;
    $("ahead-sum").textContent = `Pick ahead: ${ahead.length} more day${ahead.length === 1 ? "" : "s"}`;
    renderBasket(used >= max);
    renderNow();
  }

  /** D-1081: the top box in plain words: where the season is, what you do next, and one button. */
  function renderNow() {
    const t = now(), who = me(), days = openDays(), s = seasonNow(), mine = myRow();
    const first = S.weekStart(S.FIRST_WEEK), d0 = days[0];
    const ps = view && view.players ? view.players : [];
    const alive = ps.filter((x) => x.outN === null).length;
    $("now-season").textContent = t < first ? `Season 1 starts ${dayName(first)}. It's practice: free, nothing is paid.`
      : !s ? "Between seasons."
      : `Season ${s.season} is on${!picksContract || gameChanged ? ", but picks aren't open yet" : ""}.`;
    const btn = $("now-btn");
    const show = (text, onclick) => { btn.textContent = text; btn.onclick = onclick; btn.hidden = false; };
    btn.hidden = true;
    const focusDay = () => { const r = $("days").querySelector("input:not(:disabled)"); const row = $("days").firstElementChild; if (row) row.scrollIntoView({ block: "start" }); if (r) r.focus(); };
    const pickD0 = d0 ? myPicks.get(d0) : null, mineP0 = pickD0 && pickD0.producers && pickD0.producers[0];
    let you;
    if (!picksContract || gameChanged) you = "Picks open soon.";
    else if (!who) { you = "Connect a wallet to play. It's free; a guest wallet works too."; show("Connect a wallet", () => W.connect()); }
    else if (mine && mine.outN !== null) you = s ? `You're out of season ${s.season} (day ${mine.outN}). Season ${s.season + 1} starts ${dayName(S.weekStart(s.startWeek + S.SEASON_WEEKS))}: pick for its day 1 to join.` : "You're out this season.";
    else if (!d0) you = "No pick is open right now. Sundays rest.";
    else if (!canPickDay(d0)) you = `You're not in this season. Join the next one by picking for its day 1.`;
    else if (mineP0) { you = `${mine ? `${hearts(mine.lives)} ` : ""}Your pick for ${dayName(d0)}: ${nameOf(mineP0)}. You can change it until ${etWhen(S.lockTime(d0))}.`; if (days.length > 1) show("Pick ahead", () => { $("ahead").open = true; $("ahead").scrollIntoView({ block: "start" }); }); }
    else { you = `${mine ? `${hearts(mine.lives)} ` : ""}Next: pick a producer for ${dayName(d0)} before ${etWhen(S.lockTime(d0))}.`; show(`Pick for ${dayName(d0)}`, focusDay); }
    // F4 hero: three numbers, big (UI Hub plan): your lives, players still in, the next lock (ET).
    $("stat-lives").textContent = mine ? (mine.outN === null ? hearts(mine.lives) : "Out") : "♥♥";
    $("stat-lives-l").textContent = mine ? (mine.outN === null ? `${mine.lives} ${mine.lives === 1 ? "life" : "lives"} left` : `out on day ${mine.outN}`) : "2 lives to start";
    $("stat-alive").textContent = ps.length ? `${alive} of ${ps.length}` : "–";
    $("stat-lock").textContent = d0 ? etTime(S.lockTime(d0)).replace(/ ET$/, "") : "–";
    $("stat-lock-l").textContent = d0 ? `ET, next lock (${dayName(d0)})` : "next lock";
    const ln = lastNight(view, who), night = $("night-line");
    night.hidden = !ln;
    if (ln) night.textContent = ln.skip ? `Day ${ln.n} (${dayName(ln.day)}) didn't count: no ruler card, nobody lost a life.`
      : `Day ${ln.n} (${dayName(ln.day)}): ${ln.lost ? `${ln.lost} player${ln.lost === 1 ? "" : "s"} lost a life${ln.out ? `, ${ln.out} went out` : ""}` : "nobody lost a life"}.${ln.mine === "safe" ? " You're safe ✓" : ln.mine === "life" ? " You lost a life." : ln.mine === "out" ? " You're out." : ""}`;
    night.className = `sv-night${ln && (ln.mine === "life" || ln.mine === "out") ? " warn" : ln && ln.mine === "safe" ? " ok" : ""}`;
    // IDEAS A1 part 2: "Copy my run" (a line to paste to a friend), once a day of the season has been decided for you.
    const run = s && view ? runLine(s.season, view.decided, mine) : null, copy = $("copy-run");
    copy.hidden = !run;
    copy.textContent = "Copy my run";
    copy.onclick = run ? async () => {
      try { await navigator.clipboard.writeText(run); copy.textContent = "Copied ✓"; }
      catch { $("copy-run-text").textContent = run; $("copy-run-text").hidden = false; copy.textContent = "Copy the line below"; }
    } : null;
    if (!run) $("copy-run-text").hidden = true;
    const bp = who && picksContract && !gameChanged ? basketPlan(drafts, myPicks, days).items : [];
    if (bp.length) show(`Send my picks (${Math.min(bp.length, BASKET_MAX)})`, () => sendBasket());
    $("now-you").textContent = you;
    renderJoin(t, who, s, mine);
  }

  /** Owner bot review (2 Dec): a visitor who isn't in the running season gets a clear "join the next season" card:
   *  the date, when picks for its day 1 open and close (ET), and what to get ready. Nothing to do yet is said plainly. */
  function renderJoin(t, who, s, mine) {
    const box = $("join-card");
    const inNow = !!(mine && mine.outN === null) || (s && myPicks.has(S.seasonDays(s.season)[0].day) && !mine);
    const next = s ? s.season + 1 : t < S.weekStart(S.FIRST_WEEK) ? 1 : null;
    const w = next ? joinWindow(next) : null;
    if (!w || inNow || t >= w.locks) { box.hidden = true; return; }
    box.hidden = false;
    const when = (x) => `${new Date(x).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/New_York" })}, ${etTime(x)}`;
    $("join-title").textContent = `Join Season ${next}: it starts ${dayName(w.day1)}`;
    $("join-when").textContent = t < w.opens
      ? `Picks for its day 1 open ${when(w.opens)} and close ${when(w.locks)}. Pick for day 1 and you're in.`
      : `Picks for its day 1 are open now, until ${when(w.locks)}. Pick for day 1 and you're in.`;
    const btn = $("join-btn");
    btn.hidden = true;
    if (t >= w.opens && who && picksContract && !gameChanged) { btn.textContent = `Pick for Season ${next}, day 1`; btn.onclick = () => { const row = [...document.querySelectorAll("#days .bx-row, #days-ahead .bx-row")].find((r) => r.dataset.day === String(w.day1)); if (row) { $("ahead").open = true; row.scrollIntoView({ block: "start" }); } }; btn.hidden = false; }
    else if (!who && W) { btn.textContent = "Get a wallet ready"; btn.onclick = () => W.connect(); btn.hidden = false; }
  }
  function updateTimes() {
    document.querySelectorAll("#days [data-lock], #days-ahead [data-lock]").forEach((n) => { const t = Number(n.dataset.lock); n.textContent = `locks ${etWhen(t)}${lockLeft(t)}`; });
  }

  // ── the pick pop-up: wallet → sent → confirmed on the chain ──
  let modal = null;
  function pickModal(state, title, lines = [], actions = []) {
    if (!modal) {
      modal = el("div", { class: "pk-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "pk-m-title" });
      modal.addEventListener("click", (e) => { if (e.target === modal && !modal.querySelector(".pk-spin")) closeModal(); });
      document.body.append(modal);
    }
    const icon = { busy: el("span", { class: "pk-spin", "aria-hidden": "true" }), ok: el("span", { class: "pk-big ok", text: "✓" }), bad: el("span", { class: "pk-big bad", text: "✗" }), info: el("span", { class: "pk-big", text: "ℹ" }) }[state];
    modal.replaceChildren(el("div", { class: `pk-box ${state}` }, icon, el("h3", { id: "pk-m-title", text: title }), ...lines.map((l) => (typeof l === "string" ? el("p", { text: l }) : l)),
      actions.length ? el("div", { class: "pk-acts" }, ...actions) : null));
    modal.hidden = false;
    const b = modal.querySelector("button"); if (b) b.focus();
  }
  let asking = null;   // the card's open "change it?" question: any way of closing it (Escape, a click outside) answers "keep"
  const closeAsk = () => { if (asking) { const a = asking; asking = null; a(false); } };
  function closeModal() { if (modal) modal.hidden = true; closeAsk(); }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && modal && !modal.hidden && !modal.querySelector(".pk-spin")) closeModal(); });
  const okBtn = (text = "Done") => el("button", { class: "btn", type: "button", onclick: closeModal }, text);

  /** The shared card's question (D-255): "your pick this round is X. Change it to Y?" Resolves true for Change. */
  const askChange = (lines) => new Promise((done) => {
    const go = (v) => () => { asking = null; closeModal(); done(v); };
    pickModal("info", "Change your pick for that day?", lines, [el("button", { class: "btn btn-primary", type: "button", onclick: go(true) }, "Change it"), el("button", { class: "btn", type: "button", onclick: go(false) }, "Keep my pick")]);
    asking = done;
    const keep = modal.querySelectorAll("button")[1]; if (keep) keep.focus();
  });
  /** The card's note when a change can't be sent (a guest wallet, D-278): OK only, no Change button. */
  const cannotChange = (lines) => new Promise((done) => { pickModal("info", "Change your pick for that day?", lines, [okBtn("OK")]); asking = done; });

  const READ_FAILED = "couldn't check your current pick";
  const LOW_MANA = "low own mana: ";   // F1: planBatch said the wallet's own Mana is too low; the rest of the message is its plain line
  /** The pick on chain for that day, read right before the card (R4-2). Any failed read throws: never "no pick". */
  async function readPick(round, who) {
    let x;
    try { x = await picksContract.functions.get_pick({ game: S.GAME_ID, round, player: who }); } catch { throw new Error(READ_FAILED); }
    if (!x || typeof x !== "object") throw new Error(READ_FAILED);
    const pk = x.result && x.result.pick, l = pk && pk.producers;
    return { existing: Array.isArray(l) && l.length ? l[0] : null, used: pk ? Number(pk.changes || 0) : 0 };
  }
  /** R4-2.3: the change limit, read from the Picks contract (get_game max_changes), never a copied number. If the read
   *  fails the card shows no count; the contract still refuses a change past its limit. (MAX_CHANGES, pinned to
   *  bot/picks.ts SURVIVOR_GAME, only words the page's own notes.) */
  let chainLimit;
  async function maxChangesOf() {
    if (chainLimit !== undefined) return chainLimit;
    try {
      const r = await picksContract.functions.get_game({ game: S.GAME_ID });
      const n = Number(r && r.result && r.result.game && r.result.game.max_changes);
      if (Number.isInteger(n) && n >= 0) return (chainLimit = n);
    } catch { /* no count shown */ }
    return undefined;
  }
  /** R4-2.6: who pays the Mana, said by wallet kind. Knode's sponsor never pays for a KOIN Vault user (D-301: KOIN Vault
   *  decides) and never for a change (D-278). */
  function manaLine(kind, change) {
    if (change) return "A change: paid with your own Mana.";
    if (kind === "vault") return "KOIN Vault decides how the Mana is paid (Knode's Mana sponsor isn't used).";
    if (kind === "guest") return "Free: Knode's Mana sponsor pays the Mana.";
    return "A first pick is free: Knode's Mana sponsor pays, unless your wallet has enough Mana of its own (then it uses yours).";
  }

  /** F1 / D-1095: who pays a batch, said before Send (the same words as Block X, RL6). */
  function payLine(kind) {
    if (kind === "vault") return "KOIN Vault decides how the Mana is paid (Knode's Mana sponsor isn't used).";
    if (kind === "guest") return "Free: Knode's Mana sponsor pays while today's free Mana lasts.";
    return "Free while today's free Mana lasts; after that, or if your wallet has enough Mana of its own, your own Mana pays.";
  }

  /** D-211 / D-1095: the basket bar. Always in view while it holds picks (pinned to the bottom on a phone): what is in it,
   *  who pays, and the one Send button. */
  function renderBasket(limitReached) {
    const box = $("basket");
    const { items, doubled } = basketPlan(drafts, myPicks, openDays());
    if (!me() || (!items.length && !doubled.length)) { box.hidden = true; return; }
    box.hidden = false;
    const n = Math.min(items.length, BASKET_MAX), changes = items.some((x) => x.existing);
    $("basket-what").textContent = items.length
      ? `${items.length} pick${items.length === 1 ? "" : "s"} ready: ${items.map((x) => `${dayName(x.d)}: ${nameOf(x.producer)}`).join(" · ")}`
      : "Nothing to send yet.";
    const notes = [];
    if (doubled.length) notes.push(`${doubled.map(nameOf).join(", ")} is in your basket for two days. Each producer counts once a season: choose another for one of them.`);
    if (items.length > BASKET_MAX) notes.push(`One send carries up to ${BASKET_MAX} picks: the first ${BASKET_MAX} go now, the rest stay in your basket.`);
    if (limitReached) notes.push(`Today's picks are used up (changes count). More at ${etTime(nextReset())}; your basket waits.`);
    const est = n > 1 ? batchMana(sponsorCfg, picksId, n) : null;
    notes.push(n > 1 ? `One signature for ${n} picks${est !== null ? `, about ${est.toFixed(1)} Mana` : ""}. ${payLine(W && W.kind)}${changes ? " Changes go separately, each with your own Mana." : ""}` : manaLine(W && W.kind, changes));
    $("basket-note").textContent = notes.join(" ");
    const btn = $("basket-send");
    btn.textContent = `Send my picks (${n})`;
    btn.disabled = !items.length || sending || !mineOk || limitReached || !picksContract || gameChanged;
    btn.onclick = () => sendBasket();
    $("basket-clear").onclick = () => { drafts.clear(); saveBasket(); renderDays(true); };
  }

  /** Send the basket through the shared Send my picks card (D-255 / D-256 / D-278): Survivor's own checks first, then the
   *  card reads each pick on chain, asks before a change, sends the new picks together (one signature; the sponsor may
   *  pay, up to 10 a send) and each change alone with the player's own Mana; a guest can't change a pick. Picks that went
   *  in leave the basket; the rest stay. 5 changes per pick (MAX_CHANGES, the contract's limit). */
  async function sendBasket() {
    const who = me();
    if (!who || !picksContract || sending || gameChanged) return;
    if (!mineOk) return pickModal("info", "Your picks aren't loaded yet", ["The page couldn't read your earlier picks from the chain, so it can't tell which producers you've used. It tries again every minute."], [okBtn("OK")]);
    const { items: all, doubled } = basketPlan(drafts, myPicks, openDays());
    if (doubled.length) return pickModal("info", "One producer, two days", [`${doubled.map(nameOf).join(", ")} is in your basket for two days. Each producer counts once a season: choose another for one of them.`], [okBtn("OK")]);
    const items = all.filter((x) => S.lockTime(x.d) - now() > MARGIN && canPickDay(x.d)).slice(0, BASKET_MAX);
    if (!items.length) return pickModal("info", "Nothing to send", ["The days in your basket have locked or aren't open to you. Choose a producer for an open day."], [okBtn("OK")]);
    for (const x of items) {
      const why = blockedFor(x.d).get(x.producer);
      if (why && !/^in your basket/.test(why)) return pickModal("info", "You can't use that producer again", [`${nameOf(x.producer)} for ${dayName(x.d)}: ${why}. Each producer once a season.`], [okBtn("OK")]);
    }
    sending = true; renderDays(true);
    const wallet = W.kind === "guest" ? "your guest wallet" : W.label ? W.label() : "your wallet";
    const what = items.map((x) => `${dayName(x.d)}: ${nameOf(x.producer)}`);
    const label = items.length === 1 ? `Survivor pick ${nameOf(items[0].producer)} for ${dayName(items[0].d)}` : `${items.length} Survivor picks`;
    const openFor = (it) => !!it && S.lockTime(it.d) - now() > MARGIN, stillOpen = (it) => openFor(it);
    const done = [];
    try {
      const planned = [], changesUsed = {};
      for (const x of items) {
        const round = String(S.dayNo(x.d)), key = `${S.GAME_ID}:${round}`;
        const { operation } = await picksContract.functions.pick({ player: who, game: S.GAME_ID, round, producers: [x.producer], number: "0" }, { onlyOperation: true });
        // The card decides "first pick or change" from the chain, read right before it (R4-2: a failed read stops the send).
        const { existing, used } = await readPick(round, who);
        changesUsed[key] = used;
        planned.push({ key, label: `${dayName(x.d)}`, op: operation, existing, wanted: x.producer, open: openFor(x), d: x.d, round });
      }
      const maxChanges = await maxChangesOf();
      const p = SP.plan(planned, { maxChanges, changesUsed });
      // Any refusal or stale "same" stops the whole send before a signature; the page reloads and the basket drops what is done.
      if (p.refused.length) throw new Error(p.refused[0].why === "no changes left" ? "changed again" : "locked");
      if (p.same.length) throw new Error("already your pick");
      if (!(await SP.confirm(p, askChange, nameOf, { guest: W.kind === "guest", cannot: cannotChange }))) return;
      // F1 / RL4 L-1 (D-1095): who pays and about how much, from the wallet's own plan (W.planBatch, #294), before signing.
      // A wallet with 25+ Mana hears its own Mana pays; too little own Mana stops here with nothing signed (picks stay).
      let payPlan = null;
      if (p.fresh.length && W && typeof W.planBatch === "function") { try { payPlan = await W.planBatch(p.fresh.map((x) => x.op)); } catch { payPlan = null; } }
      if (payPlan && payPlan.enough === false) throw new Error(`${LOW_MANA}${payPlan.line}`);
      const payWords = payPlan && payPlan.line ? `${payPlan.line}${p.changes.length ? " Changes go separately, each with your own Mana." : ""}` : manaLine(W.kind, p.changes.length > 0);
      pickModal("busy", W.kind === "guest" ? "Sending your picks…" : `Confirm in ${wallet}`, [...what, p.fresh.length > 1 ? `One signature for ${p.fresh.length} new picks.` : "", payWords].filter(Boolean));
      const r = await SP.send(W, p, { label, stillOpen });
      if (!r.sent && !r.changed) throw new Error("locked");
      pickModal("busy", "Sent. Checking the chain…", what);
      const want = [...p.fresh, ...p.changes];
      for (let t = 0; t < 10 && done.length < want.length; t++) {
        for (const it of want) {
          if (done.includes(it)) continue;
          try { const x = await picksContract.functions.get_pick({ game: S.GAME_ID, round: it.round, player: who }); if (x.result && x.result.pick && x.result.pick.producers && x.result.pick.producers[0] === it.wanted) done.push(it); } catch { /* again */ }
        }
        if (done.length < want.length) await new Promise((res) => setTimeout(res, 3000));
      }
      for (const it of want) {
        const used = changesUsed[it.key] || 0, existing = it.existing;
        const q = { d: it.d, producers: [it.wanted], changes: existing ? used + 1 : 0, at: Date.now() };
        myPicks.set(it.d, q); sentPicks.set(`${who}|${it.d}`, q); unseen.delete(it.d); drafts.delete(it.d);
      }
      mineAt = 0; saveBasket();
      const left = drafts.size;
      if (done.length === want.length) pickModal("ok", want.length === 1 ? "Pick confirmed" : `${want.length} picks confirmed`, [
        ...done.map((it) => el("p", {}, `${dayName(it.d)}: `, el("b", { text: nameOf(it.wanted) }))),
        `Each locks at ${etTime(S.lockTime(done[0].d))} the evening before its day. Until then you can change it (up to ${MAX_CHANGES} times; each change uses your own Mana).`,
        left ? `${left} pick${left === 1 ? "" : "s"} still in your basket.` : "",
        r.ids[0] ? el("p", { class: "ago mono", text: `Transaction ${String(r.ids[0]).slice(0, 18)}…` }) : null].filter(Boolean), [okBtn()]);
      else pickModal("info", "Sent, not all seen on the chain yet", [done.length ? `On the chain: ${done.map((it) => `${dayName(it.d)}: ${nameOf(it.wanted)}`).join(", ")}.` : "", "Your wallet sent it. It usually shows within a minute; this list updates by itself."].filter(Boolean), [okBtn("OK")]);
    } catch (e) {
      const m = String((e && e.message) || e);
      const why2 = /locked/i.test(m) ? `The chain says that day is locked (picks close at ${etTime(S.lockTime(items[0].d))} the evening before, by the chain's clock). Nothing was saved for it.`
        : /not open yet/i.test(m) ? "That day isn't open yet (picks open 7 days ahead)."
        : /used up/i.test(m) ? `Today's picks are used up (changes count). More at ${etTime(nextReset())}.`
        : /changed again/i.test(m) ? `That pick has been changed ${MAX_CHANGES} times already.`
        : /already your pick/i.test(m) ? "Those are already your picks."
        : m === SP.GUEST_CHANGE ? SP.GUEST_CHANGE
        : m.startsWith(LOW_MANA) ? m.slice(LOW_MANA.length)
        : m === READ_FAILED ? "The page couldn't check your current picks on the chain, so nothing was sent. Try again in a moment."
        : /insufficient rc|\brc\b/i.test(m) ? "Not sent: the wallet paying for this send didn't have enough Mana at that moment. Nothing was saved; your picks are still in your basket. Try fewer picks, or wait a while for Mana to refill."
        : /reject|denied|cancel/i.test(m) ? "Cancelled in your wallet. Nothing was sent."
        : `Not sent: ${m.slice(0, 200)}`;
      const sentNote = done.length ? [`These went in: ${done.map((it) => `${dayName(it.d)}: ${nameOf(it.wanted)}`).join(", ")}.`] : [];
      pickModal(/Cancelled/.test(why2) ? "info" : "bad", /Cancelled/.test(why2) ? "Cancelled" : "Picks not sent", [why2, ...sentNote, drafts.size ? "The rest are still in your basket." : ""].filter(Boolean), [okBtn("OK")]);
    } finally { sending = false; saveBasket(); await loadMine(); renderDays(true); }
  }

  // "For the curious" shows only while one of its two boxes has something (Repo Lens #R3-30).
  function syncCurious() { const c = $("curious"); if (c) c.hidden = $("mine-box").hidden; const f = $("field"); if (f) f.hidden = $("standings-box").hidden; }

  // ── my season, day by day ──
  function renderMine() {
    const box = $("mine-box"), mine = myRow();
    if (!view || !me() || !mine) { box.hidden = true; syncCurious(); return; }
    box.hidden = false; syncCurious();
    const label = { safe: "Safe", life: "Lost a life", skip: "Didn't count (no ruler card)", pending: "Waiting for the result" };
    $("mine-rows").replaceChildren(...mine.log.map((x) => el("tr", { class: x.what === "life" ? "oz" : "" },
      el("td", { class: "num", text: String(x.n) }),
      el("td", { text: dayName(view.days[x.n - 1].day) }),
      el("td", { class: "mono" }, isAddr(x.pick) ? addrLink(x.pick) : el("span", { text: x.pick === null && x.what !== "pending" ? "no pick" : "–" })),
      el("td", {}, el("span", { class: `chip ${x.what === "life" ? "bad" : x.what === "safe" ? "ok" : ""}`, text: label[x.what] })))));
  }

  // ── the season standings: two boards (owner, 30 Oct) ──
  let board = "free";
  function setBoard(b) { board = b; $("board-free").setAttribute("aria-pressed", String(b === "free")); $("board-staked").setAttribute("aria-pressed", String(b === "staked")); renderStandings(); }
  function renderStandings() {
    renderNow();
    if (!view || !view.players.length) { $("standings-box").hidden = true; syncCurious(); return; }
    $("standings-box").hidden = false; syncCurious();
    const who = me(), rows = placesOf(view.players, board);
    const inNow = view.players.filter((x) => x.outN === null).length;
    $("standings-title").textContent = `The field · Season ${viewSeason}`;
    $("standings-sub").textContent = `after day ${view.decided} of ${S.SEASON_DAYS} · ${inNow} of ${view.players.length} still in · the boards are set by the season's first week and are final when that week ends`;
    $("board-note").textContent = board === "staked"
      ? `${rows.length} staked player${rows.length === 1 ? "" : "s"}. ${viewSeason === 1 ? "Season 1 is practice: nothing is paid. " : ""}Each paid week the vault pays the top 30% of that week's staked players from Survivor's bucket.`
      : pays(viewSeason) ? `${rows.length} free player${rows.length === 1 ? "" : "s"}. Free players play for the season prize.`
      : `${rows.length} free player${rows.length === 1 ? "" : "s"}. The Free play board pays no VHP for now: it's for the standings only.`;
    // B3: until the season's first week ends, stakes aren't read, so every player shows on the Free play board.
    if (view.stakesUnread) $("board-note").textContent += " " + STAKES_UNREAD;
    $("standings-rows").replaceChildren(...rows.slice(0, 100).map((x) => el("tr", { class: `${x.outN === null ? "" : "gone"} ${x.a === who ? "me" : ""}` },
      el("td", { class: "num", text: String(x.place) }),
      el("td", { class: "mono" }, addrLink(x.a)),
      el("td", { class: "lives", "aria-label": `${x.lives} lives`, text: x.outN === null ? hearts(x.lives) : `out day ${x.outN}` }),
      el("td", { class: "num", text: fmt(x.total) }),
      el("td", { class: "num hide-sm", text: String(x.days) }))));
    const mine = myRow();
    const myPlace = mine ? placesOf(view.players, mine.board).find((x) => x.a === mine.a) : null;
    $("me-line").textContent = !who ? "" : !mine ? "You're not in this season." : `You: #${myPlace.place} on the ${mine.board === "staked" ? "Staked" : "Free play"} board, ${mine.outN === null ? `${mine.lives} ${mine.lives === 1 ? "life" : "lives"} left` : `out on day ${mine.outN}`}, ${mine.days} day${mine.days === 1 ? "" : "s"} played.`;
  }

  // Staking shows only once the vault takes stakes in Survivor (list_games has game 3 as staked; Vault, M-773).
  // Until then: no Staked tab, no stake panel, no Stake link, and everyone is on the Free play board.
  async function checkStake() {
    const K = window.KStake;
    if (!K || typeof K.stakeable !== "function") return;
    let ids = null;
    try { ids = await K.stakeable(); } catch { return; }   // chain unreachable: stay closed
    const open = Array.isArray(ids) && ids.includes(S.GAME_ID);
    if (open === stakeOpen) return;
    stakeOpen = open;
    $("board-tabs").hidden = !open; $("stake-link").hidden = !open; $("stake-closed").hidden = open;
    if (open && typeof K.mount === "function") { $("stake-panel").hidden = false; K.mount($("stake-panel"), { game: S.GAME_ID }); }
    if (!open && board === "staked") setBoard("free");
    renderPrizeText(); renderStandings();
  }

  function renderPrizeText() {
    const s = seasonNow(), n = s ? s.season : 1, on = pays(n);
    $("prize-off").hidden = on; $("prize-on").hidden = !on;
  }

  // ── start ──
  if (W && W.subscribe) W.subscribe(() => { loadMine(); });
  $("board-free").addEventListener("click", () => setBoard("free"));
  $("board-staked").addEventListener("click", () => setBoard("staked"));
  (async () => {
    const picksReady = setupPicks().catch(() => {});
    await loadData().catch(() => {});
    renderStandings(); renderMine(); renderDays(true); renderPrizeText();
    checkStake();
    await picksReady;
    await refreshBlocks(true);
    renderDays(true);
    setInterval(() => { if (!document.hidden) refreshBlocks().then(() => renderDays()); }, 300000);
    setInterval(() => { if (!document.hidden) loadData().then(() => { renderStandings(); renderMine(); renderDays(); renderPrizeText(); }).catch(() => {}); }, 300000);
    setInterval(() => { if (!document.hidden && picksContract) loadMine(); }, 60000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && picksContract) { if (Date.now() - mineAt > 60000) mineOk = false; loadMine(); } });
    setInterval(() => { if (!document.hidden) renderDays(); }, 15000);
  })();
}
