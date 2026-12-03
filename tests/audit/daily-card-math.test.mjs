// Tonight's card (Daily Card chat): the pure rules in web/js/lib/daily-card-math.js and the meter decoder in
// web/js/lib/mana-meter.js. Spec: docs/new-games/09-daily-loop.md, sections 3 and 8.
// Run: node --test tests/audit/daily-card-math.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../../web/js/lib/daily-card-math.js";
import * as MM from "../../web/js/lib/mana-meter.js";

const MON30 = Date.UTC(2026, 10, 30, 1, 0);          // Mon 30 Nov 2026 01:00 UTC (Sun 8 PM ET)
const day = D.dayOf(MON30);
const at = (d, h = 1) => d * D.DAY_MS + h * 3600000;
const A = "1KVazyq4LZmX3N9wHbyyq4ES4qHU7HgqVp", B = "1LMV8EcRFLFGRMFSC7rKw3eQ3PSzLRRFmd";

test("days and weeks: UTC days, the Monday 00:00 UTC week turn, the same week numbers as web/weeks.js", () => {
  assert.equal(D.weekOfDay(day), 6);                     // Mon 30 Nov = Week 6
  assert.equal(D.weekdayOf(day), 0);
  assert.equal(D.isSunday(day - 1), true);
  assert.equal(D.weekOfDay(day - 1), 5);                 // Sun 29 Nov is still Week 5
  assert.equal(D.firstDayOfWeek(6), day);
  assert.equal(D.dayOf(Date.UTC(2026, 10, 30, 0, 0) - 1), day - 1, "7 PM ET is the turn");
});

test("storage is keyed to the current address: two guests on one machine never share a streak", () => {
  assert.equal(D.storageKey(A), "kg-daily-card:v1:" + A);
  assert.notEqual(D.storageKey(A), D.storageKey(B));
  assert.equal(D.storageKey(null), null);
  assert.equal(D.storageKey("not an address"), null);
  const mem = new Map();
  mem.set(D.storageKey(A), D.serialize(D.markPlayed(D.emptyState(), MON30)));
  assert.equal(D.streakOf(mem.get(D.storageKey(A)), MON30), 1);
  assert.equal(D.streakOf(mem.get(D.storageKey(B)) ?? null, MON30), 0);
});

test("a broken saved state reads as a fresh start, never as played", () => {
  for (const x of ["", "{", "null", '{"v":2,"played":[1]}', '{"v":1,"played":"x"}', '{"v":1,"played":[-3,1.5]}']) assert.equal(D.streakOf(x, MON30), 0, x);
  const forged = D.parseState({ v: 1, played: [], shields: { 6: day - 30 } });   // a shield day outside its week is dropped
  assert.deepEqual(forged.shields, {});
});

test("a partial send counts as played today; marking twice is the same; the streak runs back through played days", () => {
  let st = D.emptyState();
  for (const d of [day - 3, day - 2, day - 1]) st = D.markPlayed(st, at(d));
  assert.equal(D.streakOf(st, MON30), 3, "today not played yet: the streak still counts to yesterday");
  st = D.markPlayed(st, MON30);
  st = D.markPlayed(st, MON30 + 3600000);
  assert.equal(st.played.filter((d) => d === day).length, 1);
  assert.equal(D.streakOf(st, MON30), 4);
});

