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
import * as B from "./js/lib/pick-basket.js";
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
  let ownRc = null;   // the wallet's own Mana (base units), or null: tells who pays (B.payerOf, as web/wallet.js decides)
  async function readMeter() {
    meter = null; ownRc = null;
    if (!me() || !sponsor) return;
    if (W.kind !== "guest") { try { ownRc = BigInt(await provider.getAccountRc(me())); } catch { ownRc = null; } }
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
          game: OU.GAME, gameName: "More or Fewer", key: `${OU.GAME}:${s}`, round: OU.roundOfStart(s), short: `More or Fewer ${hm(s)}`,
          label: `More or Fewer — the game at ${hm(s)}`,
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
    // the one-line words are each game's own tagline in web/games.json (Hub's), copied word for word
    ["Producer Race", "race.html", "Pick the producer that wins each race."], ["Who Signs Block X", "blockx.html", "Pick who signs the next milestone block."],
    ["Last Node Standing", "lastnode.html", "One node is knocked out each hour. Pick a survivor."], ["Daily Questions", "index.html#play", "Answer quick questions about block producers."],
    ["Fantasy Producers", "fantasy.html", "Draft five producers and name a captain."],
  ];

  // ── state ──
  // D-1095 pick basket: picks wait on the page (saved per wallet in this browser) until Send; nothing goes on chain
  // before. Every open round of each game is on the card (not only the next); the basket holds at most 10.
  let card = [], rest = [], loaded = false, sending = false;
  let basket = [], basketFor = null;
  const notes = [];          // plain lines for the bar: picks dropped because they locked, picks waiting on return
  const bKey = () => B.basketKey(me());
  function loadBasket() {
    if (basketFor === me()) return;
    basketFor = me();
    basket = B.parse(store.get(bKey()));
    notes.length = 0;
    if (basket.length) notes.push(B.waitingLine(basket.length));
  }
  const saveBasket = () => store.set(bKey(), B.serialize(basket));
  const inBasket = (key) => basket.find((p) => p.key === key) || null;

  async function refresh() {
    const now = Date.now();
    const all = [];
    await Promise.all(adapters.map(async (a) => { try { all.push(...await a.rounds(now)); } catch { /* that game shows nothing this time */ } }));
    card = all.filter((r) => r.locksAt - now >= D.LOCK_HIDE_MS || r.existing != null).sort((a, b) => a.locksAt - b.locksAt);
    rest = [];
    loadBasket();
    // A pick that locked, or that the chain already holds (picked on the game's page), leaves the basket with a note.
    const lk = B.dropLocked(basket, now);
    for (const p of lk.dropped) notes.push(B.lockedLine(p, hm));
    basket = lk.picks.filter((p) => { const r = all.find((x) => x.key === p.key); return !(r && r.existing != null && !r.unread); });
    saveBasket();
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
    renderBar(now, left, cap);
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
  function choose(r, c) {
    const res = B.choose(basket, { key: r.key, game: r.game, round: String(r.round), choice: c.value, locksAt: r.locksAt, label: r.short || r.label, shown: r.shown(c.value) });
    basket = res.picks;
    if (res.did === "full") notes.push(B.fullScreen());
    saveBasket();
    render();
  }
  function renderRows(now) {
    const box = $("dc-rows");
    if (!loaded) { box.replaceChildren(el("p", { text: "Loading tonight's calls…" })); return; }
    if (!card.length) {   // RL6: no dead end. The next More or Fewer round's picks open at the next 30-minute slot.
      const next = OU.opensAt((Math.floor((now + OU.AHEAD) / OU.SLOT) + 1) * OU.SLOT);
      box.replaceChildren(el("p", { text: D.emptyLine(hm(next)) }), el("p", {}, el("a", { class: "btn btn-primary", href: "blockx.html", text: "Play Block X" })));
      return;
    }
    const full = B.isFull(basket);
    box.replaceChildren(...card.map((r) => {
      const lk = r.locksAt - now, done = r.existing != null && !r.unread, mine = inBasket(r.key), want = mine ? mine.choice : null;
      const btns = el("div", { class: "dc-choices", role: "group", "aria-label": r.label },
        ...r.choices.map((c) => el("button", {
          type: "button", class: "dc-choice", "aria-pressed": String((done ? String(r.existing) : want) === c.value),
          disabled: done || r.unread || lk < D.LOCK_HIDE_MS || sending || (full && !mine) ? "" : null,
          onclick: () => choose(r, c),
        }, c.text)));
      const note = r.unread ? `${D.COPY.unreadRow}. It is left out of the send until it reads.`
        : done ? `✓ Your pick: ${r.shown(r.existing)}. Picked.`
        : lk < D.LOCK_HIDE_MS ? "Locked."
        : mine ? `In your picks: ${mine.shown}. Not sent yet.`
        : full ? "Your picks are full. Send them to pick more." : r.window ? "" : `Locks in ${lockIn(lk)}.`;
      return el("article", { class: "dc-row" + (mine ? " on" : "") },
        el("h3", { text: r.label }), el("p", { class: "dc-sub", text: r.sub }),
        r.window ? el("p", { class: "dc-small dc-open-for" }, ...D.openForLines({ ...r.window, locksAt: r.locksAt, now }, hm).flatMap((t, i) => (i ? [el("br"), t] : [t]))) : null, btns,
        el("p", { class: "dc-small", "aria-live": "polite", text: note }));
    }));
  }
  function renderRibbon(st, now, weekLabel) {
    const rb = D.ribbon(st, now);
    $("dc-ribbon").replaceChildren(...rb.nodes.map((on, i) => el("li", { class: on ? "on" : "", "aria-label": `${D.WEEKDAYS[i]}: ${on ? "played" : "not played"}`, text: on ? "✓" : "·" })));
    const t = D.ribbonTitle(weekLabel, rb.title);
    $("dc-ribbon-text").textContent = D.ribbonLine(rb.played) + (t ? ` Title: ${t}.` : "");
  }
  /** UI Hub PR C: Play the rest as 2-column tiles (name + one short line), each a link to the game's own page. */
  const tile = (href, name, sub) => el("li", {}, el("a", { class: "dc-tile", href }, el("strong", { text: name }), el("span", { class: "dc-small", text: sub })));
  function renderRest(now, left, cap) {
    $("dc-rest-meter").textContent = left === null ? `Resets ${D.resetET(now)}` : D.meterLine(String(left), String(cap), D.resetET(now));
    const items = [
      ...rest.map((r) => tile(adapters.find((a) => a.game === r.game).href, r.gameName, `Game locking ${hm(r.locksAt)}`)),
      ...LINKS.map(([n, h, sub]) => tile(h, n, sub)),
    ];
    $("dc-rest-list").replaceChildren(...items);
  }
  /** One send takes up to 10 picks, sponsored or not (the sponsor's cap is 4.5 Mana a send). Who pays is said before Send. */
  const selfPayMin = () => { const v = sponsor && sponsor.selfPayMin; return typeof v === "string" && /^[0-9]{1,12}$/.test(v) ? BigInt(v) : null; };
  const payer = () => B.payerOf({ kind: W.kind, ownRc, selfPayMin: selfPayMin(), freeLeft: meter ? meter.left : null });
  const sponsoredNow = () => payer() === "sponsor";
  function renderBar(now, left, cap) {
    const n = basket.length;
    $("dc-send").textContent = !me() ? "Play free" : B.sendButton(n);
    $("dc-send").disabled = sending || (!!me() && (n === 0 || !picks));
    const groups = B.batches(basket, sponsoredNow());
    const asked = groups.reduce((sum, g) => { const m = D.manaForSend(sponsor, g.map(() => `${picksId}:${PICK}`)); return sum === null || m === null ? null : sum + m; }, 0n);
    const lines = n === 0 ? ["Make at least one call to send."]
      : [B.manaLine(asked, left === null ? null : String(left), cap === null ? null : String(cap), payer(), ownRc === null ? null : String(D.wholeMana(ownRc))), B.splitLine(groups.map((g) => g.length)), B.isFull(basket) ? B.fullScreen() : ""];
    $("dc-hint").textContent = [...lines, ...notes].filter(Boolean).join(" ") || D.COPY.sendHint;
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
  // One confirm for the whole basket. Locked picks are dropped first (with a note). One send takes up to 10 picks and
  // at most 4 games. Each pick is read strictly right before signing (a failed read keeps it in the basket,
  // never "no pick"). After the sends, every pick is read back: only picks the chain shows leave the basket.
  async function send() {
    if (!me()) { if (W && W.connect) { try { await W.connect(); } catch { /* the wallet says why */ } } return; }
    if (sending || !picks || !basket.length) return;
    const lk = B.dropLocked(basket, Date.now());
    for (const p of lk.dropped) notes.push(B.lockedLine(p, hm));
    basket = lk.picks; saveBasket();
    if (!basket.length) { render(); return; }
    const groups = B.batches(basket, sponsoredNow());
    // The confirm reads from the card, not from the saved (player-editable) words (RL7 L-1).
    const lines = basket.map((p) => { const r = card.find((x) => x.key === p.key); return r ? `${r.short || r.label}: ${r.shown(p.choice)}` : `${p.label}: ${p.shown}`; });
    const split = B.splitLine(groups.map((g) => g.length));
    if (split) lines.push(split);
    if (!(await pop(D.confirmTitle(basket.length), lines, [[D.COPY.send, true, true], [D.COPY.cancel, false, false]]))) return;
    sending = true; notes.length = 0; render();
    const tried = [], unreadNames = [];
    let stop = null;
    try {
      for (const g of groups) {
        const capped = D.capGames(g);            // the rest of a 5th game waits in the basket for the next send
        const items = [];
        for (const p of capped.now) {
          const r = card.find((x) => x.key === p.key);
          if (!r) continue;                      // not on the card now: it stays in the basket
          if (!r.choices.some((c) => String(c.value) === String(p.choice))) continue;   // a saved pick is player-editable: only a choice this card offers is ever signed (RL7 L-1)
          let existing;
          try { existing = await readPicksNumber(r.game, Number(r.round)); } catch { unreadNames.push(r.gameName); continue; }
          if (existing != null) continue;        // picked elsewhere meanwhile: the card never changes a pick
          items.push({ key: p.key, label: p.label, op: await r.makeOp(p.choice), existing: null, wanted: p.choice, open: true, locksAt: r.locksAt, resultAt: r.resultAt });
        }
        const plan = SP.plan(items);
        if (!plan.fresh.length) continue;
        const need = D.manaForSend(sponsor, plan.fresh.map(() => `${picksId}:${PICK}`));
        if (W.kind === "guest" && meter && need !== null && need > meter.left) { stop = D.manaCap(String(D.wholeMana(meter.cap)), D.resetET(Date.now())); break; }
        await SP.send(W, { ...plan, changes: [] }, { label: "Tonight's card", stillOpen: (it) => it.locksAt - Date.now() >= D.LOCK_HIDE_MS });
        tried.push(...plan.fresh);
        if (meter && need !== null) meter = { ...meter, left: meter.left > need ? meter.left - need : 0n };
      }
    } catch (e) {
      stop = D.plainError(e, meter ? String(D.wholeMana(meter.cap)) : null, D.resetET(Date.now()));
    }
    // Read every tried pick back from the chain: only what it shows leaves the basket.
    const confirmed = [];
    for (const it of tried) {
      const r = card.find((x) => x.key === it.key);
      try { if (r && (await readPicksNumber(r.game, Number(r.round))) === String(it.wanted)) confirmed.push(it.key); } catch { /* not confirmed yet: it stays */ }
    }
    basket = B.afterSend(basket, confirmed); saveBasket();
    let st = loadState();
    if (confirmed.length) { st = D.markPlayed(st, Date.now()); saveState(st); }   // a partial send counts as played today
    const inLines = tried.filter((it) => confirmed.includes(it.key)).map((it) => `✓ ${it.label}`);
    const waitLines = tried.filter((it) => !confirmed.includes(it.key)).map((it) => `Not confirmed yet: ${it.label}. It stays in your picks; check My activity before you send it again.`);
    const back = D.soonestResult(tried.filter((it) => confirmed.includes(it.key)).map((it) => it.resultAt));
    await pop(confirmed.length ? D.sentTitle(confirmed.length) : "The send didn't finish", [
      ...inLines, ...waitLines,
      confirmed.length ? D.sentStreak(D.streakOf(st, Date.now())) : null,
      back ? D.comeBack(hm(back)) : null,
      basket.length ? B.waitingLine(basket.length) : null,
      unreadNames.length ? `Couldn't check your current ${unreadNames[0]}, so that pick stays in your picks. Try again in a moment.` : null,
      stop,
      !tried.length && !stop && !unreadNames.length ? "Nothing was sent: those picks don't match an open call right now." : null,   // true here: nothing was signed
    ]);
    sending = false; await refresh();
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
