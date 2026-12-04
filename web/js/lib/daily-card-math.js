/* Tonight's card (the Daily Card, spec docs/new-games/09-daily-loop.md): the pure rules. No DOM, no wallet, no network,
 * no clock (every function takes the time it needs). The page (web/daily-card.js) and the tests use this one file.
 *
 * What lives here:
 * - the UTC day and the Knode week (Mon 00:00 UTC, the same turn as web/weeks.js: week 0 = Mon 19 Oct 2026);
 * - the streak, the one weekly shield and the week ribbon, saved in this browser and keyed to the current address;
 * - which rows go on the card (the NEXT open round of each game only; the rest is "Play the rest");
 * - which rows go into a send (a blank row is skipped, a row whose read failed is left out, a locked row is left out);
 * - the exact words of the spec (section 2), so the page and the tests share one copy.
 * The card never rescores a game and never writes to a contract of its own. Streak and ribbon are cosmetic. */

export const DAY_MS = 86400000;
export const WEEK_MS = 7 * DAY_MS;
export const GENESIS_MS = 1792368000000;      // Mon 19 Oct 2026 00:00 UTC = week 0 (web/weeks.js GENESIS_MS)
export const LOCK_HIDE_MS = 60000;            // Send is hidden in a round's last 60 seconds (as More or Fewer)
export const STORE_PREFIX = "kg-daily-card:v1:";
export const ADDR = /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/;

// ── days and weeks ──
/** The UTC day number of a time (the sponsor counts by this day: Math.floor(ms / 86400000)). */
export const dayOf = (ms) => Math.floor(Number(ms) / DAY_MS);
/** The Knode week of a UTC day (Mon 00:00 UTC turn). */
export const weekOfDay = (day) => Math.floor((day * DAY_MS - GENESIS_MS) / WEEK_MS);
/** The first UTC day (Monday) of a Knode week. */
export const firstDayOfWeek = (w) => (GENESIS_MS + w * WEEK_MS) / DAY_MS;
/** 0 = Monday … 6 = Sunday (UTC). */
export const weekdayOf = (day) => ((day - GENESIS_MS / DAY_MS) % 7 + 7) % 7;
export const isSunday = (day) => weekdayOf(day) === 6;
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// ── saved state (this browser, one entry per address) ──
/** The storage key for an address, or null (no address, or not a Koinos address: nothing is saved). */
export const storageKey = (address) => (typeof address === "string" && ADDR.test(address) ? STORE_PREFIX + address : null);
export const emptyState = () => ({ v: 1, played: [], shields: {}, declined: [] });
const isDay = (d) => Number.isSafeInteger(d) && d > 0;
/** Read a saved state. Anything broken reads as a fresh start (never as "played"). */
export function parseState(text) {
  let j = null;
  try { j = typeof text === "string" ? JSON.parse(text) : text; } catch { return emptyState(); }
  if (!j || j.v !== 1) return emptyState();
  const days = (xs) => [...new Set((Array.isArray(xs) ? xs : []).filter(isDay))].sort((a, b) => a - b);
  const shields = {};
  if (j.shields && typeof j.shields === "object") for (const [w, d] of Object.entries(j.shields)) if (/^-?\d{1,6}$/.test(w) && isDay(d) && weekOfDay(d) === Number(w)) shields[w] = d;
  return { v: 1, played: days(j.played).slice(-120), shields, declined: days(j.declined).slice(-30) };
}
export const serialize = (st) => JSON.stringify(parseState(st));

/** A non-empty send from the card (or a first pick from "Play the rest") marks the UTC day as played. */
export function markPlayed(st, nowMs) {
  const s = parseState(st), d = dayOf(nowMs);
  if (!s.played.includes(d)) s.played = [...s.played, d].sort((a, b) => a - b);
  return s;
}
/** Played, or covered by a shield. */
const covered = (s, d) => s.played.includes(d) || Object.values(s.shields).includes(d);
/** The streak today: consecutive covered days ending today (or yesterday, when today isn't played yet). */
export function streakOf(st, nowMs) {
  const s = parseState(st), today = dayOf(nowMs);
  let d = covered(s, today) ? today : today - 1, n = 0;
  while (covered(s, d)) { n++; d--; }
  return n;
}
/** A shield is left in a week when none was used in it. */
export const shieldLeft = (st, week) => !(String(week) in parseState(st).shields);
/** The missed-day question (Screen F), or null. Shown only when exactly yesterday was missed, today isn't played yet,
 *  there was a streak before it, and the player hasn't already answered for that day. The shield is the missed day's week's. */
