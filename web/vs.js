/* Knode Games VS (game 17, TEST): the page. Reads the kit's files from the games-data branch (vs/ folder) and sends picks through
 * the shared card (web/js/lib/send-picks.js). Every rule is in ./games/vs/math.js (the recorder uses the same file).
 *   inputs/W<w>.json  the week's rosters (write-once, public before picks open): data.rosters[<day start ms>] = { rows, sum, ... }
 *   W<w>.json         the week's results file (rounds, players)
 * A pick is ONE number: bit i = "producer i beats the pool node"; 0 = "Knode Games vs All". No pick changes (max_changes 0).
 * Lines and multipliers are never shown before picks lock: names only. */
import * as V from "./games/vs/math.js";
import * as SP from "./js/lib/send-picks.js";

const $ = (id) => document.getElementById(id);
if (typeof document !== "undefined" && $("days")) start();

function start() {
  "use strict";
  const lib = window.koilib || window.koinos || window;
  const ROOT = new URL("./", location.href);
  const DATA = "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/games-data/vs/";
  /** RL3 #292 (D-1094 "recent production before lock"): the Ruler's public producers file (#281, vhp-data p/producers.json).
   *  Only each producer's block count for the vault week is read: never a line, share or multiplier before lock. */
  const PRODUCERS = "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/vhp-data/p/producers.json";
  let STATS = null;   // Map address -> blocks this week, or null while the file isn't there (the card then says "this producer")
  const statsOf = (f) => {
    if (!f || typeof f !== "object" || !Array.isArray(f.producers)) return null;
    const m = new Map();
    for (const r of f.producers) if (r && isAddr(r.a) && Number.isSafeInteger(r.blocksWeek) && r.blocksWeek >= 0) m.set(r.a, r.blocksWeek);
    return m;
  };
  const statLine = (a) => (!STATS ? "this producer" : STATS.has(a) ? `${STATS.get(a)} block${STATS.get(a) === 1 ? "" : "s"} this week` : "No blocks this week");
  const RPC = ["https://koinos.armana.io", "https://api.koinosblocks.com"];
  const DAY = V.DAY, GAME = V.GAME;
  const GENESIS = window.KWeeks ? window.KWeeks.GENESIS_MS : 1792368000000, WEEK = 7 * DAY;
  const NAMES = { "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr": "Knode Games pool node" };
  const weekOf = (t) => Math.floor((t - GENESIS) / WEEK);
  const pad = (w) => String(w).padStart(3, "0");
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v == null) continue; if (k === "text") e.textContent = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); } for (const c of kids) e.append(c); return e; };
  const isAddr = V.isAddr;
  // D-1081: a card shows ONE name style: the @name or node name alone, else the short address (the full label is the tooltip)
  const cardName = (a) => (!isAddr(a) ? "–" : window.KNames && typeof window.KNames.name === "function" && window.KNames.name(a) ? window.KNames.name(a) : NAMES[a] || a.slice(0, 6) + "…" + a.slice(-4));
  const nameOf = (a) => (!isAddr(a) ? "–" : window.KNames && typeof window.KNames.of === "function" ? window.KNames.of(a) : NAMES[a] || a.slice(0, 5) + "…" + a.slice(-4));
  const say = (t) => { $("status").textContent = t; $("status").hidden = !t; };
  const dayLabel = (d) => new Date(d).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" }) + " (UTC)";
  async function fetchJson(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }

  let W = null, picks = null, provider = null;
  /** Rule 16 / F1: the Mana a send of n picks asks for, from the live batch numbers in game-data/deployment.json
   *  (fixed + n × per pick + margin; 6 picks ≈ 2.9 Mana), the same sum and words as Block X (#291). null: not measured. */
  let BATCH = null;
  const batchMana = (n) => {
    const raw = (v) => (typeof v === "string" && /^[0-9]{1,16}$/.test(v) ? Number(v) / 1e8 : null);
    if (!BATCH || !BATCH.b || typeof BATCH.b !== "object" || !BATCH.b.perOp || typeof BATCH.b.perOp !== "object") return null;
    const f = raw(BATCH.b.fixed), m = raw(BATCH.b.margin), p = raw(BATCH.b.perOp[BATCH.k]);
    return f === null || m === null || p === null ? null : f + n * p + m;
  };
  const whoPays = (n) => { const est = n > 1 ? batchMana(n) : null; return `${est !== null ? `About ${est.toFixed(1)} Mana. ` : ""}Free while today's free Mana lasts; after that your own Mana pays.`; };
  const me = () => (W && W.address) || null;
  const files = { rosters: new Map(), weeks: new Map() };
  const mine = new Map();           // day → { number: string | null, ok: bool }
  const draft = new Map();          // day → Set of ticked producers (dirty days only)

  /** The days that take picks now: picks open 2 days ahead and lock 5 minutes before the day starts. */
  function openDays(t) {
    const out = [];
    for (let d = Math.floor(t / DAY) * DAY + DAY; d - V.AHEAD <= t; d += DAY) if (V.opensAt(d) <= t && t < V.locksAt(d)) out.push(d);
    return out;
  }

  async function boot() {
    let dep = null, gd = null;
    try { dep = await fetchJson(new URL("picks-data/deployment.json", ROOT)); } catch { /* not live yet */ }
    try { gd = await fetchJson(new URL("game-data/deployment.json", ROOT)); } catch { /* defaults */ }
    const PICKS = dep && isAddr(dep.contract) ? dep.contract : null;
    BATCH = PICKS && gd && gd.sponsor && gd.sponsor.batch ? { b: gd.sponsor.batch, k: `${PICKS}:8ce33c6c` } : null;
    provider = new lib.Provider(RPC);
    W = window.KWallet || null;
    if (W && W.init && PICKS) W.init({ provider, chainId: gd && gd.chainId, payer: gd && gd.payer, sponsor: gd && gd.sponsor, onChange: () => refreshMine() });
    if (PICKS) {
      const abi = await fetchJson(new URL("contracts/picks/abi/picks.koilib.json", ROOT));
      picks = new lib.Contract({ id: PICKS, abi, provider });
    }
  }
  async function loadFiles() {
    const w0 = weekOf(Date.now());
    let readErr = null;
    await Promise.all([...[w0 - 1, w0, w0 + 1].filter((w) => w >= 0).map(async (w) => {
      const get = async (n) => { try { return await fetchJson(DATA + n); } catch (e) { readErr = readErr || e; return null; } };
      const [inp, wf] = await Promise.all([get(`inputs/W${w}.json`), get(`W${pad(w)}.json`)]);
      const rosters = inp && inp.week === w ? ((inp.data && inp.data.rosters) || inp.rosters) : null;
      if (rosters) for (const [d, r] of Object.entries(rosters)) if (V.checkRoster(r).ok) files.rosters.set(Number(d), r);
      if (wf && wf.week === w) files.weeks.set(w, wf);
    }), (async () => { try { STATS = statsOf(await fetchJson(PRODUCERS)); } catch { STATS = null; } })()]);
    // UI Hub: "Couldn't load" line when no week file could be read (a week not out yet is a 404, not a failure)
    if (window.KDataNote) window.KDataNote.set($("results-box"), !(files.weeks.size === 0 && window.KDataNote.failed(readErr)), () => loadFiles().then(render));
  }

  const READ_FAILED = "couldn't check your current pick";
  async function readPick(day) {
    const who = me();
    if (!who || !picks) throw new Error(READ_FAILED);
    let x; try { x = await picks.functions.get_pick({ game: GAME, round: String(Math.floor(day / DAY)), player: who }); } catch { throw new Error(READ_FAILED); }
    if (!x || typeof x !== "object") throw new Error(READ_FAILED);
    const pk = x.result && x.result.pick;
    return pk && pk.number !== undefined && pk.time !== undefined && Number(pk.time) > 0 ? String(pk.number) : null;
  }
  async function refreshMine() {
    mine.clear();
    if (me() && picks) for (const d of openDays(Date.now())) { try { mine.set(d, { number: await readPick(d), ok: true }); } catch { mine.set(d, { number: null, ok: false }); } }
    render();
  }

  const steps = new Map(), listOpen = new Set();   // card mode: the day's next matchup; which days have the list fold open
  const EMPTY_NOTE = "No producers on this day's list, so you can only pick Knode Games against all, and nothing scores.";   // date-free (Repo Lens 5 R5-13-2)
  function dayCard(d) {
    const roster = files.rosters.get(d);
    const box = el("div", { class: "vs-day" }, el("h3", { text: dayLabel(d) }));
    if (!roster) { box.append(el("p", { class: "note", text: "The producer list for this day isn't published yet." })); return box; }
    const have = mine.get(d);
    if (have && have.number !== null) {
      const set = V.decodePick(roster, have.number);
      box.append(el("p", { class: "vs-mine", text: set === null ? "You have a pick for this day." : set.size === 0 ? "Your pick: Knode Games beats every producer." : `Your pick: ${set.size} producer${set.size === 1 ? "" : "s"} beat Knode Games. No changes.` }));
      if (set && set.size) box.append(el("p", { class: "note", text: [...set].map(nameOf).join(", ") }));
      return box;
    }
    const ticked = draft.get(d) || new Set();
    // D-1094 CARD MODE (page-only): one matchup at a time, "Who wins?". A producer win adds it to the pick; an
    // "Our pool node" answer leaves it out (unticked = the pool node wins, as before). "Our pool node beats all the
    // rest" ends the day's cards. The full list stays under a closed fold for anyone who prefers it.
    const n = roster.rows.length, step = Math.min(steps.get(d) || 0, n);
    const answer = (a, wins) => { const s2 = new Set(draft.get(d) || []); if (wins) s2.add(a); else s2.delete(a); draft.set(d, s2); steps.set(d, step + 1); render(); };
    if (n) {
      const bar = el("div", { class: "vs-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(n), "aria-valuenow": String(step) }, el("i", { style: `width:${Math.round((100 * step) / n)}%` }));
      if (step < n) {
        const a = roster.rows[step];
        box.append(el("p", { class: "vs-progress", text: `Matchup ${step + 1} of ${n}` }), bar,
          el("div", { class: "vs-match vs-enter" },
            el("p", { class: "vs-q", text: "Who will win?" }),
            el("div", { class: "vs-sides" },
              el("button", { type: "button", class: "vs-side", title: nameOf(a), "aria-pressed": String(ticked.has(a)), onclick: () => answer(a, true) }, el("span", { class: "vs-who", text: cardName(a) }), el("small", { class: "vs-stat", text: statLine(a) })),
              el("span", { class: "vs-v", "aria-hidden": "true", text: "vs" }),
              el("button", { type: "button", class: "vs-side vs-pool", onclick: () => answer(a, false) }, el("span", { class: "vs-who", text: "Knode Games" }))),
            el("p", { class: "note vs-hidden", text: "Each matchup's line stays hidden until picks lock. You see names and this week's blocks only." })),
          el("p", { class: "vs-card-tools" },
            step > 0 ? el("button", { type: "button", class: "btn btn-ghost btn-small", onclick: () => { steps.set(d, step - 1); render(); } }, "Back") : "",
            el("button", { type: "button", class: "btn btn-ghost btn-small", onclick: () => { draft.set(d, new Set(draft.get(d) || [])); steps.set(d, step + 1); render(); } }, "Skip"),
            el("button", { type: "button", class: "btn btn-ghost btn-small", onclick: () => { draft.set(d, new Set(draft.get(d) || [])); steps.set(d, n); render(); } }, "Knode Games beats all the rest")));
      } else {
        box.append(bar, el("div", { class: "vs-match vs-done" },
          el("p", { class: "vs-q", text: `All ${n} matchups called` }),
          el("p", { text: ticked.size ? `You say ${ticked.size} producer${ticked.size === 1 ? "" : "s"} beat Knode Games.` : "You say Knode Games beats them all." }),
          el("button", { type: "button", class: "btn btn-ghost btn-small", onclick: () => { steps.set(d, 0); render(); } }, "Go through again")));
      }
    }
    const list = el("div", { class: "vs-list", role: "group", "aria-label": "Producers that beat Knode Games" });
    for (const a of roster.rows) {
      const cb = el("input", { type: "checkbox", id: `p-${d}-${a}` });
      cb.checked = ticked.has(a);
      cb.addEventListener("change", () => { const s = draft.get(d) || new Set(); if (cb.checked) s.add(a); else s.delete(a); if (s.size === 0) draft.delete(d); else draft.set(d, s); sendBtn(); const c = box.querySelector(".vs-count"); if (c) c.textContent = `${s.size} of ${roster.rows.length} ticked`; });   // VS-4: unticking the last producer drops the draft; only the "vs All" button makes an empty one
      list.append(el("label", { class: "vs-prod", for: cb.id, title: nameOf(a) }, cb, el("span", { text: cardName(a) })));
    }
    // D-1081 polish: one line of help, a Select all / None row with a count, the "vs All" choice as a plain secondary button
    const setAll = (on) => { if (on) draft.set(d, new Set(roster.rows)); else draft.delete(d); render(); };
    const count = el("span", { class: "vs-count", text: `${ticked.size} of ${roster.rows.length} ticked` });
    if (roster.rows.length === 0) box.append(el("p", { class: "note vs-empty", text: EMPTY_NOTE }));   // week 5's roster is empty (VS-9)
    if (roster.rows.length) {
      const fold = el("details", { class: "kg-more vs-listfold" }, el("summary", { text: "Pick from the full list" }),
        el("div", { class: "vs-tools" },
          el("button", { type: "button", class: "btn btn-small btn-ghost", onclick: () => setAll(true) }, "Select all"),
          el("button", { type: "button", class: "btn btn-small btn-ghost", onclick: () => setAll(false) }, "Clear"), count), list,
        el("button", { type: "button", class: "btn btn-ghost vs-all", "aria-pressed": String(draft.has(d) && ticked.size === 0), onclick: () => { draft.set(d, new Set()); steps.set(d, roster.rows.length); render(); } }, "Or: Knode Games beats them all"));
      if (listOpen.has(d)) fold.open = true;
      fold.addEventListener("toggle", () => { if (fold.open) listOpen.add(d); else listOpen.delete(d); });
      box.append(fold);
    } else box.append(el("button", { type: "button", class: "btn btn-ghost vs-all", "aria-pressed": String(draft.has(d) && ticked.size === 0), onclick: () => { draft.set(d, new Set()); render(); } }, "Or: Knode Games beats them all"));
    if (draft.has(d)) box.append(el("p", { class: "vs-ready", text: step < n ? "Ready to send. Matchups you haven't called count as a Knode Games win." : "Ready to send." }));
    return box;
  }
  function sendBtn() { const b = $("send"); if (!b) return; b.disabled = me() ? draft.size === 0 : false; if (me()) b.textContent = `Send my picks (${Math.min(draft.size, 10)} of 10)`; const w = $("vs-pays"); if (w) w.textContent = whoPays(Math.min(draft.size, 10)); }
  function render() {
    const days = openDays(Date.now());
    $("days").replaceChildren(...(days.length ? days.map(dayCard) : [el("p", { class: "note", text: "No day is open for picks right now." })]),
      el("p", { class: "vs-send" }, el("button", { type: "button", class: "btn btn-primary", id: "send", onclick: send }, me() ? `Send my picks (${Math.min(draft.size, 10)} of 10)` : "Connect a wallet"), el("small", { class: "vs-pays", id: "vs-pays", text: whoPays(Math.min(draft.size, 10)) })));   // D-1095: always in view (pinned on a phone), max 10 per send
    sendBtn(); if (!me()) $("send").disabled = false;
    chips(days);
    renderResults();
  }
  /** The hero's chip: when the first open day locks (ET). (The free-to-play line is the shared who-pays pill.) Page-only. */
  function chips(days) {
    const c = $("vs-chips"); if (!c) return;
    if (!days.length) { c.hidden = true; return; }
    const t = new Date(V.locksAt(days[0])).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
    c.replaceChildren(el("span", { class: "vs-chip", text: `Locks ${t} ET` }));
    c.hidden = false;
  }
  function renderResults() {
    const out = [];
    for (const [w, wf] of [...files.weeks.entries()].sort((a, b) => b[0] - a[0])) {
      const idx = me() ? (wf.players || []).findIndex((p) => p[0] === me()) : -1;
      for (const r of (wf.rounds || []).slice().reverse()) {
        const [, day, , status, rows] = r;
        const x = idx >= 0 ? (rows || []).find((q) => q[0] === idx) : null;
        out.push(el("tr", {}, el("td", { text: dayLabel(day) }), el("td", { text: status === "s" ? "Decided" : "Not decided yet" }), el("td", { text: status === "s" && x ? String(x[1]) : "–" })));
      }
    }
    if (out.length) $("results").replaceChildren(el("table", { class: "vs-t" }, el("thead", {}, el("tr", {}, el("th", { text: "Day" }), el("th", { text: "Status" }), el("th", { text: "Your points" }))), el("tbody", {}, ...out)));
  }

  // ── sending: through the shared card; no pick changes in this game (max_changes 0) ──
  let sending = false, modal = null;
  function pop(title, lines = [], actions = []) {
    if (!modal) { modal = el("div", { class: "vs-modal", role: "dialog", "aria-modal": "true" }); modal.addEventListener("click", (e) => { if (e.target === modal) modal.hidden = true; }); document.body.append(modal); }
    modal.replaceChildren(el("div", { class: "vs-box" }, el("h3", { text: title }), ...lines.map((l) => el("p", { text: l })), el("div", {}, ...(actions.length ? actions : [el("button", { type: "button", class: "btn btn-primary", onclick: () => { modal.hidden = true; } }, "OK")]))));
    modal.hidden = false;
  }
  async function send() {
    if (!me()) { if (W && W.connect) W.connect(); else say("Connect a wallet first."); return; }
    if (sending || !draft.size) return;
    sending = true;
    try {
      const items = [];
      for (const [d, set] of draft) {
        const roster = files.rosters.get(d);
        if (!roster || Date.now() >= V.locksAt(d) - 60000) continue;
        const number = V.encodePick(roster, set).toString();
        const { operation } = await picks.functions.pick({ player: me(), game: GAME, round: String(Math.floor(d / DAY)), producers: [], number }, { onlyOperation: true });
        let existing = null; try { existing = await readPick(d); } catch (e) { throw new Error(READ_FAILED); }
        items.push({ key: `${GAME}:${d}`, label: dayLabel(d), op: operation, existing, wanted: number, open: Date.now() < V.locksAt(d) - 60000 });
      }
      const p = SP.plan(items, { maxChanges: V.MAX_CHANGES });
      if (!p.fresh.length) { pop("Nothing to send", p.same.length ? ["Those picks are already on chain."] : ["The days you chose have locked, or already have a pick (no changes in this game)."]); return; }
      const batch = p.fresh.slice(0, 10);
      pop(W.kind === "guest" ? "Sending…" : `Confirm in ${W.label ? W.label() : "your wallet"}`, [whoPays(batch.length)]);
      await SP.send(W, { ...p, fresh: batch }, { label: "Knode Games VS picks", stillOpen: (it) => Date.now() < V.locksAt(Number(String(it.key).split(":")[1])) - 60000 });
      for (const it of batch) draft.delete(Number(String(it.key).split(":")[1]));
      pop("Picks sent", ["Your picks are in. No changes in this game."]);
      await refreshMine();
    } catch (e) {
      const m = String((e && e.message) || e);
      pop("Not sent", [/reject|denied|cancel/i.test(m) ? "Cancelled in your wallet. Nothing was sent." : /couldn't check/.test(m) ? "Couldn't check your current pick, so nothing was sent. Try again in a moment." : `Not sent: ${m.slice(0, 200)}`]);
    } finally { sending = false; }
  }

  (async () => {
    // UI Hub: the "Couldn't load" line used to be cleared on the next line, so a failed load showed nothing.
    try { await boot(); await loadFiles(); say(""); } catch (e) { say("Couldn't load the game files. Try again in a moment."); }
    render(); refreshMine();
    setInterval(() => { render(); }, 60000);
  })();
}
