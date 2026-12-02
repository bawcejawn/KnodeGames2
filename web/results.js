/* The Results page (index.html#results): one tab per game, past and present.
   "Daily Questions" is the question game's own results (drawn by app.js). Every other live game in games.json with
   `"results": true` and a drawing below gets its own tab: index.html#results/race and so on.
   Producer Race: every recorded week from the race recorder (race-data branch: index.json + W###.json), a day at a
   time, each race with its winner, top 3, how the picks went, the player's own pick and points, and the full standings.
   Who Signs Block X (R-BX-12): every recorded week from the Block X recorder (games-data branch: blockx/index.json +
   blockx/W###.json), a day at a time, each target block with its signer, how the picks went, the player's own pick and
   points, and void targets with their reason.
   "Only mine" and search look through the whole week.
   Read-only: no transaction, no storage, everything built with textContent. */
(() => {
  "use strict";
  // What players call a week (weeks.js, D-063): the week of Mon 16 Nov is "Week 4", the week of Mon 9 Nov the "Test week"; earlier weeks show their date.
  const WL = (w) => (window.KWeeks ? window.KWeeks.label(w) : `Week ${Number(w) + 1}`);
  const WS = (w) => (window.KWeeks ? window.KWeeks.short(w) : String(Number(w) + 1));
  const host = document.getElementById("res-games");
  const M = window.KRaceMath;
  if (!host || !M) return;
  const W = window.KWallet;
  // The Producer Race's other lengths (1-hour, 2-hour, daily, weekly) and points per place are live from M.TYPES_ON_WEEK (vault week 5):
  // never hard-coded to a date, and never before it.
  const typesOnFor = (w) => M.TYPES_ON_WEEK !== null && w >= M.TYPES_ON_WEEK;
  const typesLive = () => typesOnFor(M.weekOf(Date.now()));
  // Owner, 23 Nov (M-375): new points and weekly caps from M.POINTS_V3_FROM_WEEK (vault week 6, Sun 29 Nov 2026 7 PM ET).
  const v3 = () => M.weekOf(Date.now()) >= M.POINTS_V3_FROM_WEEK;
  const PTS_TEXT_D173 = "Points are per place, by race: 1st / 2nd / 3rd score 3 / 2 / 1 in a 1-hour or 2-hour race, 4 / 2 / 1 in a 6-hour race, 6 / 3 / 2 in a daily race and 12 / 6 / 4 in the weekly race. A 2nd or 3rd place scores only if that producer signed at least one block.";
  const PTS_TEXT_V3 = "Points are per place, by race: a 1-hour race scores 2 for 1st only (at most 24 wins a week count), a 2-hour race 2 / 1 for 1st / 2nd (at most 60 points a week count), a 6-hour race 3 / 2 / 1, a daily race 6 / 3 / 2 and the weekly race 12 / 6 / 4. A 2nd or 3rd place scores only if that producer signed at least one block.";
  /** The how-to-play text on the home page: the old words until week 5, the new ones from it. */
  function rulesText() {
    if (!typesLive()) return;
    const set = (id, t) => { const n = document.getElementById(id); if (n) n.textContent = t; };
    set("rt-free-pts", v3() ? "Points are per place: 12 / 6 / 4 in the weekly race, 6 / 3 / 2 daily, 3 / 2 / 1 in the 6-hour race, 2 / 1 in a 2-hour race (at most 60 a week) and 2 for a 1-hour win (at most 24 wins a week)."
      : "Points are per place: 1st, 2nd and 3rd score (12 / 6 / 4 in the weekly race, 6 / 3 / 2 daily, 4 / 2 / 1 in the 6-hour race, 3 / 2 / 1 in a 1-hour or 2-hour race).");
    set("rt-open", "Races of five lengths run side by side: 1-hour, 2-hour, 6-hour (00:00, 06:00, 12:00 and 18:00 UTC), daily and weekly (Sunday's races are for fun: they count on All time, not the week)");
    set("rt-watch-pts", v3() ? PTS_TEXT_V3 : PTS_TEXT_D173);
    set("rt-short-pts", v3() ? "Pick the producer you think finishes 1st: a win scores in every race, 2nd and 3rd score in the longer races, and the points depend on the race length."
      : "Pick the producer you think finishes 1st, 2nd or 3rd: each place scores, and the points depend on the race length.");
    set("rt-step2", "A race lasts 1 hour, 2 hours, 6 hours, a day or a week; the Ruler places the producers 1st, 2nd and 3rd.");
    set("rt-soon-h", "More races: live now");
    const p = document.getElementById("rt-soon-2"); if (p) p.textContent = v3() ? PTS_TEXT_V3 : PTS_TEXT_D173;
    const one = document.getElementById("rt-soon-1"); if (one) one.textContent = "Five race lengths, one board. 1-hour, 2-hour, 6-hour, daily and weekly races run side by side, and points from every length add up on the same Producer Race board. Pick any length within your daily Mana.";
    const three = document.getElementById("rt-soon-3"); if (three) three.hidden = true;
    document.querySelectorAll("#race-types-soon").forEach((n) => n.classList.remove("rules-soon"));
  }
  rulesText();
  const RAW = "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/";
  const EXPLORER = "https://koinosscan.com/address/";
  const NAMES = { "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr": "Knode Games pool", "1FKTpXBhhHEbu5vVchM8UsVbAvPArJsRmR": "Knode Games Swap" };
  const ADDR = /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/;
  const $ = (id) => document.getElementById(id);
  const me = () => (W && W.address) || "";
  // Producer names (names.js): "Name · 1Abc12…wxyz", or the short address.
  const nameOf = (a) => (window.KNames && typeof a === "string" ? window.KNames.of(a) : NAMES[a] || (typeof a === "string" ? a.slice(0, 5) + "…" + a.slice(-4) : ""));
  const fmt = (n, d = 0) => (typeof n === "number" && isFinite(n) ? n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–");
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const utcTime = (t) => new Date(t).toISOString().slice(11, 16) + " UTC";
  const utcDay = (t) => new Date(t).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v == null) continue; if (k === "text") e.textContent = v; else e.setAttribute(k, v); }
    for (const c of kids) if (c != null && c !== false) e.append(c);
    return e;
  }
  async function fetchJson(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }
  const link = (a) => (ADDR.test(a) ? el("a", { href: EXPLORER + a, target: "_blank", rel: "noopener noreferrer", class: "mono", text: nameOf(a) }) : el("span", { text: "–" }));

  // ───────────────── Producer Race ─────────────────
  const race = {
    weeks: null, files: new Map(), ruler: new Map(), rulerFrom: null, rulerFailed: new Set(), rtried: new Set(), week: null, day: null, mine: false, q: "",
    // type: the race length shown. 0 = the 6-hour races (the default: only W and R are needed), 1 to 4 = one length,
    // null = "All". Speed (M-906): a length's files are asked for only when it is opened (need()).
    tfiles: new Map(), truler: new Map(), tfailed: new Set(), ttried: new Set(), trtried: new Set(), tprom: new Map(), pending: new Set(), type: 0,
    async open(box) {
      this.box = box;
      if (!this.weeks) {
        box.replaceChildren(el("p", { class: "muted", text: "Loading race results…" }));
        try {
          const ix = await fetchJson(RAW + "race-data/index.json");
          this.weeks = (ix && Array.isArray(ix.weeks) ? ix.weeks : []).filter((w) => Number.isInteger(w) && w >= 0 && w < 10000).sort((a, b) => b - a);
        } catch { box.replaceChildren(el("p", { class: "muted", text: "Couldn't load race results right now. Try again in a moment." })); return; }
      }
      if (!this.weeks.length) { box.replaceChildren(el("div", { class: "empty", text: "No races recorded yet." })); return; }
      if (this.week == null || !this.weeks.includes(this.week)) this.week = this.weeks[0];
      // First open: the race length the player last used on the Race page (Race's "pr-type": "0" 6-hour, "1" 1-hour,
      // "2" 2-hour, "3" daily, "4" weekly; missing or anything else = 6-hour). Read only: this page never writes it.
      if (!this.typeRead) {
        this.typeRead = true;
        try { const v = Number(localStorage.getItem("pr-type")); if ([0, 1, 2, 3, 4].includes(v)) this.type = v; } catch { /* per-viewer convenience only */ }
      }
      await this.load(this.week);
      this.need(this.week, this.type);   // the shown length's files, if it isn't the 6-hour races; then the first draw
      this.draw();
    },
    /** The week's 6-hour races and their Ruler file (W and R). Other lengths load only when opened (need()). */
    async load(w) {
      if (this.files.has(w) && this.rtried.has(w)) return;
      // The two files are asked for at once (Speed PR 3: one wait on a slow phone, not two); handled as before.
      const wp = this.files.has(w) ? null : fetchJson(RAW + `race-data/W${String(w).padStart(3, "0")}.json`);
      const rp = fetchJson(RAW + `race-data/R${String(w).padStart(3, "0")}.json`);
      rp.catch(() => {}); if (wp) wp.catch(() => {});   // each is awaited and handled below; this only stops an early "unhandled" warning
      if (wp) try {
        const f = await wp;
        if (f && f.v === 1 && f.week === w && Array.isArray(f.races)) this.files.set(w, f);
      } catch { /* drawn as "couldn't load" */ }
      this.rtried.add(w);
      // The VHP ruler's cards for this week (R<week>.json), for the Void marks. Missing or off = no marks, never an error.
      try {
        const j = await rp;
        if (j && j.v === 1 && j.week === w && Array.isArray(j.races)) { this.rulerFailed.delete(w); if (Number.isInteger(j.rulerFrom)) this.rulerFrom = j.rulerFrom; if (j.mode !== "off") this.ruler.set(w, j); }
      } catch (e) { if (String(e && e.message) !== "404") { this.rulerFailed.add(w); this.rtried.delete(w); } /* 404: no ruler file this week */ }
    },
    /** Speed (M-906): the files a race length needs, asked for only when that length is opened. The 6-hour races need
     *  W and R (loaded first) plus T (the typed races, shared by every length, ~60 KB on the wire) after the first draw,
     *  so the length tabs show when the week has typed races. One length adds R-<t>; "All" adds R-1 to R-4. The big
     *  files are the R-<t> ones (R-1 can be 1.7 MB). Each file once a week; while a length's files load the band says
     *  so, then the page draws again. Same files, same checks, same results. */
    need(w, t) {
      if (!typesOnFor(w)) return;
      const ts = t === 0 ? [] : t == null ? [1, 2, 3, 4] : [t];
      if (this.tfiles.has(w) && ts.every((x) => this.trtried.has(`${w}:${x}`))) return;
      const key = `${w}:${t}`;
      if (this.pending.has(key)) return;
      this.pending.add(key);
      this.loadTyped(w, ts).catch(() => {}).finally(() => {
        this.pending.delete(key);
        if (this.week === w && this.box) this.draw();
      });
    },
    /** this.need()'s files for an ON week: T<www>.json (the typed races and picks, shared by the four lengths) and
     *  R<www>-<t>.json (the Ruler's places for length t). Nothing before the types' week. */
    async loadTyped(w, ts = [1, 2, 3, 4]) {
      if (!typesOnFor(w)) return;
      const p3 = String(w).padStart(3, "0");
      if (!this.tprom.has(w)) {
        this.ttried.add(w);
        this.tprom.set(w, (async () => {
          try {
            const f = await fetchJson(RAW + `race-data/T${p3}.json`);
            if (f && f.v === 1 && f.week === w && Array.isArray(f.races)) this.tfiles.set(w, f);
          } catch (e) { if (String(e && e.message) !== "404") { this.ttried.delete(w); this.tprom.delete(w); } /* 404: no typed races recorded yet */ }
        })());
      }
      await Promise.all([this.tprom.get(w), ...ts.map(async (t) => {
        const key = `${w}:${t}`;
        if (this.trtried.has(key)) return;
        this.trtried.add(key);
        try {
          // D-1065 (Option B): a split week's 1-hour results are two parts, R<www>-1.json (Mon-Wed UTC) and R<www>-5.json
          // (Thu-Sun UTC), read as one. A missing part 5 (404) is fine early in the week; any other failure retries.
          const ok = (x) => (x && x.v === 1 && x.week === w && Array.isArray(x.races) ? x : null);
          const part = async (n) => { try { return ok(await fetchJson(RAW + `race-data/R${p3}-${n}.json`)); } catch (e) { if (String(e && e.message) === "404") return null; throw e; } };
          const split = t === 1 && M.r1SplitOn(w);
          const j = split ? M.r1Join(await part(1), await part(M.R1_PART2)) : ok(await fetchJson(RAW + `race-data/R${p3}-${t}.json`));
          if (split && !j) throw new Error("404");
          if (j) { this.tfailed.delete(key); if (j.mode === "on" && j.shadow !== true) this.truler.set(key, j); }
        } catch (e) { if (String(e && e.message) !== "404") { this.tfailed.add(key); this.trtried.delete(key); } }
      })]);
    },
    /** Every race of the week the page can show: the 6-hour races, then the typed ones (each with its type, start and end). */
    racesOf(w) {
      const f = this.files.get(w), out = f ? f.races.map((r) => ({ ...r, type: 0 })) : [];
      const tf = this.tfiles.get(w);
      if (tf) for (const r of tf.races) {
        const p = r && Number.isInteger(r.type) && r.type >= 1 && r.type <= 4 ? M.parseTypedId(r.id) : null;
        if (!p || p.type !== r.type) continue;                                 // not a race of that type: skipped, never guessed
        const start = M.typedStart(p.type, p.index);
        if (M.weekOf(start) !== w) continue;
        out.push({ ...r, start, end: start + M.TYPES[p.type].len });
      }
      return out;
    },
    /** One race's facts, from the recorder's file. */
    facts(r) {
      const now = Date.now(), res = r.result;
      const type = r.type || 0, typed = type > 0;
      const KV = window.KRulerVoid, rf = typed ? this.truler.get(`${this.week}:${type}`) : this.ruler.get(this.week), re = rf && rf.races.find((e) => e && e.id === r.id);
      // Repo Lens #G-28 G28-1: in a week the ruler is ON for, the board pays the ruler's 1st / 2nd / 3rd, so this page does too.
      // Repo Lens #G-45 G45-1: a week whose ruler file failed to load, or that a ruler file says is ON but whose own file
      // isn't in: "Checking", never the handicap result.
      // The typed races (option A) are scored by the Ruler only: no Ruler file for the type yet means "Checking", never a handicap result.
      const RO = KV && KV.ruledOutcome ? (rf ? KV.ruledOutcome(re, rf) : typed ? { pending: true } : this.rulerFailed.has(this.week) || (Number.isInteger(this.rulerFrom) && this.week >= this.rulerFrom) ? { pending: true } : null) : null;
      let status = now < r.start ? "up" : now < r.end ? "live" : !res ? "checking" : res.missed ? "missed" : res.final ? "final" : "checking";
      if (status === "final" && RO && RO.pending) status = "ruler";
      const ruled = status === "final" && !!RO && !RO.pending;
      const st = status !== "final" ? [] : ruled ? RO.standings : Array.isArray(res.standings) ? res.standings : [];
      const picks = status === "final" && Array.isArray(res.picks) ? res.picks : [];
      const wins = ruled ? (RO.first ? [RO.first] : []) : M.winners(st), show = ruled ? RO.shows : M.shows(st);
      const isWin = ruled ? (p) => KV.ruledPick(RO, p[1]).win : (p) => p[3] === 1;
      const isShow = ruled ? (p) => KV.ruledPick(RO, p[1]).show : (p) => !isWin(p) && (p.length > 5 ? p[5] === 1 : show.includes(p[1]));
      const my = me() ? picks.find((p) => p[0] === me()) : null;
      const V = KV ? window.KRulerVoid.rulerVoids(re, rf) : { has: false, shadow: false, wholeVoid: false, voids: [] };
      const mp = my ? M.pagePick(type, r.start, st, my[1], isWin(my), isShow(my)) : { label: "", pts: 0 };   // D-173: points per place once the types are on
      return { r, type, status, st, picks, wins, show, isWin, isShow, my, V, ruled, myPts: mp.pts, myLabel: mp.label };
    },
    draw() {
      const f = this.files.get(this.week), box = this.box, tf = this.tfiles.get(this.week);
      const weekStart = M.weekStart(this.week), now = Date.now();
      const everything = (f ? this.racesOf(this.week) : []).map((r) => this.facts(r)).filter((x) => x.status !== "up");
      const hasTyped = everything.some((x) => x.type > 0);
      // A length with no races this week (its files are in) falls back to the 6-hour races.
      if (this.type !== 0 && !this.pending.has(`${this.week}:${this.type}`) && (this.type == null || this.trtried.has(`${this.week}:${this.type}`)) && this.tfiles.has(this.week)
        && !everything.some((x) => (this.type == null ? x.type > 0 : x.type === this.type))) this.type = 0;
      const all = this.type == null ? everything : everything.filter((x) => x.type === this.type);
      const dayOf = (x) => Math.floor((x.r.start - weekStart) / M.DAY);
      const ended = all.filter((x) => x.status !== "live");
      if (this.day == null || !all.some((x) => dayOf(x) === this.day)) this.day = ended.length ? dayOf(ended.reduce((m, x) => (x.r.start > m.r.start ? x : m))) : 0;

      // Band: title, the player's week, weeks and days.
      // D-129 (Repo Lens #B-7 B7-4): Sunday fun races count for no week, so they are left out of "pts this week".
      const mineAll = all.filter((x) => x.my && !M.restRace(x.r.start));
      const score = me() ? el("p", { class: "rband-score" }, el("b", { text: fmt(mineAll.reduce((s, x) => s + x.myPts, 0)) }), ` pts this week · ${mineAll.length} pick${mineAll.length === 1 ? "" : "s"}`)
        : el("p", { class: "rband-score", text: `${ended.filter((x) => x.status === "final").length} races final this week` });
      const weeks = el("div", { class: "rweeks", role: "group", "aria-label": "Week" }, ...this.weeks.map((w) => {
        const b = el("button", { type: "button", "aria-pressed": String(w === this.week), text: w === M.weekOf(now) ? `This week (${WS(w)})` : `${WL(w)}` });
        b.addEventListener("click", async () => { this.week = w; this.day = null; await this.load(w); this.need(w, this.type); this.draw(); });
        return b;
      }));
      const days = el("div", { class: "rdays", role: "group", "aria-label": "Day" }, ...DAYS.map((d, i) => {
        const has = all.some((x) => dayOf(x) === i);
        const b = el("button", { type: "button", "aria-pressed": String(i === this.day && !this.mine && !this.q), text: d });
        if (!has) b.disabled = true;
        b.addEventListener("click", () => { this.day = i; this.mine = false; this.q = ""; this.draw(); });
        return b;
      }));
      // The race lengths (only in a week that has typed races): all of them, or one length.
      const lengths = hasTyped ? el("div", { class: "rdays rtypes", role: "group", "aria-label": "Race length" }, ...[[null, "All"], ...[1, 2, 0, 3, 4].map((t) => [t, M.TYPES[t].name])].map(([t, label]) => {
        const b = el("button", { type: "button", "aria-pressed": String(this.type === t), text: label });
        b.addEventListener("click", () => { this.type = t; this.day = null; this.need(this.week, t); this.draw(); });
        return b;
      })) : null;
      const typing = this.type !== 0 && this.pending.has(`${this.week}:${this.type}`)
        ? el("p", { class: "muted rband-wait", text: this.type == null ? "Loading every race length…" : `Loading the ${M.TYPES[this.type].name} races…` }) : null;
      const band = el("div", { class: "rband" }, el("div", { class: "rband-top" }, el("h1", { text: "Race results" }), score), weeks, lengths, typing, days);

      // Tools: search the week, only mine.
      const search = el("input", { type: "search", "aria-label": "Find a producer or wallet", placeholder: "Find a producer or wallet", autocomplete: "off" });
      search.value = this.q;
      search.addEventListener("input", () => { this.q = search.value.trim(); this.drawList(); });
      const mineBtn = el("button", { type: "button", class: "rmine", "aria-pressed": String(this.mine), text: "Only mine" });
      mineBtn.hidden = !me();
      mineBtn.addEventListener("click", () => { this.mine = !this.mine; mineBtn.setAttribute("aria-pressed", String(this.mine)); this.drawList(); });
      const tools = el("div", { class: "rtools" }, el("label", { class: "rsearch" }, search), mineBtn);

      this.list = el("div", { class: "results rr-list" });
      this.all = all; this.dayOf = dayOf;
      box.replaceChildren(band, tools, f ? this.list : el("div", { class: "empty", text: "Couldn't load this week's races. Try again in a moment." }),
        typesOnFor(this.week) ? el("p", { class: "muted res-foot", text: this.week >= M.POINTS_V3_FROM_WEEK ? PTS_TEXT_V3 : PTS_TEXT_D173 }) : null,
        el("p", { class: "muted res-foot" }, "Results become final once their blocks are irreversible and two nodes agree. ", el("a", { href: "race.html", text: "Watch the live race" }), " · ", el("a", { href: "index.html#leaderboard/race", text: "Race leaderboard" }), ...(typesOnFor(this.week) ? [" · ", el("a", { href: "ruler.html", text: "How the Ruler works" })] : [])));
      if (f) this.drawList();
    },
    drawList() {
      const q = this.q.toLowerCase();
      const hit = (x) => !q || [x.r.id, ...x.st.slice(0, 3).map((s) => s.a), ...x.picks.map((p) => p[0]), ...x.picks.map((p) => p[1]), ...x.st.slice(0, 3).map((s) => nameOf(s.a))].some((t) => String(t).toLowerCase().includes(q));
      const filtered = this.mine || q ? this.all.filter((x) => (!this.mine || x.my) && hit(x)) : this.all.filter((x) => this.dayOf(x) === this.day);
      const rows = filtered.slice().sort((a, b) => b.r.start - a.r.start);
      this.list.replaceChildren(...(rows.length ? rows.map((x) => this.card(x))
        : [el("div", { class: "empty", text: this.mine ? "No picks of yours this week." : q ? "Nothing matches that search this week." : "No races finished on this day yet." })]));
    },
    card(x) {
      const { r, status } = x;
      const PILL = { live: "Live now", final: "Final", checking: "Checking", missed: "Not recorded", ruler: "Checking" };
      const head = el("div", { class: "rr-head" },
        el("h3", {}, x.type > 0 ? `${M.TYPES[x.type].name} race · ${utcDay(r.start)}${x.type >= 3 ? "" : `, ${utcTime(r.start)}`}` : `Race ${Math.floor((r.start % M.DAY) / M.RACE) + 1} · ${utcDay(r.start)}, ${utcTime(r.start)}`),
        el("span", { class: `rr-pill ${status}`, text: PILL[status] || status }));
      const body = [];
      if (x.type > 0 && M.restRace(r.start)) body.push(el("p", { class: "res-line muted", text: "Fun race: Sunday's races count for no week." }));
      if (status === "live") body.push(el("p", { class: "res-line" }, "This race is running now. ", el("a", { href: "race.html", text: "Watch it live" })));
      else if (status === "missed") body.push(el("p", { class: "res-line muted", text: "This race wasn't recorded, so it scores nobody." }));
      else if (status === "ruler") body.push(el("p", { class: "res-line muted", text: "Finished: waiting for the Ruler's 1st, 2nd and 3rd (usually 1 to 2 hours after the race). Picks score on them." }));
      else if (status === "checking") body.push(el("p", { class: "res-line muted", text: "Finished: the result is being checked against two nodes. It's final within a few hours." }));
      else {
        const MED = ["🥇", "🥈", "🥉"];
        body.push(el("ol", { class: "rr-podium" }, ...x.st.slice(0, 3).map((s, i) => el("li", {}, el("span", { class: "rr-med", text: MED[i] }), link(s.a), el("span", { class: "muted", text: x.ruled ? " (Ruler)" : ` ${fmt(s.steps, 1)} steps` })))));
        if (x.ruled && !x.st.length) body.push(el("p", { class: "res-line muted", text: "Every producer was void, so no pick in this race scores." }));
        const nW = x.picks.filter(x.isWin).length, nS = x.picks.filter(x.isShow).length;
        body.push(el("p", { class: "res-line rr-picks" }, x.picks.length ? `${x.picks.length} pick${x.picks.length === 1 ? "" : "s"}: ${nW} won, ${nS} showed` : "No picks on this race."));
        const V = x.V;
        if (V && V.has && (V.wholeVoid || V.voids.length)) {
          const trial = V.shadow ? el("span", { class: "void-chip", text: "Trial, counts for nothing" }) : null;
          body.push(el("p", { class: "res-line rr-void" }, trial, trial ? " " : null,
            V.wholeVoid ? "Void race: every producer was void, so no pick scores." : el("span", {}, el("span", { class: "void-chip", title: "Its VHP moved too much during this race, so it didn't count. Picks on it count as a loss.", text: "Void" }), " ", ...V.voids.flatMap((a, i) => [i ? ", " : null, link(a)]), " (not counted in the ruler's result)")));
        }
        if (x.my) {
          const outcome = x.myPts ? `${x.isWin(x.my) ? "won" : "showed"}${x.myLabel && x.myLabel !== "Win" && x.myLabel !== "Show" ? ` (${x.myLabel})` : ""} · +${x.myPts} pt${x.myPts === 1 ? "" : "s"}` : "missed · 0 pts";
          body.push(el("p", { class: `res-line rr-mine ${x.myPts ? "ok" : ""}` }, el("b", { text: "You: " }), link(x.my[1]), ` ${outcome}`));
        }
        body.push(el("details", { class: "res-how" }, el("summary", {}, "Full standings"),
          el("div", { class: "table-wrap" }, el("table", { class: "board rr-table" },
            el("thead", {}, el("tr", {}, el("th", { text: "#" }), el("th", { text: "Producer" }), el("th", { class: "num", text: "Steps" }), el("th", { class: "num", text: "Blocks" }))),
            el("tbody", {}, ...x.st.map((s, i) => el("tr", { class: x.my && x.my[1] === s.a ? "me" : null }, el("td", { text: String(i + 1) }), el("td", {}, link(s.a), x.V && x.V.voids.includes(s.a) ? el("span", { class: "void-chip", text: "Void" }) : null), el("td", { class: "num", text: x.ruled ? "–" : fmt(s.steps, 1) }), el("td", { class: "num", text: x.ruled ? "–" : fmt(s.blocks) }))))))));
      }
      return el("article", { class: `res rr res-st-${status === "final" ? (x.my ? (x.myPts ? "right" : "wrong") : "none") : "wait"}` }, head, ...body);
    },
  };

  // ───────────────── Who Signs Block X ─────────────────
  // Points are stored ×100 (a right pick scores 100–300: ×1 to ×3), as on blockx.html.
  const bxPts = (h) => fmt((Number(h) || 0) / 100, 2);
  const blockx = {
    weeks: null, files: new Map(), week: null, day: null, mine: false, q: "",
    async open(box) {
      this.box = box;
      if (!this.weeks) {
        box.replaceChildren(el("p", { class: "muted", text: "Loading Block X results…" }));
        try {
          const ix = await fetchJson(RAW + "games-data/blockx/index.json");
          this.weeks = (ix && Array.isArray(ix.weeks) ? ix.weeks : []).filter((w) => Number.isInteger(w) && w >= 0 && w < 10000).sort((a, b) => b - a);
        } catch { box.replaceChildren(el("p", { class: "muted", text: "Couldn't load Block X results right now. Try again in a moment." })); return; }
      }
      if (!this.weeks.length) { box.replaceChildren(el("div", { class: "empty", text: "No Block X targets recorded yet." })); return; }
      if (this.week == null || !this.weeks.includes(this.week)) this.week = this.weeks[0];
      await this.load(this.week);
      this.draw();
    },
    async load(w) {
      if (this.files.has(w)) return;
      try {
        const f = await fetchJson(RAW + `games-data/blockx/W${String(w).padStart(3, "0")}.json`);
        if (f && f.v === 1 && f.week === w && Array.isArray(f.targets)) this.files.set(w, f);
      } catch { /* drawn as "couldn't load" */ }
    },
    /** One target's facts, from the recorder's file: [player, producer, pick time, points ×100, staked]. */
    facts(t) {
      const picks = Array.isArray(t.picks) ? t.picks.filter((p) => Array.isArray(p) && ADDR.test(p[0]) && ADDR.test(p[1])) : [];
      const isVoid = typeof t.void === "string";
      const right = (p) => !isVoid && p[1] === t.signer && Number(p[3]) > 0;
      const my = me() ? picks.find((p) => p[0] === me()) : null;
      return { t, isVoid, picks, right, my, myPts: my && right(my) ? Number(my[3]) : 0, fun: M.restRace(t.time) };
    },
    draw() {
      const f = this.files.get(this.week), box = this.box, now = Date.now();
      const weekStart = f && Number.isFinite(f.start) ? f.start : 0;
      const all = f ? f.targets.filter((t) => t && Number.isInteger(t.height) && Number.isFinite(t.time)).map((t) => this.facts(t)) : [];
      const dayOf = (x) => Math.floor((x.t.time - weekStart) / M.DAY);
      if (this.day == null) { const last = all.reduce((m, x) => Math.max(m, dayOf(x)), -1); this.day = last >= 0 ? Math.min(6, last) : 0; }
      // D-129 (R-BX-23): Sunday targets are fun rounds and count for no week, so they are left out of "pts this week".
      const mineAll = all.filter((x) => x.my && !x.fun);
      const score = me() ? el("p", { class: "rband-score" }, el("b", { text: bxPts(mineAll.reduce((s, x) => s + x.myPts, 0)) }), ` pts this week · ${mineAll.length} pick${mineAll.length === 1 ? "" : "s"}`)
        : el("p", { class: "rband-score", text: `${all.filter((x) => !x.isVoid && !x.fun).length} targets scored this week` });
      const weeks = el("div", { class: "rweeks", role: "group", "aria-label": "Week" }, ...this.weeks.map((w) => {
        const b = el("button", { type: "button", "aria-pressed": String(w === this.week), text: w === M.weekOf(now) ? `This week (${WS(w)})` : `${WL(w)}` });
        b.addEventListener("click", async () => { this.week = w; this.day = null; await this.load(w); this.draw(); });
        return b;
      }));
      const days = el("div", { class: "rdays", role: "group", "aria-label": "Day" }, ...DAYS.map((d, i) => {
        const has = all.some((x) => dayOf(x) === i);
        const b = el("button", { type: "button", "aria-pressed": String(i === this.day && !this.mine && !this.q), text: d });
        if (!has) b.disabled = true;
        b.addEventListener("click", () => { this.day = i; this.mine = false; this.q = ""; this.draw(); });
        return b;
      }));
      const band = el("div", { class: "rband" }, el("div", { class: "rband-top" }, el("h1", { text: "Block X results" }), score), weeks, days);
      const search = el("input", { type: "search", "aria-label": "Find a producer or wallet", placeholder: "Find a producer or wallet", autocomplete: "off" });
      search.value = this.q;
      search.addEventListener("input", () => { this.q = search.value.trim(); this.drawList(); });
      const mineBtn = el("button", { type: "button", class: "rmine", "aria-pressed": String(this.mine), text: "Only mine" });
      mineBtn.hidden = !me();
      mineBtn.addEventListener("click", () => { this.mine = !this.mine; mineBtn.setAttribute("aria-pressed", String(this.mine)); this.drawList(); });
      const tools = el("div", { class: "rtools" }, el("label", { class: "rsearch" }, search), mineBtn);
      this.list = el("div", { class: "results rr-list" });
      this.all = all; this.dayOf = dayOf;
      box.replaceChildren(band, tools, f ? this.list : el("div", { class: "empty", text: "Couldn't load this week's targets. Try again in a moment." }),
        el("p", { class: "muted res-foot" }, "A target is recorded once its block is irreversible and two nodes agree; it is void (no points) when no handicap card can score it. ", el("a", { href: "blockx.html", text: "Pick the next blocks" }), " · ", el("a", { href: "index.html#leaderboard/blockx", text: "Block X leaderboard" })));
      if (f) this.drawList();
    },
    drawList() {
      const q = this.q.toLowerCase();
      const hit = (x) => !q || [String(x.t.height), x.t.signer, nameOf(x.t.signer), ...x.picks.map((p) => p[0]), ...x.picks.map((p) => p[1]), ...x.picks.map((p) => nameOf(p[1]))].some((v) => String(v || "").toLowerCase().includes(q));
      const filtered = this.mine || q ? this.all.filter((x) => (!this.mine || x.my) && hit(x)) : this.all.filter((x) => this.dayOf(x) === this.day);
      const rows = filtered.slice().sort((a, b) => b.t.time - a.t.time);
      this.list.replaceChildren(...(rows.length ? rows.map((x) => this.card(x))
        : [el("div", { class: "empty", text: this.mine ? "No picks of yours this week." : q ? "Nothing matches that search this week." : "No targets recorded on this day yet." })]));
    },
    card(x) {
      const { t } = x;
      const head = el("div", { class: "rr-head" },
        el("h3", {}, `Block ${fmt(t.height)} · ${utcDay(t.time)}, ${utcTime(t.time)}`),
        el("span", { class: `rr-pill ${x.isVoid ? "missed" : "final"}`, text: x.isVoid ? "Void" : x.fun ? "Fun round · not the week" : "Final" }));
      const body = [el("p", { class: "res-line" }, "Signed by ", link(t.signer))];
      if (x.isVoid) body.push(el("p", { class: "res-line muted", text: `Void, no points: ${String(t.void).slice(0, 200)}` }));
      else {
        const nR = x.picks.filter(x.right).length;
        body.push(el("p", { class: "res-line rr-picks", text: x.picks.length ? `${x.picks.length} pick${x.picks.length === 1 ? "" : "s"}: ${nR} right` : "No picks on this block." }));
      }
      if (x.my) {
        const outcome = x.isVoid ? "void · 0 pts" : x.right(x.my) ? `right · +${bxPts(x.my[3])} pts` : "missed · 0 pts";
        body.push(el("p", { class: `res-line rr-mine ${x.myPts ? "ok" : ""}` }, el("b", { text: "You: " }), link(x.my[1]), ` ${outcome}`));
      }
      if (x.picks.length) {
        const sorted = x.picks.slice().sort((a, b) => Number(b[3]) - Number(a[3]));
        body.push(el("details", { class: "res-how" }, el("summary", {}, "All picks"),
          el("div", { class: "table-wrap" }, el("table", { class: "board rr-table" },
            el("thead", {}, el("tr", {}, el("th", { text: "Player" }), el("th", { text: "Pick" }), el("th", { class: "num", text: "Points" }))),
            el("tbody", {}, ...sorted.map((p) => el("tr", { class: p[0] === me() ? "me" : null }, el("td", {}, link(p[0])), el("td", {}, link(p[1])), el("td", { class: "num", text: bxPts(x.right(p) ? p[3] : 0) }))))))));
      }
      return el("article", { class: `res rr res-st-${x.isVoid ? "wait" : x.my ? (x.myPts ? "right" : "wrong") : "none"}` }, head, ...body);
    },
  };

  // ───────────────── tabs ─────────────────
  // A drawing per game; a game shows here when games.json says `"results": true` and it has a drawing.
  // Producer Bracket: the week-by-week results live on the Bracket page until its first week is final.
  const bracket = {
    open(box) {
      box.replaceChildren(el("div", { class: "empty" },
        el("p", { text: "The Producer Bracket's weekly results (the champion, every round and your points) are on the Bracket page. They are listed here once its first week is final." }),
        el("p", {}, el("a", { class: "btn btn-primary", href: "bracket.html", text: "Open the Bracket" }))));
    },
  };
  // Last Node Standing: each day's race (the cuts and the winner) and your run are on its own page; until its drawing
  // here (week of Mon 30 Nov), the tab points there (owner's rule: every game in the games list, Results and Leaderboards).
  const lastnode = {
    open(box) {
      box.replaceChildren(el("div", { class: "empty" },
        el("p", { text: "Last Node Standing's results (each day's knockouts, the last node standing and your points) are on its own page for now. They are listed here soon." }),
        el("p", {}, el("a", { class: "btn btn-primary", href: "lastnode.html", text: "Open Last Node Standing" }))));
    },
  };
  // Fantasy Producers (Fantasy chat, M-1063): the last final week from the kit recorder's board file
  // (games-data/fantasy/board.json, v 1: lastWeek only; points in hundredths). Weeks are vault weeks, named as on
  // fantasy.html ("Week 5"). Two boards: Staked (wallets staked in Fantasy all week) and Free play. Display only:
  // no prize lines here (the Free play prize is off; staked rewards are on the Stake page).
  const fxPts = (h) => fmt((Number(h) || 0) / 100, 2);
  const fantasy = {
    file: null,
    async open(box) {
      this.box = box;
      if (!this.file) {
        box.replaceChildren(el("p", { class: "muted", text: "Loading Fantasy Producers results…" }));
        try {
          const b = await fetchJson(RAW + "games-data/fantasy/board.json");
          if (b && b.v === 1) this.file = b;
        } catch { /* drawn below */ }
        if (!this.file) { box.replaceChildren(el("p", { class: "muted", text: "Couldn't load Fantasy Producers results right now. Try again in a moment." })); return; }
      }
      this.draw();
    },
    draw() {
      const lw = this.file && this.file.lastWeek, box = this.box;
      const ok = lw && Number.isInteger(lw.week) && Array.isArray(lw.rows);
      if (!ok) { box.replaceChildren(el("div", { class: "empty", text: "No Fantasy Producers week is final yet." })); return; }
      const rows = lw.rows.filter((r) => r && ADDR.test(r.a) && Number.isInteger(r.place) && (r.board === "staked" || r.board === "free"));
      const mine = me() ? rows.find((r) => r.a === me()) : null;
      const title = `Week ${lw.week}`;
      const score = mine ? el("p", { class: "rband-score" }, el("b", { text: fxPts(mine.pts) }), ` pts · place ${fmt(mine.place)} on the ${mine.board === "staked" ? "Staked" : "Free play"} board`)
        : el("p", { class: "rband-score", text: `${fmt(rows.length)} team${rows.length === 1 ? "" : "s"} · ${title}` });
      const band = el("div", { class: "rband" }, el("div", { class: "rband-top" }, el("h1", { text: "Fantasy Producers results" }), score));
      const table = (kind, name) => {
        const list = rows.filter((r) => r.board === kind).sort((a, b) => a.place - b.place || (a.a < b.a ? -1 : 1));
        if (!list.length) return null;
        const shown = list.slice(0, 200);
        return el("article", { class: "res rr" },
          el("div", { class: "rr-head" }, el("h3", { text: `${name} board · ${title}` }), el("span", { class: `rr-pill ${lw.final ? "final" : "wait"}`, text: lw.final ? "Final" : "Not final" })),
          el("div", { class: "table-wrap" }, el("table", { class: "board rr-table" },
            el("thead", {}, el("tr", {}, el("th", { class: "num", text: "Place" }), el("th", { text: "Player" }), el("th", { class: "num", text: "Points" }), el("th", { class: "num", text: "Days" }))),
            el("tbody", {}, ...shown.map((r) => el("tr", { class: r.a === me() ? "me" : null }, el("td", { class: "num", text: fmt(r.place) }), el("td", {}, link(r.a)), el("td", { class: "num", text: fxPts(r.pts) }), el("td", { class: "num", text: fmt(r.counted) })))))),
          list.length > shown.length ? el("p", { class: "muted", text: `Top 200 of ${fmt(list.length)}; the full list is on the leaderboard.` }) : null);
      };
      const staked = table("staked", "Staked"), free = table("free", "Free play");
      box.replaceChildren(band, el("div", { class: "results rr-list" }, staked, free, !staked && !free ? el("div", { class: "empty", text: "No teams scored that week." }) : null),
        el("p", { class: "muted res-foot" }, "A week goes final from Monday 00:00 UTC, once two checks on two nodes agree. Points first; Days (play days your team scored) shows on wider screens. ", el("a", { href: "fantasy.html", text: "Draft your five" }), " · ", el("a", { href: "index.html#leaderboard/fantasy", text: "Fantasy Producers leaderboard" })));
    },
  };
  // Block Golf (M-436, M-446): each week's round from the Golf recorder (games-data branch: golf/index.json + golf/W###.json),
  // display only. A week is one round: the holes (one per game on the course) and every player's card (place, strokes,
  // to par, points). Free to play from vault week 5 (D-586): one board, no prizes.
  const toPar = (n) => (!Number.isFinite(n) ? "–" : n === 0 ? "E" : n > 0 ? `+${n}` : `−${-n}`);   // as golf-math.js toParText
  const golf = {
    weeks: null, files: new Map(), week: null,
    async open(box) {
      this.box = box;
      if (!this.weeks) {
        box.replaceChildren(el("p", { class: "muted", text: "Loading Block Golf results…" }));
        try {
          const ix = await fetchJson(RAW + "games-data/golf/index.json");
          this.weeks = (ix && Array.isArray(ix.weeks) ? ix.weeks : []).filter((w) => Number.isInteger(w) && w >= 0 && w < 10000).sort((a, b) => b - a);
        } catch { box.replaceChildren(el("p", { class: "muted", text: "Couldn't load Block Golf results right now. Try again in a moment." })); return; }
      }
      if (!this.weeks.length) { box.replaceChildren(el("div", { class: "empty", text: "No Block Golf rounds recorded yet." })); return; }
      if (this.week == null || !this.weeks.includes(this.week)) this.week = this.weeks[0];
      await this.load(this.week);
      this.draw();
    },
    async load(w) {
      if (this.files.has(w)) return;
      try {
        const f = await fetchJson(RAW + `games-data/golf/W${String(w).padStart(3, "0")}.json`);
        if (f && f.v === 1 && f.week === w && Array.isArray(f.holes) && Array.isArray(f.cards)) this.files.set(w, f);
      } catch { /* drawn as "couldn't load" */ }
    },
    draw() {
      const f = this.files.get(this.week), box = this.box, now = Date.now();
      const cards = f ? f.cards.filter((c) => c && ADDR.test(c.a) && Number.isInteger(c.place)).slice().sort((a, b) => a.place - b.place || (a.a < b.a ? -1 : 1)) : [];
      const mine = me() ? cards.find((c) => c.a === me()) : null;
      const kind = f ? (f.practice && this.week < 5 ? "Practice" : "Free play") : "";   // D-586: free from vault week 5
      const score = mine ? el("p", { class: "rband-score" }, el("b", { text: `${toPar(mine.toPar)} (${fmt(mine.strokes)})` }), ` · ${fmt(mine.pts)} pts · place ${fmt(mine.place)} of ${fmt(cards.length)}`)
        : el("p", { class: "rband-score", text: f ? `${fmt(cards.length)} scorecard${cards.length === 1 ? "" : "s"} · ${kind}` : "" });
      const weeks = el("div", { class: "rweeks", role: "group", "aria-label": "Week" }, ...this.weeks.map((w) => {
        const b = el("button", { type: "button", "aria-pressed": String(w === this.week), text: w === M.weekOf(now) ? `This week (${WS(w)})` : `${WL(w)}` });
        b.addEventListener("click", async () => { this.week = w; await this.load(w); this.draw(); });
        return b;
      }));
      const band = el("div", { class: "rband" }, el("div", { class: "rband-top" }, el("h1", { text: "Block Golf results" }), score), weeks);
      if (!f) { box.replaceChildren(band, el("div", { class: "empty", text: "Couldn't load this week's round. Try again in a moment." })); return; }
      const state = el("span", { class: `rr-pill ${f.final ? "final" : "wait"}`, text: f.final ? "Final" : "In play" });
      const winners = cards.filter((c) => c.place === 1);
      const holes = f.holes.filter((h) => h && typeof h.name === "string").map((h) => el("li", {}, `${h.name}: `, h.status === "skipped" ? el("span", { class: "muted", text: "skipped" }) : `${fmt(h.field)} player${h.field === 1 ? "" : "s"}${h.status === "final" ? "" : " so far"}`));
      const head = el("article", { class: "res rr" },
        el("div", { class: "rr-head" }, el("h3", { text: `${WL(this.week)} · ${kind}` }), state),
        winners.length ? el("p", { class: "res-line" }, winners.length === 1 ? "Leader: " : "Leaders: ", ...winners.flatMap((c, i) => [i ? ", " : "", link(c.a)]), ` · ${toPar(winners[0].toPar)}`) : el("p", { class: "res-line muted", text: "No scorecards this week (a card needs two holes played)." }),
        mine ? el("p", { class: "res-line rr-mine ok" }, el("b", { text: "You: " }), `place ${fmt(mine.place)} · ${toPar(mine.toPar)} · ${fmt(mine.strokes)} strokes · ${fmt(mine.pts)} pts`) : null,
        el("details", { class: "res-how" }, el("summary", {}, `The holes (${f.holes.length})`), el("ul", {}, ...holes)));
      const shown = cards.slice(0, 200);
      const table = cards.length ? el("div", { class: "table-wrap" }, el("table", { class: "board rr-table" },
        el("thead", {}, el("tr", {}, el("th", { class: "num", text: "Place" }), el("th", { text: "Player" }), el("th", { class: "num", text: "To par" }), el("th", { class: "num", text: "Strokes" }), el("th", { class: "num", text: "Points" }))),
        el("tbody", {}, ...shown.map((c) => el("tr", { class: c.a === me() ? "me" : null }, el("td", { class: "num", text: fmt(c.place) }), el("td", {}, link(c.a)), el("td", { class: "num", text: toPar(c.toPar) }), el("td", { class: "num", text: fmt(c.strokes) }), el("td", { class: "num", text: fmt(c.pts) })))))) : null;
      box.replaceChildren(band, el("div", { class: "results rr-list" }, head, table, cards.length > shown.length ? el("p", { class: "muted", text: `Top 200 of ${fmt(cards.length)}; the full list is on the leaderboard.` }) : null),
        el("p", { class: "muted res-foot" }, "Your place on each game's weekly board becomes your strokes on that hole; your worst hole is dropped. The lowest score tops the board. ", el("a", { href: "golf.html", text: "Your scorecard" }), " · ", el("a", { href: "index.html#leaderboard/golf", text: "Block Golf leaderboard" })));
    },
  };
  const ADAPTERS = { race, blockx, bracket, lastnode, golf, fantasy };
  let games = [{ id: "questions", name: "Daily Questions", href: "#play" }], current = "questions";
  const qPart = $("res-q"), gPart = $("res-g");

  function buttons() {
    host.replaceChildren(...games.map((g) => {
      // Icon from games.json (D-748), drawn as text and hidden from screen readers; the name stays the button label.
      const b = el("button", { type: "button", "aria-pressed": String(g.id === current), class: g.id !== "questions" && !g.ready ? "soon" : null },
        g.icon ? el("span", { class: "mi", "aria-hidden": "true", text: g.icon }) : null, g.name);
      b.addEventListener("click", () => { location.hash = g.id === "questions" ? "#results" : `#results/${g.id}`; });
      return b;
    }));
  }
  /** The three tabs (Questions | Leaderboard | Results) follow the chosen game: "Play" opens that game's page. */
  function tabs(g) {
    const nav = document.querySelector && document.querySelector("#view-results .qtabs"), first = nav && nav.querySelector('a[data-view="play"]');
    if (!first) return;
    const q = g.id === "questions";
    nav.setAttribute("aria-label", g.name);
    first.textContent = q ? "Questions" : "Play";
    first.setAttribute("href", q || !/^[a-z0-9-]+\.html(#[a-z0-9-]+)?$/.test(g.href || "") ? "#play" : g.href);
  }
  function show(id) {
    if (!games.some((g) => g.id === id)) id = "questions";
    current = id; buttons();
    qPart.hidden = id !== "questions"; gPart.hidden = id === "questions";
    const g = games.find((x) => x.id === id);
    tabs(g);
    if (id === "questions") return;
    if (!g.ready) {
      // No results drawing for this game yet: say so and point to its page, instead of hiding it.
      gPart.replaceChildren(el("div", { class: "empty" },
        el("p", { text: `${g.name}'s results are listed here once its first week is final. Until then, see its own page.` }),
        /^[a-z0-9-]+\.html(#[a-z0-9-]+)?$/.test(g.href || "") ? el("p", {}, el("a", { class: "btn btn-primary", href: g.href, text: `Open ${g.name}` })) : null));
      return;
    }
    ADAPTERS[id].open(gPart);
  }
  function route() { const [view, sub] = (location.hash || "").slice(1).split("/"); if (view === "results") show(sub || "questions"); }
  /** A game's icon from games.json (D-748): a short emoji, checked; "" when missing or not an emoji. */
  const iconOf = (g) => (g && typeof g.icon === "string" && g.icon.length >= 1 && g.icon.length <= 8 && !/[<>&"'A-Za-z0-9\s]/.test(g.icon) ? g.icon : "");
  async function load() {
    try {
      const list = (await fetchJson("games.json")).games;
      // Every live or preview game, in the games list's order; a game with no results drawing yet is greyed, not hidden.
      const extra = (Array.isArray(list) ? list : []).filter((g) => g && (g.status === "live" || g.status === "preview") && g.id !== "questions"
        && typeof g.id === "string" && /^[a-z0-9-]{1,24}$/.test(g.id) && typeof g.name === "string" && g.name.length <= 40)
        .map((g) => ({ id: g.id, name: g.name, icon: iconOf(g), href: typeof g.href === "string" ? g.href : "", ready: g.status === "live" && g.results === true && !!ADAPTERS[g.id] }));
      games = [{ ...games[0], icon: iconOf((Array.isArray(list) ? list : []).find((g) => g && g.id === "questions")) }, ...extra];
    } catch { /* only the question game */ }
    buttons(); route();
  }
  if (window.KNames) window.KNames.onChange(() => { const cg = games.find((g) => g.id === current); if (current !== "questions" && cg && cg.ready) ADAPTERS[current].open(gPart); });
  window.addEventListener("hashchange", route);
  if (W && W.subscribe) W.subscribe(() => { const a = ADAPTERS[current]; const cg = games.find((g) => g.id === current); if (current !== "questions" && cg && cg.ready && a && a.weeks) a.draw(); });
  load();
})();