export function missedDay(st, nowMs) {
  const s = parseState(st), today = dayOf(nowMs), y = today - 1;
  if (covered(s, today) || covered(s, y) || s.declined.includes(y)) return null;
  let d = y - 1, n = 0;
  while (covered(s, d)) { n++; d--; }
  if (n === 0) return null;
  return { day: y, streak: n, shield: shieldLeft(s, weekOfDay(y)) };
}
/** Use the week's shield on the missed day. Refused (state unchanged) when it is already used or the day isn't missed. */
export function useShield(st, nowMs) {
  const s = parseState(st), m = missedDay(s, nowMs);
  if (!m || !m.shield) return { ok: false, state: s };
  s.shields[String(weekOfDay(m.day))] = m.day;
  return { ok: true, state: s };
}
/** "Let the streak reset": the question isn't asked again for that day. Points, stamps and titles are never touched. */
export function letReset(st, nowMs) {
  const s = parseState(st), m = missedDay(s, nowMs);
  if (m && !s.declined.includes(m.day)) s.declined = [...s.declined, m.day].sort((a, b) => a - b);
  return s;
}
/** The week ribbon: seven nodes (Mon to Sun, played days only; a shield is not a played day) and the cosmetic title. */
export function ribbon(st, nowMs) {
  const s = parseState(st), w = weekOfDay(dayOf(nowMs)), first = firstDayOfWeek(w);
  const nodes = Array.from({ length: 7 }, (_, i) => s.played.includes(first + i));
  const n = nodes.filter(Boolean).length;
  return { week: w, nodes, played: n, title: n >= 7 ? "gold" : n >= 5 ? "regular" : null };
}

// ── rows ──
/** Phase 1 rule (spec section 8): the card shows only the NEXT open round of each game; every other open round goes to
 *  "Play the rest". rounds: [{ game, key, locksAt, ... }]. A round is open for the card while its lock is at least 60 s
 *  away. Returns { card: [one per game, soonest lock first], rest: [the others] }. */
export function nextOnly(rounds, nowMs) {
  const open = (rounds || []).filter((r) => r && Number.isFinite(r.locksAt) && r.locksAt - nowMs >= LOCK_HIDE_MS)
    .sort((a, b) => a.locksAt - b.locksAt || String(a.key).localeCompare(String(b.key)));
  const card = [], rest = [], seen = new Set();
  for (const r of open) { if (seen.has(r.game)) rest.push(r); else { seen.add(r.game); card.push(r); } }
  return { card, rest };
}
/** Which rows go into a send. rows: [{ key, label, choice, unread, locksAt, existing }]. A row with no choice is blank
 *  (skipped, never auto-filled); a row whose pick couldn't be read is left out (never treated as "no pick"); a row that
 *  already has a pick on chain is not sent (the card never makes a change); a row that has locked is left out. */
export function sendable(rows, nowMs) {
  const out = { send: [], blank: [], unread: [], locked: [], done: [] };
  for (const r of rows || []) {
    if (!r) continue;
    if (r.unread) out.unread.push(r);
    else if (r.existing !== null && r.existing !== undefined && r.existing !== "") out.done.push(r);
    else if (!Number.isFinite(r.locksAt) || r.locksAt - nowMs < LOCK_HIDE_MS) out.locked.push(r);
    else if (r.choice === null || r.choice === undefined || r.choice === "") out.blank.push(r);
    else out.send.push(r);
  }
  return out;
}

// ── Mana (the sponsor's per-player daily cap, read live with would_pay; never a copied number) ──
/** The Mana a send will ask the sponsor for, from the same numbers KWallet uses (game-data/deployment.json "sponsor"):
 *  one pick alone = its rcLimits row; 2 to 10 batched = fixed + each perOp + margin, capped at rcLimitOther. null = unknown. */
