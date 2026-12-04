/* Pick status (D-742): window.KPicked.state(gameId) -> null | "open" | "done" | "closed" | { state, nextOpen }.
 * Rules: claude/hub/PICK-STATUS-RULES.md (v3). Per game the SOONEST round that has not locked yet counts:
 *   open = this wallet has no pick there, done = it has one, closed = nothing takes picks right now.
 *   nextOpen (ms) comes with done and closed: when this state can change back to open.
 * Read only. One read per game, cached 60 s. A guest, no wallet, a game without a row, or a failed read gives null
 * (never a guessed "open"). Nothing is sent, nothing is stored. No counts, no lock times, no round lists.
 * Rows in this version: vs, overunder, race, lastnode, bracket, combo, blockx. Others answer null until their row lands. */
(function (root) {
  "use strict";
  const MIN = 60000, HOUR = 3600000, DAY = 86400000, WEEK = 7 * DAY;
  const GENESIS = 1792368000000;                      // KnodeGames week 0: Mon 2026-10-19 00:00 UTC
  const ADDR = /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/;
  const RPC = ["https://api.koinos.io", "https://api.koinosblocks.com"];
  const OU_DATA = "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/games-data/overunder/";
  const CACHE_MS = 60000;

  // ── the rules: a plan per game, from the clock alone (pure; tested) ──
  // A plan is { none } (no state), { closed, nextOpen } (nothing takes picks), or
  // { reads: [{ c: "picks"|"race", game?, round }], any, next } to read: state is "done" when a read shows a pick,
  // "open" otherwise; `next` is when "done" can turn back to open. `starts` lists candidate rounds for More or Fewer.
  const PLAN = {
    vs(now) {   // Picks game 17: a call a UTC day; opens 2 days ahead, locks 5 min before the day
      const day = (Math.floor((now + 5 * MIN) / DAY) + 1) * DAY;   // the soonest day whose lock (day - 5 min) is still ahead
      return { reads: [{ c: "picks", game: 17, round: Math.floor(day / DAY) }], next: day - 5 * MIN };
    },
    race(now) {   // Race contract: 6-hour races; the soonest unlocked is the next one to start (lock = its start)
      const R = 6 * HOUR, i = Math.floor(now / R) + 1;
      return { reads: [{ c: "race", round: i }], next: i * R };
    },
    lastnode(now) {   // Picks game 13: round_offset 13:55 UTC, lead 5 min, ahead 24 h, one round a day
      const OFF = 50100000, LEAD = 5 * MIN, AHEAD = DAY;
      const time = (r) => r * DAY + OFF;
      let r = Math.floor((now - OFF) / DAY);
      while (time(r) - LEAD <= now) r++;                  // the soonest round whose lock has not passed
      if (time(r) - now > AHEAD) return { closed: true, nextOpen: time(r) - AHEAD };   // 13:50 to 13:55 UTC
      return { reads: [{ c: "picks", game: 13, round: r }], next: time(r) - LEAD };
    },
    bracket(now) {   // Picks game 9: one bracket a week; opens Sun 02:00 UTC, locks Mon 23:55 UTC
      const lock = (w) => GENESIS + w * WEEK + DAY - 5 * MIN, opens = (w) => GENESIS + w * WEEK - DAY + 2 * HOUR;
      let w = Math.max(0, Math.floor((now - GENESIS) / WEEK));
      while (lock(w) <= now) w++;
      if (now < opens(w)) return { closed: true, nextOpen: opens(w) };
      const base = Math.floor((GENESIS + DAY) / WEEK);   // the Picks round of week w is base + w
      return { reads: [{ c: "picks", game: 9, round: base + w }], next: opens(w + 1) };
    },
    combo(now) {   // Picks game 8: up to 3 cards a UTC day (rounds day*3 .. day*3+2); open until one is made
      const d = Math.floor(now / DAY);
      return { reads: [0, 1, 2].map((k) => ({ c: "picks", game: 8, round: d * 3 + k })), any: true, next: (d + 1) * DAY };
    },
    overunder(now) {   // Picks game 16: a round every 30 min, opens 2 h ahead, locks 5 min before; needs its schedule file
      const SLOT = 30 * MIN, starts = [];
      const first = Math.ceil((now + 5 * MIN + 1) / SLOT) * SLOT;
      for (let s = first; s - 2 * HOUR <= now; s += SLOT) starts.push(s);
      return { starts };
    },
  };
  /** Who Signs Block X (Picks game 12, from vault week 3): a target every 1,200 blocks, locks 100 blocks before it, opens
   *  14,500 blocks ahead (always open for the soonest). Needs the head height `h`. Never closed. */
  PLAN.blockx = function (now, h) {
    const r = Math.floor((h + 100) / 1200) + 1, lockH = r * 1200 - 100;
    return { reads: [{ c: "picks", game: 12, round: r }], next: now + (lockH - h) * 3000 };   // a block is about 3 s
  };
  const OU_WEEK0 = 1792368000000, OU_SLOT = 30 * MIN;
  const ouId = (s) => "r" + String(Math.round((s - OU_WEEK0) / OU_SLOT)).padStart(5, "0");

  /** The state from a plan and the answers of its reads (true = a pick, false = none). Pure. */
  function decide(plan, answers) {
    if (!plan || plan.none) return null;
    if (plan.closed) return { state: "closed", nextOpen: plan.nextOpen };
    const picked = plan.any ? answers.some(Boolean) : !!answers[0];
    return picked ? { state: "done", nextOpen: plan.next } : { state: "open" };
  }

  // ── reads ──
  const fetchJson = async (url) => { const r = await root.fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
  const lib = () => root.koilib || root.koinos || null;
  let setup = null;
  function boot() {
    if (setup) return setup;
    setup = (async () => {
      const L = lib(); if (!L) throw new Error("no koilib");
      const provider = new L.Provider(RPC);
      const base = new URL("./", root.location.href);
      const [dep, rdep] = await Promise.all([fetchJson(new URL("picks-data/deployment.json", base)).catch(() => null), fetchJson(new URL("race-data/deployment.json", base)).catch(() => null)]);
      const out = { provider, picks: null, race: null };
      if (dep && ADDR.test(String(dep.contract || ""))) out.picks = new L.Contract({ id: dep.contract, abi: await fetchJson(new URL("contracts/picks/abi/picks.koilib.json", base)), provider });
      if (rdep && ADDR.test(String(rdep.contract || ""))) out.race = new L.Contract({ id: rdep.contract, abi: await fetchJson(new URL("contracts/race/abi/race.koilib.json", base)), provider });
      return out;
    })().catch((e) => { setup = null; throw e; });
    return setup;
  }
  async function readOne(S, who, rd) {   // true = a pick, false = none; a failed read throws (never "no pick")
    if (rd.c === "race") {
      if (!S.race) throw new Error("race not live");
      const r = await S.race.functions.get_pick({ player: who, race: String(rd.round) });
      const p = r && r.result && r.result.pick;
      return !!(p && ADDR.test(String(p.horse || "")));
    }
    if (!S.picks) throw new Error("picks not live");
    const x = await S.picks.functions.get_pick({ game: rd.game, round: String(rd.round), player: who });
    if (!x || typeof x !== "object") throw new Error("read failed");
    const p = x.result && x.result.pick;
    if (!p) return false;
    const n = p.number == null ? "0" : String(p.number);
    const has = (Array.isArray(p.producers) && p.producers.length > 0) || (Array.isArray(p.legs) && p.legs.length > 0) || n !== "0" || Number(p.time || 0) > 0;
    return has;
  }

  const cache = new Map();   // "game|address" -> { at, value, pending }
  const me = () => { const W = root.KWallet; return W && W.address && W.kind !== "guest" && ADDR.test(W.address) ? W.address : null; };

  async function compute(id, who, now) {
    const make = Object.prototype.hasOwnProperty.call(PLAN, id) ? PLAN[id] : null;
    if (!make) return null;
    const S = await boot();
    let plan;
    if (id === "blockx") {
      const head = await S.provider.getHeadInfo(), h = Number(head && head.head_topology && head.head_topology.height);
      if (!Number.isSafeInteger(h) || h < 1) throw new Error("no head");
      plan = make(now, h);
    } else plan = make(now);
    if (plan.starts) {   // More or Fewer: the soonest round that has a schedule file; no file = cancelled for everyone
      let found = null;
      for (const s of plan.starts) {
        try { await fetchJson(OU_DATA + `schedule/${ouId(s)}.json`); found = s; break; } catch { /* no file: skip this round */ }
      }
      if (found == null) return { state: "closed", nextOpen: plan.starts[plan.starts.length - 1] - 2 * HOUR + OU_SLOT };
      plan = { reads: [{ c: "picks", game: 16, round: found / OU_SLOT }], next: found - 5 * MIN };
    }
    if (plan.closed) return decide(plan, []);
    const answers = await Promise.all(plan.reads.map((rd) => readOne(S, who, rd)));
    return decide(plan, answers);
  }

  /** window.KPicked.state(gameId): see the top of this file. */
  async function state(id) {
    const who = me(); if (!who || typeof id !== "string") return null;
    const key = `${id}|${who}`, hit = cache.get(key), now = Date.now();
    if (hit && now - hit.at < CACHE_MS) return hit.value;
    if (hit && hit.pending) return hit.pending;
    const pending = compute(id, who, now).then((v) => { cache.set(key, { at: Date.now(), value: v }); return v; }, () => { cache.delete(key); return null; });
    cache.set(key, { at: hit ? hit.at : 0, value: hit ? hit.value : null, pending });
    return pending;
  }

  root.KPicked = { state, _plan: PLAN, _decide: decide, _ouId: ouId };
})(typeof window !== "undefined" ? window : globalThis);