test("Screen F: one missed day with a shield left asks; using it keeps the streak; one shield a week, no stacking", () => {
  let st = D.emptyState();
  for (let d = day - 7; d <= day - 2; d++) st = D.markPlayed(st, at(d));   // 6 days, then yesterday missed
  const m = D.missedDay(st, MON30);
  assert.deepEqual(m, { day: day - 1, streak: 6, shield: true });
  assert.equal(D.missedAsk(m.streak), "You missed yesterday. Use your weekly streak shield to keep the 6-day streak?");
  const r = D.useShield(st, MON30);
  assert.equal(r.ok, true);
  assert.equal(D.missedDay(r.state, MON30), null);
  assert.equal(D.streakOf(r.state, MON30), 7);
  assert.equal(D.shieldLeft(r.state, 5), false, "the missed day's week (Sunday = Week 5) used its shield");
  assert.equal(D.shieldLeft(r.state, 6), true, "a new week has its own shield");
  // A second miss in the same week: no shield left.
  let s2 = r.state;
  s2 = D.markPlayed(s2, MON30);
  const wk5 = D.parseState({ v: 1, played: [day - 6, day - 5, day - 4], shields: { 5: day - 1 } });
  const m2 = D.missedDay(wk5, at(day - 2));
  assert.equal(m2.shield, false);
  assert.equal(D.useShield(wk5, at(day - 2)).ok, false);
});

test("letting the streak reset takes nothing away and isn't asked again; no streak, no question", () => {
  let st = D.emptyState();
  for (let d = day - 4; d <= day - 2; d++) st = D.markPlayed(st, at(d));
  const before = JSON.stringify(st.played);
  st = D.letReset(st, MON30);
  assert.equal(D.missedDay(st, MON30), null);
  assert.equal(JSON.stringify(st.played), before, "played days are kept");
  assert.equal(D.missedDay(D.emptyState(), MON30), null);
  assert.equal(D.COPY.noReset, "The streak resets to 0, and you can start a new one tonight. Nothing you already earned is taken away.");
});

test("week ribbon: played days only, 5 = regular, 7 = gold, a Sunday play counts for the ribbon", () => {
  const w = D.weekOfDay(day), first = D.firstDayOfWeek(w);
  let st = D.emptyState();
  for (let i = 0; i < 5; i++) st = D.markPlayed(st, at(first + i));
  const sun = at(first + 6);
  assert.equal(D.ribbon(st, sun).title, "regular");
  st = D.markPlayed(st, at(first + 5)); st = D.markPlayed(st, sun);
  assert.deepEqual(D.ribbon(st, sun), { week: w, nodes: [true, true, true, true, true, true, true], played: 7, title: "gold" });
  assert.equal(D.ribbonTitle("Week 6", "gold"), "Week 6 gold");
  assert.equal(D.ribbonLine(4), "4 of 7 days played this week · a weekly title at 5, a gold title at 7.");
});

test("the card shows only the NEXT open round of each game; the rest is Play the rest; locked rounds are gone", () => {
  const now = MON30;
  const r = (game, mins, key) => ({ game, key, locksAt: now + mins * 60000 });
  const { card, rest } = D.nextOnly([r(12, 90, "bx-b"), r(12, 30, "bx-a"), r(12, 150, "bx-c"), r(16, 45, "ou-a"), r(16, 75, "ou-b"), r(16, 0.5, "ou-locked")], now);
  assert.deepEqual(card.map((x) => x.key), ["bx-a", "ou-a"], "one per game, the soonest lock");
  assert.deepEqual(rest.map((x) => x.key), ["ou-b", "bx-b", "bx-c"]);
});

test("a send: blank rows skipped (never auto-filled), a failed read left out, a picked row not re-sent, a locked row left out", () => {
  const now = MON30, lk = now + 3600000;
  const s = D.sendable([
    { key: "a", locksAt: lk, choice: "1", existing: null },
    { key: "b", locksAt: lk, choice: null, existing: null },
    { key: "c", locksAt: lk, choice: "2", existing: null, unread: true },
    { key: "d", locksAt: lk, choice: "1", existing: "2" },
    { key: "e", locksAt: now + 30000, choice: "1", existing: null },
  ], now);
  assert.deepEqual(s.send.map((x) => x.key), ["a"]);
  assert.deepEqual(s.blank.map((x) => x.key), ["b"]);
  assert.deepEqual(s.unread.map((x) => x.key), ["c"]);
  assert.deepEqual(s.done.map((x) => x.key), ["d"]);
  assert.deepEqual(s.locked.map((x) => x.key), ["e"]);
  assert.equal(D.blankLine(3, 6), "3 calls aren't filled yet. Send the 6 you chose, or go back.");
});