export function manaForSend(sponsor, opKeys) {
  const raw = (v) => (typeof v === "string" && /^[0-9]{1,16}$/.test(v) ? BigInt(v) : null);
  const n = (opKeys || []).length;
  if (!sponsor || n === 0) return null;
  if (n === 1) return raw(sponsor.rcLimits && sponsor.rcLimits[opKeys[0]]);
  const b = sponsor.batch;
  if (!b || !b.perOp || n > 10) return null;
  let sum = raw(b.fixed); const m = raw(b.margin);
  if (sum === null || m === null) return null;
  for (const k of opKeys) { const v = raw(b.perOp[k]); if (v === null) return null; sum += v; }
  sum += m;
  const cap = raw(sponsor.rcLimitOther);
  return cap !== null && cap < sum ? cap : sum;
}
/** "N of M" in whole Mana (8 decimals; rounded down, so the meter never promises Mana that isn't there). */
export const wholeMana = (units) => (typeof units === "bigint" && units > 0n ? units / 100000000n : 0n);

// ── words (spec section 2, exact) ──
export const COPY = Object.freeze({
  title: "Tonight's card",
  heroGuest: "Tonight's card is ready.",
  heroSub: "Free picks on the Koinos chain. One screen, under two minutes.",
  smallPrint: "Free to play. A first pick is paid by Knode's Mana sponsor.",
  noStreak: "Play tonight's card to start a streak.",
  lastNightNone: "Results will show here when the first rounds finish.",
  sendHint: "A first pick is free: Knode's Mana sponsor pays. Changes aren't sponsored, and they aren't made from this card.",
  restLink: "Play the rest",
  restSub: "More Block X blocks and the full game pages. Optional. Your streak is safe either way.",
  restTitle: "Play the rest",
  restIntro: "Your streak is already safe today. These are optional first picks, still paid by the sponsor while today's free Mana lasts.",
  locked: "That round has locked. It wasn't included in this send.",
  cancelled: "Cancelled in your wallet. Nothing was sent.",
  unreadRow: "Couldn't check this call",
  storage: "Your streak is saved in this browser for now. Keeping it across devices with a wallet comes later.",
  storageWiped: "Your streak is saved in this browser, with your guest account. If this browser forgets the guest, the streak resets. Your on-chain picks and points are unchanged.",
  sunday: "Sunday is review day: results are checked, and rewards can be collected once the week's results are final (by Thursday).",
  noReset: "The streak resets to 0, and you can start a new one tonight. Nothing you already earned is taken away.",
  useShield: "Use shield",
  letReset: "Let the streak reset",
  send: "Send",
  cancel: "Cancel",
  howTo: [
    "One card, once a day, usually after 7 PM ET. Make the calls you want, send them together, and you're done in under two minutes.",
    "A first pick is free. Changing a pick, on that game's own page, uses your own Mana. Guests can't change picks.",
    "Your streak grows when you send at least one first pick from the card. One missed day a week can be covered by a streak shield. We never take away points you already earned.",
    "Same-producer bonus: a small extra line when you back the same producer in more than one game and that producer actually scores. Each game still scores on its own. There is no extra reward for getting the whole card right.",
  ],
});
const s = (n, one, many) => (n === 1 ? one : many);
export const statusStrip = (weekLabel, weekday, left, cap, at = "7 PM ET") =>
  `${weekLabel} · ${weekday}` + (left === null || cap === null ? ` · resets ${at}` : ` · ${left} of ${cap} free Mana left · resets ${at}`);
