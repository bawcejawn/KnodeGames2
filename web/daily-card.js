/* Tonight's card (the Daily Card, Phase 1 shell): tonight's first picks from the live games, on one screen, sent together.
 * Spec: docs/new-games/09-daily-loop.md. The rules are js/lib/daily-card-math.js (pure, tested).
 *
 * - The card is a hub: it has no Picks game of its own. Each row writes to its own game (that game's id, round and
 *   number), through the shared "Send my picks" card (js/lib/send-picks.js), so first picks may be sponsored and go
 *   out together under one signature (KWallet.sendBatch puts every Picks and Race pick with a measured row in one
 *   transaction, up to 10).
 * - Only the NEXT open round of each game is on the card; everything else is "Play the rest".
 * - A row whose pick can't be read is left out of the send (never treated as "no pick"). The card never makes a change.
 * - Streak, shield and week ribbon are saved in this browser, keyed to the current address (no contract, no key).
 * - The free-Mana meter is read live from the sponsor (js/lib/mana-meter.js); a send that would go over is refused.
 * Phase 1 rows: More or Fewer (the next open game). The other live games are listed under "Play the rest" with a link
 * to their page until their row lands (PR 2). Everything on screen is built with textContent. */
import * as D from "./js/lib/daily-card-math.js";
import * as SP from "./js/lib/send-picks.js";
import * as MM from "./js/lib/mana-meter.js";
import * as OU from "./games/overunder/math.js";

// The page binds its document, window and storage once, so nothing it does later can touch another page's.
const DOC = typeof document !== "undefined" ? document : null;
const WIN = typeof window !== "undefined" ? window : globalThis;
const $ = (id) => DOC.getElementById(id);
if (DOC && $("dc-rows")) start();

