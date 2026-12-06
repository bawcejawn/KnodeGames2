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
  const draft = new Map();          // day → Map(producer → "producer" | "node"): the day's calls (dirty days only). D-1125: on a
                                    // version-2 day a producer with no call has no pick; on a version-1 day it counts as Knode Games' call.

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
    const v1 = roster.v === 1;
    if (have && have.number !== null) {
      const calls = V.decodeCalls(roster, have.number);
      if (calls === null) { box.append(el("p", { class: "vs-mine", text: "You have a pick for this day." })); return box; }
      const prod = [...calls].filter(([, c]) => c === "producer").map(([a]) => a), node = [...calls].filter(([, c]) => c === "node").length;
      const none = roster.rows.length - calls.size;
      box.append(el("p", { class: "vs-mine", text: v1
        ? (prod.length === 0 ? "Your pick: Knode Games beats every producer." : `Your pick: ${prod.length} producer${prod.length === 1 ? "" : "s"} beat Knode Games. No changes.`)
        : `Your pick: ${prod.length} for the producer, ${node} for Knode Games${none ? `, ${none} with no pick` : ""}. No changes.` }));
      if (prod.length) box.append(el("p", { class: "note", text: prod.map(nameOf).join(", ") }));
      return box;
    }
    const calls = draft.get(d) || new Map();
    const callOf = (a) => calls.get(a) || (v1 ? "node" : "none");
    const setCall = (a, c) => { const m = new Map(draft.get(d) || []); if (c === "none" || (v1 && c === "node")) m.delete(a); else m.set(a, c); draft.set(d, m); };
    // D-1094 CARD MODE (page-only): one matchup at a time, "Who wins?". D-1122/D-1125: on a version-2 day Skip leaves the
    // matchup with NO pick (no point, no loss); it still plays out and counts for Knode Games' record. On a version-1 day
    // (week 7 and earlier) an uncalled matchup is still Knode Games' call, as the pick format of those days says.
    const n = roster.rows.length, step = Math.min(steps.get(d) || 0, n);
    const answer = (a, wins) => { setCall(a, wins ? "producer" : "node"); steps.set(d, step + 1); render(); };
    const skip = (a) => { if (!v1) { const m = new Map(draft.get(d) || []); m.delete(a); draft.set(d, m); } else draft.set(d, new Map(draft.get(d) || [])); steps.set(d, step + 1); render(); };
    const restForNode = () => { const m = new Map(draft.get(d) || []); if (!v1) for (const a of roster.rows.slice(step)) if (!m.has(a)) m.set(a, "node"); draft.set(d, m); steps.set(d, n); render(); };
    const SKIP = v1 ? "Skip" : "Skip (no pick: no point, no loss)";
    if (n) {
      const bar = el("div", { class: "vs-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(n), "aria-valuenow": String(step) }, el("i", { style: `width:${Math.round((100 * step) / n)}%` }));
      if (step < n) {
        const a = roster.rows[step];
        box.append(el("p", { class: "vs-progress", text: `Matchup ${step + 1} of ${n}` }), bar,
          el("div", { class: "vs-match vs-enter" },
            el("p", { class: "vs-q", text: "Who will win?" }),
            el("div", { class: "vs-sides" },
              el("button", { type: "button", class: "vs-side", title: nameOf(a), "aria-pressed": String(calls.get(a) === "producer"), onclick: () => answer(a, true) }, el("span", { class: "vs-who", text: cardName(a) }), el("small", { class: "vs-stat", text: statLine(a) })),
              el("span", { class: "vs-v", "aria-hidden": "true", text: "vs" }),
              el("button", { type: "button", class: "vs-side vs-pool", "aria-pressed": String(calls.get(a) === "node"), onclick: () => answer(a, false) }, el("span", { class: "vs-who", text: "Knode Games" }))),
            el("p", { class: "note vs-hidden", text: "Each matchup's line stays hidden until picks lock. You see names and this week's blocks only." })),
          el("p", { class: "vs-card-tools" },
            step > 0 ? el("button", { type: "button", class: "btn btn-ghost btn-small", onclick: () => { steps.set(d, step - 1); render(); } }, "Back") : "",
            el("button", { type: "button", class: "btn btn-ghost btn-small vs-skip", onclick: () => skip(a) }, SKIP),
            el("button", { type: "button", class: "btn btn-ghost btn-small", onclick: restForNode }, "Knode Games beats all the rest")),
          v1 ? "" : el("p", { class: "note vs-skipnote", text: "Skip means no pick: the matchup still plays and counts for Knode Games' record, you just don't score or lose on it." }));
      } else {
        const prod = [...calls.values()].filter((c) => c === "producer").length, node = v1 ? n - prod : [...calls.values()].filter((c) => c === "node").length;
        box.append(bar, el("div", { class: "vs-match vs-done" },
          el("p", { class: "vs-q", text: `All ${n} matchups seen` }),
          el("p", { text: v1
            ? (prod ? `You say ${prod} producer${prod === 1 ? "" : "s"} beat Knode Games.` : "You say Knode Games beats them all.")
            : `${prod} for the producer, ${node} for Knode Games, ${n - prod - node} with no pick.` }),
          el("button", { type: "button", class: "btn btn-ghost btn-small", onclick: () => { steps.set(d, 0); render(); } }, "Go through again")));
      }
    }
    const list = el("div", { class: "vs-list", role: "group", "aria-label": v1 ? "Producers that beat Knode Games" : "Your call for each matchup" });
    const recount = () => { const m = draft.get(d) || new Map(); const c = box.querySelector(".vs-count"); if (c) c.textContent = v1 ? `${m.size} of ${roster.rows.length} ticked` : `${m.size} of ${roster.rows.length} called`; };
    for (const a of roster.rows) {
      if (v1) {
        const cb = el("input", { type: "checkbox", id: `p-${d}-${a}` });
        cb.checked = calls.get(a) === "producer";
        cb.addEventListener("change", () => { setCall(a, cb.checked ? "producer" : "node"); if (!(draft.get(d) || new Map()).size) draft.delete(d); sendBtn(); recount(); });   // VS-4: unticking the last producer drops the draft; only the "vs All" button makes an empty one
        list.append(el("label", { class: "vs-prod", for: cb.id, title: nameOf(a) }, cb, el("span", { text: cardName(a) })));
      } else {
        const sel = el("select", { id: `p-${d}-${a}`, "aria-label": `${nameOf(a)} vs Knode Games` },
          el("option", { value: "none", text: "No pick" }), el("option", { value: "producer", text: `${cardName(a)} wins` }), el("option", { value: "node", text: "Knode Games wins" }));
        sel.value = callOf(a);
        sel.addEventListener("change", () => { setCall(a, sel.value); if (!(draft.get(d) || new Map()).size) draft.delete(d); sendBtn(); recount(); });
        list.append(el("label", { class: "vs-prod", for: sel.id, title: nameOf(a) }, el("span", { text: cardName(a) }), sel));
      }
    }
    // D-1081 polish: one line of help, a Select all / None row with a count, the "vs All" choice as a plain secondary button
    const setAll = (on) => { if (on) draft.set(d, new Map(roster.rows.map((a) => [a, "producer"]))); else draft.delete(d); render(); };
    const allNode = () => { draft.set(d, v1 ? new Map() : new Map(roster.rows.map((a) => [a, "node"]))); steps.set(d, roster.rows.length); render(); };
    const isAllNode = draft.has(d) && (v1 ? calls.size === 0 : calls.size === n && [...calls.values()].every((c) => c === "node"));
    const count = el("span", { class: "vs-count", text: v1 ? `${calls.size} of ${roster.rows.length} ticked` : `${calls.size} of ${roster.rows.length} called` });
    if (roster.rows.length === 0) box.append(el("p", { class: "note vs-empty", text: EMPTY_NOTE }));   // week 5's roster is empty (VS-9)
    if (roster.rows.length) {
      const fold = el("details", { class: "kg-more vs-listfold" }, el("summary", { text: "Pick from the full list" }),
        el("div", { class: "vs-tools" },
          el("button", { type: "button", class: "btn btn-small btn-ghost", onclick: () => setAll(true) }, v1 ? "Select all" : "All for the producers"),
          el("button", { type: "button", class: "btn btn-small btn-ghost", onclick: () => setAll(false) }, "Clear"), count), list,
        el("button", { type: "button", class: "btn btn-ghost vs-all", "aria-pressed": String(isAllNode), onclick: allNode }, "Or: Knode Games beats them all"));
      if (listOpen.has(d)) fold.open = true;
      fold.addEventListener("toggle", () => { if (fold.open) listOpen.add(d); else listOpen.delete(d); });
      box.append(fold);
    } else if (v1) box.append(el("button", { type: "button", class: "btn btn-ghost vs-all", "aria-pressed": String(isAllNode), onclick: allNode }, "Or: Knode Games beats them all"));
    const ready = draft.has(d) && (v1 || calls.size > 0);
    if (ready) box.append(el("p", { class: "vs-ready", text: v1 && step < n ? "Ready to send. Matchups you haven't called count as a Knode Games win." : !v1 && calls.size < n ? `Ready to send. ${n - calls.size} matchup${n - calls.size === 1 ? "" : "s"} with no pick: no point, no loss.` : "Ready to send." }));
    return box;
  }
  /** Days with something to send: a version-2 day needs at least one call (all "no pick" sends nothing). */
  const sendable = () => [...draft].filter(([d, m]) => { const r = files.rosters.get(d); return r && (r.v === 1 || m.size > 0); });
  function sendBtn() { const b = $("send"); if (!b) return; b.disabled = me() ? sendable().length === 0 : false; if (me()) b.textContent = `Send my picks (${Math.min(sendable().length, 10)} of 10)`; const w = $("vs-pays"); if (w) w.textContent = whoPays(Math.min(sendable().length, 10)); }
  /** D-1126 banner: until week 8 starts (Mon 14 Dec 00:00 UTC) say that Skip changes then. It hides itself early if week 8's
   *  published roster turns out to be version 1 (the change landed after its list was made), so it never promises wrongly. */
  const SKIP_FROM = Date.UTC(2026, 11, 14);
  function skipBanner(now) {
    if (now >= SKIP_FROM) return null;
    for (const [d, r] of files.rosters) if (d >= SKIP_FROM && r.v === 1) return null;
    return el("p", { class: "note vs-banner", role: "status", text: "From Mon 14 Dec, Skip means no pick: no point, no loss." });
  }
  function render() {
    const days = openDays(Date.now());
    const banner = skipBanner(Date.now());
    $("days").replaceChildren(...(banner ? [banner] : []), ...(days.length ? days.map(dayCard) : [el("p", { class: "note", text: "No day is open for picks right now." })]),
      el("p", { class: "vs-send" }, el("button", { type: "button", class: "btn btn-primary", id: "send", onclick: send }, me() ? `Send my picks (${Math.min(sendable().length, 10)} of 10)` : "Connect a wallet"), el("small", { class: "vs-pays", id: "vs-pays", text: whoPays(Math.min(sendable().length, 10)) })));   // D-1095: always in view (pinned on a phone), max 10 per send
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
    if (sending || !sendable().length) return;
    sending = true;
    try {
      const items = [];
      for (const [d, calls] of sendable()) {
        const roster = files.rosters.get(d);
        if (!roster || Date.now() >= V.locksAt(d) - 60000) continue;
        const number = V.encodeCalls(roster, calls).toString();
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