export const streakStrip = (n, shield) => (n > 0 ? `${n}-day streak · ${shield ? "1 shield" : "no shield"} left this week` : COPY.noStreak);
export const sendLabel = (n) => (n === 1 ? "Send my pick" : `Send my ${n} picks`);
export const confirmTitle = (n) => `Send your ${n} first ${s(n, "pick", "picks")}?`;
export const blankLine = (blank, chosen) => `${blank} ${s(blank, "call isn't", "calls aren't")} filled yet. Send the ${chosen} you chose, or go back.`;
export const sentTitle = (n) => `Picks sent — ${n} first ${s(n, "pick is", "picks are")} in.`;
export const sentStreak = (n) => `Your ${n}-day streak is safe for today.`;
export const comeBack = (when) => `Come back when the first result lands, around ${when}`;
export const unreadSent = (game, others) => `Couldn't check your current ${game}, so that row wasn't sent. The other ${others} ${s(others, "pick", "picks")} went through. Try ${game} again in a moment.`;
export const missedAsk = (n) => `You missed yesterday. Use your weekly streak shield to keep the ${n}-day streak?`;
export const ribbonLine = (played) => `${played} of 7 days played this week · a weekly title at 5, a gold title at 7.`;
export const ribbonTitle = (weekLabel, t) => (t === "gold" ? `${weekLabel} gold` : t === "regular" ? `${weekLabel} regular` : null);
/** The Mana-cap refusal: the spec's words, with the live per-player cap (the spec's example is 40). */
export const manaCap = (cap, at = "7 PM ET") => `You've used today's ${cap} free first-pick Mana. New first picks open at ${at}. Nothing else was sent.`;
export const meterLine = (left, cap, at = "7 PM ET") => `${left} of ${cap} free Mana left · resets ${at}`;
/** The sponsor's day turns at 00:00 UTC. In New York that is 7 PM ET in winter and 8 PM ET in summer (Repo Lens 5, Low 1:
 *  from Sun 14 Mar 2027). Worked out from the next 00:00 UTC, never a fixed hour. */
export function resetET(nowMs) {
  const next = (dayOf(nowMs) + 1) * DAY_MS;
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "America/New_York" }).format(new Date(next)));
  return `${h > 12 ? h - 12 : h || 12} ${h >= 12 ? "PM" : "AM"} ET`;
}

/** The words the card must never use (spec section 10 ground rules; DoD-4 plain words). */
export const BANNED = /\b(bet|bets|betting|wager|wagers|odds|parlay|jackpot|gamble|gambling|pot|payout)\b/i;
export const hasBannedWords = (text) => BANNED.test(String(text || ""));

/** The soonest real result time of what was just sent (never a made-up countdown), or null. */
export function soonestResult(times) {
  const t = (times || []).filter((x) => Number.isFinite(x) && x > 0);
  return t.length ? Math.min(...t) : null;
}

/** Plain words for a send that failed (Repo Lens 4, L-1/L-2 on #229): the same kinds as app.js friendlyError and
 *  send-queue.js plainError, in the card's words. Raw error text never reaches the player; anything unknown gets one
 *  generic line. A line says "Nothing was sent" only when that is certain. capWhole: the live daily cap in whole Mana, or null. */