test("Mana for a send uses the sponsor's own numbers (deployment.json), and unknown stays unknown", () => {
  const P = "1LmgqBGctL9F2YkyjTXgieTXwnYHh8Y6Pm:8ce33c6c";
  const sp = { rcLimitOther: "450000000", rcLimits: { [P]: "150000000" }, batch: { fixed: "90000000", perOp: { [P]: "25000000" }, margin: "50000000" } };
  assert.equal(D.manaForSend(sp, [P]), 150000000n);
  assert.equal(D.manaForSend(sp, [P, P, P]), 215000000n);
  assert.equal(D.manaForSend(sp, Array(10).fill(P)), 390000000n);
  assert.equal(D.manaForSend(sp, ["x:00000000"]), null);
  assert.equal(D.manaForSend(null, [P]), null);
  assert.equal(D.wholeMana(2899999999n), 28n);
  assert.equal(D.manaCap("40"), "You've used today's 40 free first-pick Mana. New first picks open at 7 PM ET. Nothing else was sent.");
});

test("mana-meter: would_pay arguments and result decode (left_today, left_this_week) and get_config's daily cap", () => {
  const acct = new Uint8Array(25).fill(7);
  const a = MM.wouldPayArgs(acct, 150000000n, [16]);
  assert.deepEqual([...a.slice(0, 2)], [0x0a, 25]);
  assert.equal(a[27], 0x10);
  assert.deepEqual([...a.slice(-2)], [0x28, 16]);
  // ok=true, left_today=2,800,000,000 (28 Mana), left_this_week=1, free=true
  const vb = (v) => { const o = []; v = BigInt(v); do { let x = Number(v & 0x7fn); v >>= 7n; if (v > 0n) x |= 0x80; o.push(x); } while (v > 0n); return o; };
  const res = new Uint8Array([0x08, 1, 0x18, ...vb(2800000000n), 0x20, 1, 0x30, 1]);
  assert.deepEqual(MM.decodeWouldPay(res), { ok: true, reason: "", leftToday: 2800000000n, leftWeek: 1n, free: true });
  const no = new Uint8Array([0x12, 5, ...new TextEncoder().encode("hello")]);
  assert.equal(MM.decodeWouldPay(no).ok, false);
  assert.equal(MM.decodeWouldPay(no).reason, "hello");
  // config: enabled=1, game (bytes, field 2), max_mana_per_account_day=40 Mana (field 6)
  const cfg = new Uint8Array([0x08, 1, 0x12, 2, 9, 9, 0x30, ...vb(4000000000n)]);
  assert.equal(MM.decodeDailyCap(cfg), 4000000000n);
  assert.equal(MM.decodeDailyCap(new Uint8Array(0)), null);
});

test("words: the spec's exact copy, and no betting words anywhere in the card's text", () => {
  assert.equal(D.sendLabel(9), "Send my 9 picks");
  assert.equal(D.confirmTitle(9), "Send your 9 first picks?");
  assert.equal(D.sentTitle(9), "Picks sent — 9 first picks are in.");
  assert.equal(D.sentStreak(7), "Your 7-day streak is safe for today.");
  assert.equal(D.streakStrip(6, true), "6-day streak · 1 shield left this week");
  assert.equal(D.streakStrip(0, true), "Play tonight's card to start a streak.");
  assert.equal(D.unreadSent("Captain's Call", 8), "Couldn't check your current Captain's Call, so that row wasn't sent. The other 8 picks went through. Try Captain's Call again in a moment.");
  assert.equal(D.COPY.locked, "That round has locked. It wasn't included in this send.");
  assert.equal(D.COPY.cancelled, "Cancelled in your wallet. Nothing was sent.");
  const all = [JSON.stringify(D.COPY), D.statusStrip("Week 6", "Monday", "28", "40"), D.manaCap("40"), D.blankLine(2, 3), D.missedAsk(6), D.ribbonLine(3)].join(" ");
  assert.equal(D.hasBannedWords(all), false);
  for (const w of ["bet", "Wager", "odds", "parlay", "jackpot", "gamble", "pot"]) assert.equal(D.hasBannedWords(`a ${w} here`), true, w);
  assert.equal(D.hasBannedWords("spot potato"), false, "whole words only");
});