function start() {
  "use strict";
  const lib = WIN.koilib || WIN.koinos || WIN;
  const LS = (() => { try { return WIN.localStorage; } catch { return null; } })();
  const ROOT = new URL("./", WIN.location.href);
  const OU_DATA = "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/games-data/overunder/";
  const RPC = ["https://api.koinos.io", "https://api.koinosblocks.com"];
  const PICK = "8ce33c6c";

  // ── small helpers ──
  const el = (tag, attrs = {}, ...kids) => { const e = DOC.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v == null) continue; if (k === "text") e.textContent = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v); } for (const c of kids) if (c != null) e.append(c); return e; };
  const nameOf = (a) => (!D.ADDR.test(String(a || "")) ? "–" : WIN.KNames && typeof WIN.KNames.of === "function" ? WIN.KNames.of(a) : a.slice(0, 5) + "…" + a.slice(-4));
  const hm = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET";
  const lockIn = (ms) => { const m = Math.max(0, Math.ceil(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`; };
  async function fetchJson(url) { const r = await WIN.fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }
  const store = {
    get(k) { try { return k && LS ? LS.getItem(k) : null; } catch { return null; } },
    set(k, v) { try { if (k && LS) LS.setItem(k, v); } catch { /* private mode: the streak lives for this visit only */ } },
  };

  // ── network, wallet, contracts ──
  let provider = null, W = null, picks = null, picksId = null, sponsor = null, inited = false, offline = false;
  const me = () => (W && W.address) || null;
  async function boot() {
    let dep = null, gd = null;
    try { dep = await fetchJson(new URL("picks-data/deployment.json", ROOT)); } catch { /* not reachable */ }
    try { gd = await fetchJson(new URL("game-data/deployment.json", ROOT)); } catch { /* wallet defaults */ }
    provider = new lib.Provider(RPC);
    sponsor = gd && gd.sponsor && D.ADDR.test(String(gd.sponsor.address || "")) ? gd.sponsor : null;
    W = WIN.KWallet || null;
    if (W && W.init && !inited) { inited = true; W.init({ provider, chainId: gd && gd.chainId, payer: gd && gd.payer, sponsor, onChange: () => { refresh(); } }); }
    const PICKS = dep && D.ADDR.test(String(dep.contract || "")) ? dep.contract : null;
    picksId = PICKS;
    if (PICKS) picks = new lib.Contract({ id: PICKS, abi: await fetchJson(new URL("contracts/picks/abi/picks.koilib.json", ROOT)), provider });
  }

  // ── saved streak (this browser, this address) ──
  const key = () => D.storageKey(me());
  const loadState = () => D.parseState(store.get(key()));
  const saveState = (st) => store.set(key(), D.serialize(st));

  // ── the meter ──
  let meter = null;   // { left, cap } base units, or null (unknown: no number shown)
  async function readMeter() {
    meter = null;
    if (!me() || !sponsor) return;
    const one = sponsor.rcLimits && sponsor.rcLimits[`${picksId}:${PICK}`];
    meter = await MM.readMeter(lib, provider, sponsor.address, me(), one || sponsor.rcLimit || "100000000", [OU.GAME]);
  }

  // ── rows: one adapter per live game. Each returns rounds [{ game, gameName, key, label, sub, locksAt, choices,
  //    existing, unread, resultAt, makeOp(choice) }]. A failed read marks the round unread; it is never "no pick". ──
  const OU_ID = (s) => "r" + String(Math.round((s - OU.WEEK0) / OU.SLOT)).padStart(5, "0");
  const ouChecked = (j, s) => {
    if (!j || j.v !== 1 || j.game !== OU.GAME || j.round !== OU_ID(s) || j.start !== s || !j.body) return null;
    const e = j.body.entry;
    return e && OU.checkEntry(e).ok && e.start === s ? e : null;
  };
  async function readPicksNumber(game, round) {
    const x = await picks.functions.get_pick({ game, round: String(round), player: me() });
    if (!x || typeof x !== "object") throw new Error("read failed");
    const p = x.result && x.result.pick;
    if (!p) return null;
    const n = p.number == null ? "0" : String(p.number);
    return Number(p.time || 0) > 0 || n !== "0" ? n : null;
  }
  const adapters = [{
    game: OU.GAME, name: "More or Fewer", href: "overunder.html",
    async rounds(now) {
      const starts = OU.openStarts(now);
      const files = await Promise.all(starts.map(async (s) => { try { return ouChecked(await fetchJson(OU_DATA + `schedule/${OU_ID(s)}.json`), s); } catch { return null; } }));
      const out = [];
      for (let i = 0; i < starts.length; i++) {
        const s = starts[i], e = files[i];
        if (!e) continue;   // no checked schedule file: that game is cancelled or not out yet (never shown)
        let existing = null, unread = false;
        if (me() && picks) { try { existing = await readPicksNumber(OU.GAME, OU.roundOfStart(s)); } catch { unread = true; } }
        out.push({
          game: OU.GAME, gameName: "More or Fewer", key: `${OU.GAME}:${s}`,
          label: "More or Fewer — the next open game",
          sub: `${nameOf(e.producer)}: more or fewer than ${Math.floor(e.line / 2)}.5 blocks?`,
          window: { start: s, end: OU.endsAt(s), blocks: OU.GAME_BLOCKS },
          locksAt: OU.locksAt(s), resultAt: OU.endsAt(s), existing, unread,
          choices: [{ value: String(OU.OVER), text: "▲ More" }, { value: String(OU.UNDER), text: "▼ Fewer" }],
          shown: (v) => (String(v) === String(OU.OVER) ? "More" : "Fewer"),
          makeOp: async (v) => (await picks.functions.pick({ player: me(), game: OU.GAME, round: String(OU.roundOfStart(s)), producers: [], number: String(v) }, { onlyOperation: true })).operation,
        });
      }
      return out;
    },
  }];
  /** Live games whose card row comes in PR 2: listed under "Play the rest" with a link to their own page. */
  const LINKS = [
    ["Producer Race", "race.html"], ["Who Signs Block X", "blockx.html"], ["Last Node Standing", "lastnode.html"],
    ["Daily Questions", "index.html#play"], ["Fantasy Producers", "fantasy.html"],
  ];

  // ── state ──
  let card = [], rest = [], loaded = false, sending = false;
  const choice = new Map();   // row key → chosen value (never filled by the card itself)

  async function refresh() {
    const now = Date.now();
    const all = [];
    await Promise.all(adapters.map(async (a) => { try { all.push(...await a.rounds(now)); } catch { /* that game shows nothing this time */ } }));
    // A round the player already picked is done for the card; the next open round of that game takes its place.
    const todo = all.filter((r) => r.unread || r.existing == null);
    const picked = D.nextOnly(all.filter((r) => !(r.unread || r.existing == null)), now).card;
    const n = D.nextOnly(todo, now);
    card = [...n.card, ...picked.filter((p) => !n.card.some((c) => c.game === p.game))];
    rest = n.rest;
    for (const k of [...choice.keys()]) if (!card.some((r) => r.key === k)) choice.delete(k);
    await readMeter();
    loaded = true;
    render();
  }

  // ── render ──
  function render() {
    const now = Date.now(), who = me(), st = loadState(), today = D.dayOf(now), week = D.weekOfDay(today);
    const weekLabel = WIN.KWeeks ? WIN.KWeeks.label(WIN.KWeeks.of(now)) : `Week ${week}`;
    const left = meter ? D.wholeMana(meter.left) : null, cap = meter ? D.wholeMana(meter.cap) : null;
    $("dc-status").textContent = D.statusStrip(weekLabel, D.WEEKDAYS[D.weekdayOf(today)], left === null ? null : String(left), cap === null ? null : String(cap), D.resetET(now));
    if (offline) $("dc-status").textContent = OFFLINE;   // stays up until boot() succeeds; tick() retries each minute
    $("dc-guest").hidden = !!who;
    $("dc-bar").hidden = !who;   // signed out: the welcome box has the one Play free button
    $("dc-streak").textContent = who ? D.streakStrip(D.streakOf(st, now), D.shieldLeft(st, week)) : "";
    $("dc-sunday").hidden = !D.isSunday(today);
    if (W && W.kind === "guest") $("dc-storage").textContent = D.COPY.storageWiped;
    renderMissed(st, now);
    renderRows(now);
    renderRibbon(st, now, weekLabel);
    renderRest(now, left, cap);
    renderBar(now);
  }
  function renderMissed(st, now) {
    const box = $("dc-missed"), m = me() ? D.missedDay(st, now) : null;
    box.hidden = !m;
    if (!m) return;
    if (m.shield) {
      $("dc-missed-q").textContent = D.missedAsk(m.streak);
      $("dc-missed-btns").replaceChildren(
        el("button", { type: "button", class: "btn btn-primary", onclick: () => { const r = D.useShield(loadState(), Date.now()); if (r.ok) saveState(r.state); render(); } }, D.COPY.useShield), " ",
        el("button", { type: "button", class: "btn ghost", onclick: () => { saveState(D.letReset(loadState(), Date.now())); render(); } }, D.COPY.letReset));
      $("dc-missed-q").append(" Either way, points, stamps, and titles already earned stay.");
    } else {
      $("dc-missed-q").textContent = D.COPY.noReset;
      $("dc-missed-btns").replaceChildren(el("button", { type: "button", class: "btn ghost", onclick: () => { saveState(D.letReset(loadState(), Date.now())); render(); } }, "OK"));
    }
  }
  function renderRows(now) {
    const box = $("dc-rows");
    if (!loaded) { box.replaceChildren(el("p", { text: "Loading tonight's calls…" })); return; }
    if (!card.length) { box.replaceChildren(el("p", { text: "No call is open on the card right now. The next round opens soon; Play the rest lists the game pages." })); return; }
    box.replaceChildren(...card.map((r) => {
      const lk = r.locksAt - now, done = r.existing != null && !r.unread, want = choice.get(r.key);
      const btns = el("div", { class: "dc-choices", role: "group", "aria-label": r.label },
        ...r.choices.map((c) => el("button", {
          type: "button", class: "dc-choice", "aria-pressed": String((done ? String(r.existing) : want) === c.value),
          disabled: done || r.unread || lk < D.LOCK_HIDE_MS || sending ? "" : null,
          onclick: () => { if (choice.get(r.key) === c.value) choice.delete(r.key); else choice.set(r.key, c.value); render(); },
        }, c.text)));
      const note = r.unread ? `${D.COPY.unreadRow}. It is left out of the send until it reads.`
        : done ? `✓ Your pick: ${r.shown(r.existing)}. Picked.`
        : lk < D.LOCK_HIDE_MS ? "Locked." : r.window ? "" : `Locks in ${lockIn(lk)}.`;   // the open-for line already says when it locks
      return el("article", { class: "dc-row" + (want ? " on" : "") },
        el("h3", { text: r.label }), el("p", { class: "dc-sub", text: r.sub }),
        r.window ? el("p", { class: "dc-small dc-open-for", text: D.openForLine({ ...r.window, locksAt: r.locksAt, now }, hm) }) : null, btns,
        el("p", { class: "dc-small", "aria-live": "polite", text: note }));
    }));
  }
  function renderRibbon(st, now, weekLabel) {
    const rb = D.ribbon(st, now);
    $("dc-ribbon").replaceChildren(...rb.nodes.map((on, i) => el("li", { class: on ? "on" : "", "aria-label": `${D.WEEKDAYS[i]}: ${on ? "played" : "not played"}`, text: on ? "✓" : "·" })));
    const t = D.ribbonTitle(weekLabel, rb.title);
    $("dc-ribbon-text").textContent = D.ribbonLine(rb.played) + (t ? ` Title: ${t}.` : "");
  }
  function renderRest(now, left, cap) {
    $("dc-rest-meter").textContent = left === null ? `Resets ${D.resetET(now)}` : D.meterLine(String(left), String(cap), D.resetET(now));
    const items = [
      ...rest.map((r) => el("li", {}, el("a", { href: adapters.find((a) => a.game === r.game).href, text: `${r.gameName}: game locking ${hm(r.locksAt)}` }))),
      ...LINKS.map(([n, h]) => el("li", {}, el("a", { href: h, text: n }))),
    ];
    $("dc-rest-list").replaceChildren(...items);
  }
  function chosenRows(now) { return D.sendable(card.map((r) => ({ ...r, choice: choice.get(r.key) ?? null })), now); }
  function renderBar(now) {
    const s = chosenRows(now), n = s.send.length;
    $("dc-send").textContent = !me() ? "Play free" : n === 0 ? "Send my picks" : D.sendLabel(n);
    $("dc-send").disabled = sending || (!!me() && (n === 0 || !picks));
  }

  // ── pop-up (confirm, sent, errors) ──
  function pop(title, lines, buttons) {
    const box = $("dc-pop");
    return new Promise((resolve) => {
      const close = (v) => { box.hidden = true; resolve(v); };
      box.replaceChildren(el("h3", { id: "dc-pop-h", text: title }), ...lines.filter(Boolean).map((l) => el("p", { text: l })),
        el("p", { class: "dc-row-btns" }, ...(buttons || [["OK", true, true]]).map(([t, v, primary]) => el("button", { type: "button", class: primary ? "btn btn-primary" : "btn ghost", onclick: () => close(v) }, t))));
      box.hidden = false;
      const first = box.querySelector("button"); if (first) first.focus();
    });
  }

  // ── send ──
  async function send() {
    if (!me()) { if (W && W.connect) { try { await W.connect(); } catch { /* the wallet says why */ } } return; }
    if (sending || !picks) return;
    const now = Date.now(), s0 = chosenRows(now);
    if (!s0.send.length) return;
    // At most 4 games in one send (the sponsor's player check, RL5 Low 3); the rest stay chosen for a second send.
    const capped = D.capGames(s0.send);
    const s = { ...s0, send: capped.now };
    // Screen C: confirm, with a one-line list; blanks are skipped, never forced.
    const lines = s.send.map((r) => `${r.label}: ${r.shown(r.choice)}`);
    if (s.blank.length) lines.unshift(D.blankLine(s.blank.length, s.send.length));
    if (capped.later.length) lines.push(D.laterLine(capped.later.length));
    if (!(await pop(D.confirmTitle(s.send.length), lines, [[D.COPY.send, true, true], [D.COPY.cancel, false, false]]))) return;
    sending = true; render();
    const unreadNames = [];
    try {
      // The read right before signing is strict: a failed read leaves that row out (send-picks plan, never "no pick").
      const items = [];
      for (const r of s.send) {
        const a = adapters.find((x) => x.game === r.game);
        let existing;
        try { existing = r.game === OU.GAME ? await readPicksNumber(r.game, OU.roundOfStart(Number(String(r.key).split(":")[1]))) : null; }
        catch { unreadNames.push(a ? a.name : "this call"); continue; }
        if (existing != null) continue;    // picked elsewhere meanwhile: the card never changes a pick
        items.push({ key: r.key, label: r.label, op: await r.makeOp(r.choice), existing: null, wanted: String(r.choice), open: r.locksAt - Date.now() >= D.LOCK_HIDE_MS, locksAt: r.locksAt, resultAt: r.resultAt });
      }
      const p = SP.plan(items);
      if (!p.fresh.length) {
        await pop("Nothing was sent", [unreadNames.length ? D.unreadSent(unreadNames[0], 0) : p.refused.length ? D.COPY.locked : "Those calls already have a pick."]);
        return;
      }
      const batch = p.fresh.slice(0, 10);
      // The free-Mana cap: refuse a send that would go over. Guests only: a wallet with its own Mana may pay for itself
      // (sponsor selfPayMin), so for it the wallet decides. With no live meter there is no number and no refusal here.
      const need = D.manaForSend(sponsor, batch.map(() => `${picksId}:${PICK}`));
      if (W.kind === "guest" && meter && need !== null && need > meter.left) { await pop("Not sent", [D.manaCap(String(D.wholeMana(meter.cap)), D.resetET(Date.now()))]); return; }
      const res = await SP.send(W, { ...p, changes: [], fresh: batch }, { label: "Tonight's card", stillOpen: (it) => it.locksAt - Date.now() >= D.LOCK_HIDE_MS });
      const sent = res ? res.sent : batch.length;
      for (const it of batch) choice.delete(it.key);
      let st = D.markPlayed(loadState(), Date.now());   // a partial send counts as played today
      saveState(st);
      const back = D.soonestResult(batch.map((it) => it.resultAt));
      await pop(D.sentTitle(sent), [
        D.sentStreak(D.streakOf(st, Date.now())),
        back ? D.comeBack(hm(back)) : null,
        res && res.skipped ? D.COPY.locked : null,
        unreadNames.length ? D.unreadSent(unreadNames[0], sent) : null,
      ]);
    } catch (e) {
      // Plain words only: raw error text never reaches the player (Repo Lens 4, L-2).
      await pop("The send didn't finish", [D.plainError(e, meter ? String(D.wholeMana(meter.cap)) : null, D.resetET(Date.now()))]);
    } finally { sending = false; await refresh(); }
  }

  // ── start ──
  $("dc-send").addEventListener("click", send);
  $("dc-play").addEventListener("click", () => { if (W && W.connect) W.connect().catch(() => {}); });
  $("dc-how-link").addEventListener("click", () => { $("dc-how").open = true; });
  $("dc-rest-link").addEventListener("click", () => { $("dc-rest").hidden = false; });
  // Every minute: locks move and the next round joins. Countdowns are words, updated at most once a minute.
  // While the network or the Picks contract couldn't be reached, the same minute tries boot() again (RL7 C-2), so
  // "Trying again in a minute" is true and Send comes back without a reload.
  setInterval(() => { if (!sending) tick(); }, 60000);
  const OFFLINE = "Couldn't reach the Koinos network. Trying again in a minute.";
  async function tick() {
    if (!picks) { try { await boot(); offline = !picks; } catch { offline = true; } }
    await refresh();
  }
  tick();
}