export function plainError(msg, capWhole = null, at = "7 PM ET") {
  const m = String((msg && msg.message) || msg || "");
  // F1 (Hub #294, web/wallet.js): the wallet's own plain sentences (own Mana too low, Mana ran out, a partial send) are true
  // and carry no raw code: show them as they are.
  if (msg && (msg.lowOwnMana || msg.manaRanOut || Array.isArray(msg.sentOps)) && m) return m;
  if (/reject|denied|cancel/i.test(m)) return COPY.cancelled;
  // The Picks contract's 50-a-day limit per game (USED_UP); owner's words (D-1096 item 3). The contract refused it, so
  // nothing went in.
  if (/today's picks for this game are used up/i.test(m)) return `Daily limit reached, next picks at ${at}.`;
  if (/locked|too late|round (is )?closed/i.test(m)) return "That round has locked. Nothing was sent.";
  if (/daily sponsored mana is used up|sponsor.*(cap|limit)/i.test(m) && capWhole !== null) return manaCap(capWhole, at);
  // F1 fix (Hub, web/wallet.js): the wallet's own plain sentence ("Your wallet has about X Mana and this needs about Y.
  // Nothing was sent.") is shown as it is: it is ours, has no raw code and is true.
  if (/^Your wallet has about \d+(\.\d+)? Mana and this needs about \d+(\.\d+)?\. Nothing was sent\.$/.test(m.trim())) return m.trim();
  if (/insufficient\s*(rc|mana|resources?)|\bmana\b|\brc[_ ]?limit\b|out of rc/i.test(m)) return `Not sent: not enough Mana. Today's free Mana may be used up, so this one needs your own. Try again after ${at}, or hold a little KOIN in your wallet.`;
  if (/\bnonce\b/i.test(m)) return "Not sent: your last send was still being saved. Wait a few seconds and tap Send again.";
  // L-3 (Repo Lens 4): after a network failure or an unknown error the send may already have left, so these two lines
  // never say "Not sent" or "Nothing was sent" (the same words as app.js after #211).
  if (/failed to fetch|networkerror|network request failed|load failed|timed? ?out|ECONN|ENOTFOUND/i.test(m)) return "We couldn't reach the network just now. Check My activity before you try again.";
  return "Something went wrong on the way. Check My activity before you try again.";
}

/** D-1095 (owner) + UI Hub's PR C note: every card says how long its game is open, in two short lines.
 *  Line 1: "Locks in 1 h 06 min (12:25 AM ET)." (or "Locked.").  Line 2: "Runs 12 hours, result about 12:30 PM ET."
 *  fmt(ms) gives a clock time ("12:30 AM ET"). Pure; times in ms. Returns [line1, line2]. */
export function openForLines({ start, end, locksAt, now }, fmt) {
  const hrs = Math.round((end - start) / 3600000);
  const span = hrs >= 1 ? `${hrs} ${hrs === 1 ? "hour" : "hours"}` : `${Math.max(1, Math.round((end - start) / 60000))} min`;
  const lock = locksAt - now >= LOCK_HIDE_MS ? `Locks in ${lockWords(locksAt - now)} (${fmt(locksAt)}).` : "Locked.";
  return [lock, `Runs ${span}, result about ${fmt(end)}.`];
}
/** PR C, owner "loses sight of the game length": a chip at the top of each card, always in view.
 *  "12-hour game · ends 12:30 PM ET" (or "45-min game · …" for a short one). Pure. */
export function lengthChip({ start, end }, fmt) {
  const mins = Math.round((end - start) / 60000);
  const len = mins >= 60 && mins % 60 === 0 ? `${mins / 60}-hour` : mins >= 60 ? `${(mins / 60).toFixed(1)}-hour` : `${Math.max(1, mins)}-min`;
  return `${len} game · ends ${fmt(end)}`;
}
/** RL6's empty-state line (no dead end): said when no call is open on the card. at: a clock time ("7:00 PM ET"). */
export const emptyLine = (at) => `No call is open right now. The next one opens at ${at}. Play Block X meanwhile.`;
/** "1 h 06 min" / "25 min" / "under a minute" (rounded up to the minute). */
export function lockWords(ms) {
  const m = Math.ceil(Math.max(0, ms) / 60000);     // rounded up, like the page's other countdowns
  if (m < 1) return "under a minute";
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
}
/** The sponsor checks "is this payee a real player" on at most 4 games of a send (contract MAX_PLAYER_GAMES = 4, Repo
 *  Lens 5 Low 3). So one card send holds rows from at most 4 games: games where the player has a stake go first (so a
 *  staker is never counted as a guest), then the soonest lock. Returns { now: rows to send, later: rows kept for a
 *  second send }. Nothing is dropped and nothing is filled in. staked: a Set of game ids. */
export const MAX_SEND_GAMES = 4;
export function capGames(rows, staked = new Set(), max = MAX_SEND_GAMES) {
  const order = [...(rows || [])].sort((a, b) => (staked.has(b.game) - staked.has(a.game)) || (a.locksAt - b.locksAt));
  const games = [];
  for (const r of order) if (!games.includes(r.game)) games.push(r.game);
  const keep = new Set(games.slice(0, max));
  return { now: order.filter((r) => keep.has(r.game)), later: order.filter((r) => !keep.has(r.game)) };
}
export const laterLine = (n) => `${n} more ${n === 1 ? "call goes" : "calls go"} in a second send. ${n === 1 ? "It stays" : "They stay"} chosen on the card.`;