test("come back at: the soonest real result time, or nothing (never an invented countdown)", () => {
  assert.equal(D.soonestResult([5, 3, NaN, null]), 3);
  assert.equal(D.soonestResult([]), null);
});

test("send errors in plain words: never the raw error text (Repo Lens 4, L-2)", () => {
  const raw = 'Error: {"code":-32603,"message":"transaction reverted: 0xdeadbeef internal stack"}';
  const out = D.plainError(new Error(raw), "40");
  assert.equal(out, "Something went wrong on the way. Check My activity before you try again.");
  assert.doesNotMatch(out, /0x|reverted|code|stack/);
  assert.equal(D.plainError("User rejected the request"), "Cancelled in your wallet. Nothing was sent.");
  assert.equal(D.plainError("daily sponsored mana is used up", "40"), D.manaCap("40"));
  assert.match(D.plainError("insufficient rc"), /^Not sent: not enough Mana\./);
  assert.match(D.plainError("invalid account nonce"), /^Not sent: your last send was still being saved\./);
  assert.equal(D.plainError("Failed to fetch"), "We couldn't reach the network just now. Check My activity before you try again.");
  // L-3: a send may have left after a network failure or an unknown error, so those lines never claim it didn't.
  for (const x of ["Failed to fetch", "request timed out", raw, "something odd"]) assert.doesNotMatch(D.plainError(x, "40"), /Nothing was sent|Not sent/, x);
  assert.equal(D.plainError("round is locked"), "That round has locked. Nothing was sent.");
  for (const x of ["a", "insufficient rc", "nonce", "Failed to fetch", raw]) assert.equal(D.hasBannedWords(D.plainError(x, "40")), false);
});

test("D-1095 + PR C: each card says how long its game is open, in two short lines", () => {
  const fmt = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET";
  const start = Date.UTC(2026, 11, 2, 5, 30), end = start + 12 * 3600000;   // 12:30 AM ET to 12:30 PM ET
  const now = start - 5 * 60000 - 66 * 60000 + 20000;                        // 1 h 05 min 40 s before the lock: rounds up to 1 h 06
  assert.deepEqual(D.openForLines({ start, end, locksAt: start - 5 * 60000, now }, fmt),
    ["Locks in 1 h 06 min (12:25 AM ET).", "Runs 12 hours, result about 12:30 PM ET."]);
  assert.equal(D.openForLines({ start, end, locksAt: start - 300000, now: start - 290000 }, fmt)[0], "Locked.");
  assert.equal(D.lockWords(25 * 60000), "25 min");
  assert.equal(D.lockWords(30000), "1 min");
  assert.equal(D.lockWords(0), "under a minute");
  assert.equal(D.emptyLine("7:00 PM ET"), "No call is open right now. The next one opens at 7:00 PM ET. Play Block X meanwhile.");
  for (const t of [...D.openForLines({ start, end, locksAt: start - 300000, now }, fmt), D.emptyLine("7:00 PM ET")]) assert.equal(D.hasBannedWords(t), false);
});

test("the reset time is worked out from 00:00 UTC: 7 PM ET in winter, 8 PM ET in summer (Repo Lens 5, Low 1)", () => {
  assert.equal(D.resetET(MON30), "7 PM ET");
  assert.equal(D.resetET(Date.UTC(2027, 2, 14, 12)), "8 PM ET", "Sun 14 Mar 2027, after the clocks change");
  assert.equal(D.resetET(Date.UTC(2027, 2, 13, 12)), "7 PM ET");
  assert.equal(D.meterLine("28", "40", "8 PM ET"), "28 of 40 free Mana left · resets 8 PM ET");
  assert.equal(D.manaCap("40", "8 PM ET"), "You've used today's 40 free first-pick Mana. New first picks open at 8 PM ET. Nothing else was sent.");
  assert.match(D.plainError("insufficient rc", null, "8 PM ET"), /after 8 PM ET/);
});

