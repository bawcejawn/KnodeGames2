/* Block Golf: the game page. Read-only: it reads the Block Golf recorder's files (games-data/golf) and games.json,
 * and the connected wallet's address to show that player's card. It sends nothing and stores nothing. Everything is
 * built with textContent, never HTML. The scoring is golf-math.js, the same file the recorder runs. */
(() => {
  "use strict";
  const G = window.KGolf;
  if (!G || typeof document === "undefined" || !document.getElementById("card-rows")) return;
  const DATA = "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/games-data/golf/";
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (v == null) continue; if (k === "text") e.textContent = v; else e.setAttribute(k, v); }
    for (const c of kids) if (c != null) e.append(c);
    return e;
  };
  const isAddr = G.isAddr;
  const short = (a) => (isAddr(a) ? a.slice(0, 4) + "…" + a.slice(-4) : "–");
  // Player nicknames (D-078): names.js (KNames.of: the name with the short address), else the short address.
  const nameOf = (a) => (!isAddr(a) ? "–" : window.KNames && typeof window.KNames.of === "function" ? window.KNames.of(a) : short(a));
  // Block Golf's vault game id (on-chain registration, RULES.md "Never change casually").
  const GAME_ID = 6;
  const ord = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  const day = (t) => new Date(t).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const say = (t) => { $("status").textContent = t; $("status").hidden = !t; };
  async function fetchJson(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }
  const wName = (w) => `W${String(w).padStart(3, "0")}.json`;
  // What players call a week (D-063): weeks.js, "Week 4" = the week of Mon 16 Nov (vault week 4); Mon 9 Nov is the "Test week".
  const weekLabel = (w) => (window.KWeeks && typeof window.KWeeks.label === "function" ? window.KWeeks.label(w) : `Week ${w}`);

  let games = new Map();          // id → { name, href }
  let weeks = { this: null, last: null };
  let showing = "this";
  let club = null;
  let history = [];   // "Your record" (owner 5:07 PM, bots' "my record across all games"): every published Golf week, oldest first
  let readFailed = false;   // the last read of the week files failed (not a 404): the card says nothing about the course
  const me = () => (window.KWallet && isAddr(window.KWallet.address) ? window.KWallet.address : "");

  // The key in How it works: one row per score.
  function drawKey() {
    const rows = [["1st place (ties share)", 1], ["Top 5%", 2], ["Top 25%", 3], ["Top 65%", 4], ["Top 90%", 5], ["The rest, or played but scored nothing", 6], ["Didn't play that game", 7]];
    $("key-rows").replaceChildren(...rows.map(([what, s]) => el("tr", {}, el("td", { text: what }), el("td", { text: G.NAMES[s] }), el("td", { class: "num" }, mark(s)))));
  }
  function mark(s) { return el("span", { class: `gf-mark s${s}`, title: G.NAMES[s], text: String(s) }); }

  // IDEAS A1 "This hole needs you": a live hole with too few scorers says how many more it needs, and whether you're in.
  function needLine(h, wf) {
    const m = /fewer than (\d+) players scored/.exec(h.why || "");
    if (wf.final || !m || !Number.isInteger(h.field)) return h.why || "";
    const need = Number(m[1]), more = Math.max(1, need - h.field), who = me();
    const mine = !!who && Array.isArray(h.rows) && h.rows.some((r) => Array.isArray(r) && r[0] === who && r[2] === 1);   // [a, score, scored, ranked]
    return `${h.field} of ${need} players have scored: ${more === 1 ? "one more" : more + " more"} and this hole counts${mine ? " (you've scored)" : ""}`;
  }
  function gameCell(id, name) {
    if (id === G.CLUBHOUSE) return el("td", { class: "gf-game" }, el("a", { href: "#clubhouse", text: name || "Clubhouse" }));
    const g = games.get(id);
    const label = (g && g.name) || name || id;
    const href = g && typeof g.href === "string" && /^[a-z0-9-]+\.html(#[a-z0-9/-]*)?$/.test(g.href) ? g.href : null;
    return el("td", { class: "gf-game" }, href ? el("a", { href, text: label }) : label);
  }

  /** The card to show: the player's, else (no wallet) the leader's. A player with no card plays every hole as a lost ball. */
  function pick(wf, who) {
    if (!wf) return { card: null, whose: "none" };
    const mine = who ? wf.cards.find((c) => c.a === who) : null;
    if (mine) return { card: mine, whose: "me" };
    if (who) return { card: null, whose: "me-empty" };
    return { card: wf.cards[0] || null, whose: "leader" };
  }

  function drawCard() {
    const wf = weeks[showing];
    // The practice note follows the week on screen (Repo Lens B13-B6).
    const who = me();
    $("wk-last").hidden = !weeks.last;
    $("wk-this").setAttribute("aria-pressed", String(showing === "this"));
    $("wk-last").setAttribute("aria-pressed", String(showing === "last"));
    const body = $("card-rows");
    if (!wf) {
      // RL6 #237: after a failed read the page can't tell whether the course is open, so it claims nothing (a dash).
      body.replaceChildren(el("tr", {}, el("td", { colspan: "5", text: readFailed ? "–" : "No Block Golf week here yet. The course opens with the first week its games are live." })));
      $("card-sub").textContent = "–";
      $("par-total").textContent = "–"; $("strokes-total").textContent = "–"; $("mull-note").textContent = "";
      setTotal(null, readFailed ? "failed" : "none");
      return;
    }
    const { card, whose } = pick(wf, who);
    const live = wf.holes.filter((h) => h.status !== "skipped");
    // Bug 1 (owner bots, 2 Dec): a live hole with too few scorers isn't on anyone's card yet, so it must not read
    // "Didn't play · Lost ball". A hole counts when it is on the cards (every card has every counted hole); with no
    // cards yet, a live hole counts unless the recorder gave a reason it doesn't.
    const onCards = new Set(wf.cards.flatMap((c) => c.holes.map((x) => x[0])));
    const counts = (h) => h.status !== "skipped" && (wf.cards.length ? onCards.has(h.id) : !h.why);
    const scoring = live.filter(counts);
    const counted = scoring.length >= 2 ? scoring.length - 1 : 0;
    const state = wf.final ? "final" : Date.now() >= wf.end ? "results being checked" : "in play";
    // D-1081 / UI Hub rule 3: numbers first, words short. "Free play" and "after the mulligan" live in the Rules fold.
    $("card-sub").textContent = `${weekLabel(wf.week)} · ${state} · ${live.length} holes${scoring.length < live.length ? ` (${scoring.length} counting)` : ""} · par ${G.PAR * counted}`
      + (whose === "leader" ? " · the leader's card" : "");
    const byHole = new Map(card ? card.holes.map((x) => [x[0], x]) : []);
    let n = 0;
    body.replaceChildren(...wf.holes.map((h) => {
      if (h.status === "skipped") {
        return el("tr", { class: "gf-off" }, el("td", { class: "gf-hole", text: "–" }), gameCell(h.id, h.name),
          el("td", { class: "hide-sm", text: "" }), el("td", { class: "num", text: "–" }),
          el("td", { class: "num" }, el("span", { class: "gf-tag", text: "Skipped" }), el("span", { class: "gf-name", text: h.why || "" })));
      }
      n++;
      if (!counts(h)) {
        const game = gameCell(h.id, h.name);
        return el("tr", { class: "gf-off" }, el("td", { class: "gf-hole", text: String(n) }), game,
          el("td", { class: "hide-sm gf-place", text: "–" }), el("td", { class: "num", text: "–" }),
          el("td", { class: "num" }, el("span", { class: "gf-tag", text: wf.final ? "Not counted" : "Not counted yet" }), el("span", { class: "gf-name", text: needLine(h, wf) })));
      }
      const x = byHole.get(h.id);
      const s = x ? x[1] : G.LOST;
      const dropped = card && card.mulligan === h.id;
      const placeText = h.id === G.CLUBHOUSE ? (x && x[2] ? `${x[2]} feature${x[2] === 1 ? "" : "s"}` : card || whose === "me-empty" ? "No features yet" : "–")
        : x && x[2] ? `${ord(x[2])} of ${x[3]}` : card || whose === "me-empty" ? "Didn't play" : "–";
      const scoreCell = card || whose === "me-empty"
        ? el("td", { class: "num" }, mark(s), el("span", { class: "gf-name", text: dropped ? `${G.NAMES[s]} · mulligan` : G.NAMES[s] }))
        : el("td", { class: "num", text: "–" });
      const game = gameCell(h.id, h.name);
      if (h.status === "live") game.append(el("span", { class: "gf-tag live", text: wf.final ? "" : "so far" }));
      return el("tr", { class: dropped ? "gf-dropped" : null }, el("td", { class: "gf-hole", text: String(n) }), game,
        el("td", { class: "hide-sm gf-place", text: placeText }), el("td", { class: "num", text: String(G.PAR) }), scoreCell);
    }));
    $("par-total").textContent = card ? String(card.par) : counted ? String(G.PAR * counted) : "–";
    $("strokes-total").textContent = card ? String(card.strokes) : whose === "me-empty" && counted ? String(G.LOST * counted) : "–";
    $("mull-note").textContent = card ? `(mulligan: ${games.get(card.mulligan)?.name || card.mulligan})` : "";
    setTotal(card, whose, wf);
    const share = $("share");
    share.disabled = !(card && whose === "me");
  }

  function setTotal(card, whose, wf) {
    const b = $("total-par");
    b.className = "";
    if (!card) {
      b.textContent = "–";
      $("total-label").textContent = "Your week";
      $("total-line").textContent = whose === "me-empty" ? "No holes played yet this week" : whose === "none" ? "The course isn't open yet" : whose === "failed" ? "–" : "Connect a wallet to see your card";
      return;
    }
    b.textContent = G.toParText(card.toPar);
    if (card.toPar < 0) b.className = "under"; else if (card.toPar > 0) b.className = "over";
    $("total-label").textContent = whose === "leader" ? "This week's leader" : showing === "last" ? "Your last week" : "Your week";
    $("total-line").textContent = `${card.strokes} on par ${card.par} · ${card.pts} pts · ${ord(card.place)} of ${wf.cards.length}${whose === "leader" ? ` · ${nameOf(card.a)}` : ""}`;
  }

  // "Your move" (D-1081, UI Hub rule 2): one sentence and one primary button. A guest is sent to the games list;
  // a wallet sees its round in one line and the next hole it can still play.
  // The holes this wallet played: the ones on its card, plus a live hole not counted yet whose rows list it (bug 1).
  function playedBy(wf, card, who) {
    const out = new Set(card ? card.holes.filter((x) => x[2] !== null).map((x) => x[0]) : []);
    for (const h of wf.holes) if (Array.isArray(h.rows) && h.rows.some((r) => Array.isArray(r) && r[0] === who)) out.add(h.id);
    return out;
  }

  function drawNext() {
    const wf = weeks.this, who = me(), t = $("next-t"), btn = $("next-btn");
    const go = (text, label, href) => { t.textContent = text; btn.textContent = label; btn.setAttribute("href", href); };
    if (wf && wf.final) {
      // RL6 (#284): a final week is closed; a player who played sees how the round ended, not "No round yet"
      const mine = who ? wf.cards.find((c) => c.a === who) : null;
      if (mine) return go(`${weekLabel(wf.week)} is final: you finished ${G.toParText(mine.toPar)}, place ${mine.place} of ${wf.cards.length}.`, "See the leaderboard", "index.html#leaderboard/golf");
      return go("This week's course is closed. The new week's scorecards appear within the hour.", "See the leaderboard", "index.html#leaderboard/golf");
    }
    if (!wf || !who) return go("No round yet: play any game this week to start one.", "Play a game", "games.html");
    const live = wf.holes.filter((h) => h.status !== "skipped");
    const card = wf.cards.find((c) => c.a === who);
    const played = playedBy(wf, card, who);
    const n = live.filter((h) => played.has(h.id)).length;
    const so = card ? ` · ${G.toParText(card.toPar)} so far` : "";
    const next = live.find((h) => h.id !== G.CLUBHOUSE && !played.has(h.id));
    if (!next) return go(`Your round: all ${live.length} holes played${so}.`, "See the leaderboard", "index.html#leaderboard/golf");
    const g = games.get(next.id);
    const href = g && typeof g.href === "string" && /^[a-z0-9-]+\.html(#[a-z0-9/-]*)?$/.test(g.href) ? g.href : "games.html";
    const name = (g && g.name) || next.name;
    go(`Your round: ${n} of ${live.length} holes played${so} · next: ${name}.`, `Play ${name}`, href);
  }

  function drawTodo() {
    const wf = weeks.this, who = me();
    const box = $("todo-box");
    if (!wf || !who || wf.final) { box.hidden = true; return; }
    const card = wf.cards.find((c) => c.a === who);
    const played = playedBy(wf, card, who);
    const todo = wf.holes.filter((h) => h.status !== "skipped" && !played.has(h.id));
    box.hidden = !todo.length;
    $("todo").replaceChildren(...todo.map((h) => {
      const g = games.get(h.id);
      if (h.id === G.CLUBHOUSE) return el("a", { href: "#clubhouse", text: "Earn Clubhouse features" });
      const href = g && typeof g.href === "string" && /^[a-z0-9-]+\.html(#[a-z0-9/-]*)?$/.test(g.href) ? g.href : "games.html";
      return el("a", { href, text: `Play ${(g && g.name) || h.name}` });
    }));
  }

  // The Clubhouse (golf-math.js CLUB_FEATURES): the features this wallet has earned (kept for good) and the ones still
  // to earn, from clubhouse.json. Shown only once the Clubhouse is on the course.
  function drawClub() {
    const box = $("clubhouse"), who = me(), wf = weeks.this;
    const on = !!(wf && wf.holes.some((h) => h.id === G.CLUBHOUSE));
    box.hidden = !on;
    if (!on) return;
    const mine = who && club && club.wallets && club.wallets[who] && typeof club.wallets[who] === "object" ? club.wallets[who] : {};
    const course = wf.holes.filter((h) => h.id !== G.CLUBHOUSE).map((h) => `play-${h.id}`);
    const all = [...Object.keys(G.CLUB_FEATURES), ...course];
    for (const f of Object.keys(mine)) if (G.isFeature(f) && !all.includes(f)) all.push(f);
    const nameOfF = (f) => G.featureName(f, f.startsWith("play-") ? games.get(f.slice(5))?.name : "");
    const n = Object.keys(mine).filter(G.isFeature).length;
    $("club-sub").textContent = !who ? "Connect a wallet to see your Clubhouse. Each feature you use is earned once and kept for good."
      : `${n} feature${n === 1 ? "" : "s"} earned: ${G.NAMES[G.clubStrokes(n)]} on the Clubhouse hole. Each one is kept for good; doing it again adds nothing.`;
    $("club-list").replaceChildren(...all.map((f) => el("span", { class: mine[f] !== undefined ? "gf-club-on" : "gf-club-off", text: `${mine[f] !== undefined ? "✓" : "○"} ${nameOfF(f)}` })));
    // IDEAS A2: the easiest feature this wallet hasn't earned yet, with where to do it. Free, quick ones first; a
    // feature with no page to send a player to (a reward to claim) is never suggested; nothing on a final week.
    const nx = who && !wf.final ? clubNext(mine, course) : null, line = $("club-next");
    line.hidden = !nx;
    if (nx) line.replaceChildren("Next easy feature: ", el("a", { href: nx.href, text: nx.text }), nx.note ? ` (${nx.note})` : "");
  }
  // Easiest first. play-<game>: this week's course games, free, about a minute each.
  const CLUB_EASY = [
    ["name", "names.html", "Get an @name", "about a minute"],
    ["blockx-3-days", "blockx.html", "Make Block X picks on 3 days this week", "free"],
    ["all-games", "games.html", "Play every game on the course this week", "free"],
    ["staked", "stake.html", "Stake VHP in a Knode game", ""],
    ["two-games", "stake.html", "Stake in 2 games in one week", ""],
    ["move-stake", "stake.html", "Move stake between games", ""],
    ["swap", "swap.html", "Swap VHP for KOIN on the swap desk", ""],
    ["burn", "burn.html", "Burn KOIN for VHP", ""],
    ["producer-key", "run-node.html", "Register a producer key", ""],
    ["producer", "run-node.html", "Run a producer that signs a block", ""],
  ];
  function clubNext(mine, course) {
    for (const f of course) {
      const g = games.get(f.slice(5));
      if (mine[f] !== undefined || !g || typeof g.href !== "string" || !/^[a-z0-9-]+\.html(#[a-z0-9/-]*)?$/.test(g.href)) continue;
      return { href: g.href, text: `Play ${g.name}`, note: "free, about a minute" };
    }
    for (const [f, href, text, note] of CLUB_EASY) if (mine[f] === undefined) return { href, text, note };
    return null;
  }
  // Your record: per game, the weeks this wallet played it, its best counted place and where it stands this week; plus
  // its best Golf finish. From Golf's own week files (a few KB each), loaded after the first screen is drawn.
  function drawRecord() {
    const box = $("record"), who = me();
    const all = history.length ? history : [weeks.last, weeks.this].filter(Boolean);
    box.hidden = !who || !all.length;
    if (box.hidden) return;
    const per = new Map();   // id -> { name, played, best, bestWeek }
    let rounds = 0, bestFinish = null;
    for (const wf of all) {
      const card = wf.cards.find((c) => c.a === who);
      if (card) { rounds++; if (!bestFinish || card.place < bestFinish.place) bestFinish = { place: card.place, of: wf.cards.length, week: wf.week }; }
      for (const h of wf.holes) {
        if (h.id === G.CLUBHOUSE) continue;
        const r = per.get(h.id) || { name: games.get(h.id)?.name || h.name, played: 0, best: null, bestWeek: null };
        if (Array.isArray(h.rows) && h.rows.some((x) => Array.isArray(x) && x[0] === who)) r.played++;
        const x = card && card.holes.find((y) => y[0] === h.id);
        if (x && x[2] && (r.best === null || x[2] < r.best)) { r.best = x[2]; r.bestWeek = wf.week; }
        per.set(h.id, r);
      }
    }
    const now = weeks.this, mine = now && now.cards.find((c) => c.a === who);
    const thisWeek = (id) => {
      const h = now && now.holes.find((y) => y.id === id);
      if (!h || h.status === "skipped") return "–";
      const x = mine && mine.holes.find((y) => y[0] === id);
      if (x && x[2]) return `${ord(x[2])} of ${x[3]}`;
      return Array.isArray(h.rows) && h.rows.some((y) => Array.isArray(y) && y[0] === who) ? "Played, not counted yet" : "Not played yet";
    };
    $("record-sub").textContent = rounds
      ? `${rounds} Block Golf week${rounds === 1 ? "" : "s"} on the scorecard · best finish ${ord(bestFinish.place)} of ${bestFinish.of} (${weekLabel(bestFinish.week)}).`
      : "No Block Golf scorecard yet. Play any game this week to start one.";
    const rows = [...per.entries()].filter(([, r]) => r.played || r.best).sort((a, b) => b[1].played - a[1].played || a[1].name.localeCompare(b[1].name));
    $("record-rows").replaceChildren(...(rows.length ? rows.map(([id, r]) => el("tr", {}, gameCell(id, r.name), el("td", { class: "num", text: String(r.played) }),
      el("td", { class: "num", text: r.best ? `${ord(r.best)} (${weekLabel(r.bestWeek)})` : "–" }), el("td", { text: thisWeek(id) })))
      : [el("tr", {}, el("td", { colspan: "4", text: "No games played in Block Golf weeks yet." }))]));
  }

  // GAME-PAGE-STANDARD (M-607): the board lives on the Leaderboards page (index.html#leaderboard/golf), not here.
  function drawAll() {
    drawCard(); drawNext(); drawTodo(); drawClub(); drawRecord();
    // Repo Lens #R3-29: the "For the curious" row shows only when something inside it does (not for a guest, a final
    // week, or before the Clubhouse is on the course).
    $("curious").hidden = $("todo-box").hidden && $("clubhouse").hidden && $("record").hidden;
  }

  $("wk-this").addEventListener("click", () => { showing = "this"; drawCard(); });
  $("wk-last").addEventListener("click", () => { if (weeks.last) { showing = "last"; drawCard(); } });
  $("share").addEventListener("click", async () => {
    const wf = weeks[showing], card = wf && wf.cards.find((c) => c.a === me());
    if (!card) return;
    const text = G.shareText(card, weekLabel(wf.week)) + "\nhttps://knodegames.com/golf.html";
    const pre = $("share-text");
    pre.textContent = text; pre.hidden = false;
    try { await navigator.clipboard.writeText(text); $("share-note").textContent = "Copied. Paste it anywhere."; }
    catch { $("share-note").textContent = "Select the text below and copy it."; }
  });

  async function load() {
    drawKey();
    try {
      const gj = await fetchJson("games.json");
      for (const g of Array.isArray(gj.games) ? gj.games : []) if (g && typeof g.id === "string") games.set(g.id, { name: typeof g.name === "string" ? g.name : g.id, href: g.status === "live" ? g.href : null });
    } catch { /* names fall back to the recorder's */ }
    try {
      const idx = await fetchJson(DATA + "index.json");
      const list = Array.isArray(idx.weeks) ? idx.weeks.filter((w) => Number.isInteger(w) && w >= 0) : [];
      const last2 = list.slice(-2);
      const files = await Promise.all(last2.map((w) => fetchJson(DATA + wName(w)).catch(() => null)));
      const ok = files.filter((f) => f && f.v === 1 && Array.isArray(f.holes) && Array.isArray(f.cards));
      weeks.this = ok[ok.length - 1] || null;
      weeks.last = ok.length > 1 ? ok[ok.length - 2] : null;
      // Your record: the older weeks load after the first screen (small files; at most 12 weeks).
      const older = list.slice(-12, -2);
      Promise.all(older.map((w) => fetchJson(DATA + wName(w)).catch(() => null))).then((more) => {
        history = [...more, ...ok].filter((f) => f && f.v === 1 && Array.isArray(f.holes) && Array.isArray(f.cards));
        drawRecord(); $("curious").hidden = $("todo-box").hidden && $("clubhouse").hidden && $("record").hidden;
      });
      club = await fetchJson(DATA + "clubhouse.json").catch(() => null);
      say(weeks.this ? "" : "No Block Golf week yet.");
      readFailed = false;
      if (window.KDataNote) window.KDataNote.set($("card-box"), true);
    } catch (e) {
      // UI Hub: a failed read says so and tries again; "not published yet" (404) keeps the course-opening line
      if (window.KDataNote && window.KDataNote.failed(e)) { readFailed = true; say(""); window.KDataNote.set($("card-box"), false, load); }
      else say("The first Block Golf scorecards appear within an hour of the course opening. Until then, play the games: every one of them is a hole.");
    }
    drawAll();
  }

  if (window.KWallet && window.KWallet.subscribe) window.KWallet.subscribe(drawAll);
  if (window.KNames && typeof window.KNames.onChange === "function") window.KNames.onChange(drawAll);
  // D-586: Block Golf is free to play, so no stake badge and nothing that invites staking. The stake panel is shown only
  // to a wallet that still has stake in Block Golf, so it can withdraw (game 6 is stopped on chain: the panel then
  // offers Withdraw only, never Stake or Move).
  if (window.KStake && typeof window.KStake.mount === "function" && typeof window.KStake.status === "function" && $("golf-stake")) {
    let mounted = false;
    const withdrawBox = async () => {
      const W = window.KStake.wallet && window.KStake.wallet(), who = W && W.address;
      if (mounted || !who || W.kind === "guest") return;
      try { const st = await window.KStake.status(GAME_ID, who); if (!mounted && st && st.amount > 0n) { mounted = true; window.KStake.mount($("golf-stake"), { game: GAME_ID }); } } catch { /* chain unreachable: try on the next wallet change */ }
    };
    if (window.KWallet && window.KWallet.subscribe) window.KWallet.subscribe(withdrawBox);
    withdrawBox();
  }
  setInterval(() => { if (!document.hidden) load(); }, 600000);
  load();
  // GAME-PAGE-STANDARD: a link to something inside a closed fold-out (Rules, the Clubhouse) opens that row and scrolls to it.
  document.addEventListener("click", (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    const t = a && document.getElementById(a.getAttribute("href").slice(1));
    const d = t && (t.tagName === "DETAILS" ? t : t.closest("details"));
    if (!d) return;
    e.preventDefault(); d.open = true; t.scrollIntoView({ block: "start" });
  });
})();
