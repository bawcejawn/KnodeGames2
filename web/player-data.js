/* Player data (M-890 B): one shared place that reads every game's published board and answers two questions:
   - "How is this wallet doing?"  KPlayers.statsFor(address) → points, level and place in each game.
   - "How many players?"          KPlayers.counts() → players per game and in total, staked and free.
   Read-only: no wallet, no transaction, no storage. Boards are the recorders' own board.json files (the same ones the
   Leaderboards page shows), listed in games.json; each file and row is checked again here, and nothing is ever built
   from HTML. Daily Questions has no board file (its table comes from the chain), so it comes from stats-data/stats.json (players.byGame) instead. */
(() => {
  "use strict";
  const RAW = "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/";
  const ADDR = /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/;
  const BOARD = /^(race-data|games-data)\/([a-z0-9-]{1,24}\/)?board\.json$/;
  const FRESH_MS = 120000;
  /** Level steps by total points across the games, and each level's name (D-976). */
  const LEVELS = [0, 10, 50, 150, 400, 1000];
  const RANKS = ["Rookie", "Scout", "Tracker", "Ranger", "Champion", "Legend"];

  async function fetchJson(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }
  const rowsOf = (part) => (part && Array.isArray(part.rows) ? part.rows.filter((r) => r && typeof r === "object" && ADDR.test(r.a || "")) : []);
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : 0);

  let cached = null, cachedAt = 0, inflight = null;
  /** Every live game that publishes a board: { id, name, icon, href, scale, label, data }. Cached for 2 minutes. */
  function load() {
    if (cached && Date.now() - cachedAt < FRESH_MS) return Promise.resolve(cached);
    if (inflight) return inflight;
    inflight = (async () => {
      const list = (await fetchJson("games.json")).games;
      const games = (Array.isArray(list) ? list : []).filter((g) => g && g.status === "live" && typeof g.id === "string" && /^[a-z0-9-]{1,24}$/.test(g.id)
        && typeof g.name === "string" && g.name.length <= 40 && g.board && typeof g.board.data === "string" && BOARD.test(g.board.data));
      const out = await Promise.all(games.map(async (g) => {
        let data = null;
        try { const d = await fetchJson(RAW + g.board.data); if (d && d.v === 1) data = d; } catch { /* this game's board isn't readable now */ }
        const first = Array.isArray(g.board.columns) && g.board.columns[0];
        return {
          id: g.id, name: g.name, icon: typeof g.icon === "string" && g.icon.length <= 8 ? g.icon : "", href: /^[a-z0-9-]+\.html(#[a-z0-9-]+)?$/.test(g.href || "") ? g.href : "",
          scale: g.board.scale === 100 ? 100 : 1, label: first && typeof first.label === "string" ? first.label.slice(0, 20) : "Points", data,
        };
      }));
      cached = out; cachedAt = Date.now();
      return out;
    })().finally(() => { inflight = null; });
    return inflight;
  }

  /** The place on the row's own board: staked rows by `place`, free rows by `boardPlace` (the board's own ranking). */
  const placeOf = (r) => { const p = r.ranked ? r.place : (r.boardPlace ?? r.place); return Number.isInteger(p) && p > 0 ? p : 0; };
  function levelOf(points) {
    let n = 1; for (let i = 1; i < LEVELS.length; i++) if (points >= LEVELS[i]) n = i + 1;
    const next = LEVELS[n] === undefined ? null : LEVELS[n];
    return { level: n, name: RANKS[n - 1], next, toNext: next === null ? 0 : Math.max(0, next - points) };
  }

  /** One wallet's numbers in every game (a game it never played has played: false). */
  function statsOf(games, address) {
    const rows = games.map((g) => {
      const d = g.data || {};
      const find = (part) => rowsOf(part).find((r) => r.a === address) || null;
      const week = find(d.week), today = find(d.today), all = find(d.allTime), last = find(d.lastWeek);
      const sc = (r, k = "pts") => (r ? num(r[k]) / g.scale : 0);
      const weekRows = rowsOf(d.week);
      return {
        id: g.id, name: g.name, icon: g.icon, href: g.href, label: g.label, readable: !!g.data,
        played: !!(week || all || today || last),
        staked: !!(week && week.ranked),
        weekPoints: sc(week), todayPoints: sc(today), allPoints: all ? sc(all) : Math.max(sc(week), sc(last)),
        weekPlace: week ? placeOf(week) : 0, weekPlayers: weekRows.filter((r) => !!r.ranked === !!(week && week.ranked)).length,
        picks: all ? num(all.picks) : week ? num(week.picks) : 0,
      };
    });
    const total = rows.reduce((s, r) => s + r.allPoints, 0);
    return { address, games: rows, totalPoints: total, gamesPlayed: rows.filter((r) => r.played).length, ...levelOf(total) };
  }
  /** Players per game and in total. `week` = on this week's board; `all` = ever on the board. Staked and free are this week's
   *  (a staked row is `ranked`). `total*` count each wallet once, however many games it plays. */
  function countsOf(games) {
    const everyone = new Set(), thisWeek = new Set(), stakedWeek = new Set();
    const per = games.map((g) => {
      const d = g.data || {};
      const w = rowsOf(d.week), a = rowsOf(d.allTime);
      const staked = w.filter((r) => r.ranked).length;
      for (const r of a) everyone.add(r.a);
      for (const r of w) { everyone.add(r.a); thisWeek.add(r.a); if (r.ranked) stakedWeek.add(r.a); }
      return { id: g.id, name: g.name, icon: g.icon, href: g.href, readable: !!g.data, week: w.length, staked, free: w.length - staked, all: new Set([...a.map((r) => r.a), ...w.map((r) => r.a)]).size };
    });
    return { games: per, totalAll: everyone.size, totalWeek: thisWeek.size, totalStaked: stakedWeek.size, totalFree: thisWeek.size - [...thisWeek].filter((x) => stakedWeek.has(x)).length };
  }
  /** Real numbers always; under 10 players the page says "Be one of the first" instead of a small number. */
  const countText = (n) => (n >= 10 ? n.toLocaleString("en-US") : "Be one of the first");

  /** stats-data/stats.json (Architecture, #187): players this week / ever, and top-level `byGame` = { slug: { week, lastWeek } } (Architecture's file has it beside `players`, not inside).
   *  One file for the counts, Daily Questions included. null when it can't be read; the board counts are used then. */
  const STATS = RAW + "stats-data/stats.json";
  const int = (n) => Number.isSafeInteger(n) && n >= 0;
  async function statsFile() {
    try {
      const d = await fetchJson(STATS), p = d && d.players;
      if (!p || !int(p.week) || !int(p.allTime)) return null;
      const by = {};
      if (d.byGame && typeof d.byGame === "object") for (const [k, v] of Object.entries(d.byGame)) if (/^[a-z0-9-]{1,24}$/.test(k) && v && int(v.week) && int(v.lastWeek)) by[k] = { week: v.week, lastWeek: v.lastWeek };
      return { week: p.week, allTime: p.allTime, by };
    } catch { return null; }
  }
  /** Lays the stats file over the board counts: totals come from it (every wallet once, Daily Questions included), and each
   *  game's week count too; staked / free stay from the boards (the file has no split). Daily Questions has no board, so it
   *  is added here with no split. */
  function withStats(c, st) {
    if (!st) return c;
    const games = c.games.map((g) => (st.by[g.id] ? { ...g, week: Math.max(g.week, st.by[g.id].week) } : g));
    if (st.by.questions && !games.some((g) => g.id === "questions")) {
      games.unshift({ id: "questions", name: "Daily Questions", icon: "🎯", href: "index.html#play", readable: true, week: st.by.questions.week, staked: null, free: null, all: null });
    }
    return { ...c, games, totalAll: Math.max(c.totalAll, st.allTime), totalWeek: Math.max(c.totalWeek, st.week) };
  }
  /** A real Koinos address: base58, 25 bytes, first byte 0, and the last 4 bytes are the start of the double SHA-256 of the
   *  first 21 (so a mistyped address is caught before anything is looked up). */
  const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  async function isKoinosAddress(a) {
    if (typeof a !== "string" || !ADDR.test(a)) return false;
    let n = 0n; for (const c of a) { const i = B58.indexOf(c); if (i < 0) return false; n = n * 58n + BigInt(i); }
    const bytes = []; while (n > 0n) { bytes.unshift(Number(n & 0xffn)); n >>= 8n; }
    for (const c of a) { if (c === "1") bytes.unshift(0); else break; }
    if (bytes.length !== 25 || bytes[0] !== 0) return false;
    try {
      const sha = async (b) => new Uint8Array(await crypto.subtle.digest("SHA-256", b));
      const h = await sha(await sha(new Uint8Array(bytes.slice(0, 21))));
      return bytes.slice(21).every((x, i) => x === h[i]);
    } catch { return false; }
  }
  /** The wallet a typed name belongs to, from the shared names list (Knode Games name or @nickname; case, spaces and lookalike
   *  letters ignored), or "". Hidden names are never matched. */
  function findByName(query) {
    const K = window.KNames; if (!K || !K.db || !K.rules) return "";
    const q = String(query || "").trim().replace(/^@/, ""); if (!q) return "";
    const f = K.rules.fold(q), db = K.db();
    for (const group of [db.names, db.nicknames]) for (const [a, n] of Object.entries(group || {})) if (!(db.hidden && db.hidden[a]) && ADDR.test(a) && K.rules.fold(n) === f) return a;
    return "";
  }

  window.KPlayers = {
    load, isKoinosAddress, findByName, statsOf, countsOf, countText, levelOf, ADDR,
    statsFor: async (address) => statsOf(await load(), address),
    counts: async () => withStats(countsOf(await load()), await statsFile()),
  };
})();