test("one send holds at most 4 games; staked games go first; the rest wait, nothing dropped (RL5 Low 3)", () => {
  const r = (game, mins, key) => ({ game, key, locksAt: MON30 + mins * 60000 });
  const rows = [r(7, 10, "race"), r(12, 20, "bx"), r(16, 30, "ou"), r(13, 40, "ln"), r(1, 50, "q"), r(16, 60, "ou2")];
  const a = D.capGames(rows);
  assert.deepEqual(a.now.map((x) => x.key), ["race", "bx", "ou", "ln", "ou2"]);
  assert.deepEqual(a.later.map((x) => x.key), ["q"]);
  const b = D.capGames(rows, new Set([1]));
  assert.equal(b.now[0].key, "q", "a game with the player's stake goes first");
  assert.deepEqual(b.later.map((x) => x.key), ["ln"]);
  assert.equal(a.now.length + a.later.length, rows.length);
  assert.equal(D.laterLine(1), "1 more call goes in a second send. It stays chosen on the card.");
  assert.equal(D.hasBannedWords(D.laterLine(3)), false);
});

test("the chain's 50-a-day limit reads as the owner's words (D-1096)", () => {
  assert.equal(D.plainError(new Error("PICKS: today's picks for this game are used up")), "Daily limit reached, next picks at 7 PM ET.");
  assert.equal(D.plainError("PICKS: today's picks for this game are used up", null, "8 PM ET"), "Daily limit reached, next picks at 8 PM ET.");
});

test("F1: the wallet's own Mana sentence is shown as it is; other rc errors keep the plain line", () => {
  const f1 = "Your wallet has about 2.0 Mana and this needs about 2.9. Nothing was sent.";
  assert.equal(D.plainError(new Error(f1)), f1);
  assert.match(D.plainError(new Error("insufficient rc")), /^Not sent: not enough Mana\./);
  assert.match(D.plainError(new Error("Your wallet has about <b>x</b> Mana")), /^Not sent: not enough Mana\./);
});

test("PR C: the game-length chip keeps the length in view", () => {
  const fmt = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET";
  const start = Date.UTC(2026, 11, 2, 5, 30);
  assert.equal(D.lengthChip({ start, end: start + 12 * 3600000 }, fmt), "12-hour game · ends 12:30 PM ET");
  assert.equal(D.lengthChip({ start, end: start + 45 * 60000 }, fmt), "45-min game · ends 1:15 AM ET");
  assert.equal(D.lengthChip({ start, end: start + 90 * 60000 }, fmt), "1.5-hour game · ends 2:00 AM ET");
  assert.equal(D.hasBannedWords(D.lengthChip({ start, end: start + 3600000 }, fmt)), false);
});

test("F1 (Hub #294): the wallet's own plain sentences pass through as they are", () => {
  const low = Object.assign(new Error("Your own Mana is too low to send 6 picks together (about 2.9 Mana needed, you have 2.0). Nothing was sent and your picks are still here. Send fewer picks, or try again when your Mana has refilled."), { lowOwnMana: true });
  assert.equal(D.plainError(low), low.message);
  const ran = Object.assign(new Error("This send needed more Mana than the paying wallet had at that moment. Nothing was sent and your picks are still here. Try again in a few minutes, or send fewer picks at once."), { manaRanOut: true });
  assert.equal(D.plainError(ran), ran.message);
  assert.match(D.plainError(new Error("insufficient rc")), /^Not sent: not enough Mana\./, "a raw error still gets the plain line");
});
