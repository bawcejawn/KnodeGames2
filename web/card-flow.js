/* card-flow.js: the shared card flow for the question-style games (D-1094 card mode, D-1095 pick basket; UI Hub,
   Wed 2 Dec 2026). One card at a time: the player answers, the card leaves, the next arrives. Each answer goes into a
   basket on this device (NOT sent); a "Send my picks (N of 10)" bar is always in view (pinned at the bottom on a phone);
   at 10 the flow stops and asks for a send; after the last card an "All done, next in X" screen.

   The game owns everything about its picks: which card comes next, how a card looks, how picks are sent (it calls
   KWallet.sendBatch itself), and whether a pick is still open. This file never sends, never signs, never reads keys,
   uses no network and no HTML strings. Storage (one basket per wallet and game) is optional: with storage blocked the
   flow still works, the basket just lives as long as the page.

   Use:
     const flow = KCardFlow.mount(document.getElementById("cards"), {
       game: "moreorfewer",                       // basket key part
       wallet: () => KWallet.address || "",       // basket key part ("" = no wallet: answers wait, Send says Connect)
       max: 10,                                   // basket size that forces a send (D-1095: 10)
       next: (inBasket) => card | null,           // the next card not answered and not in the basket (inBasket[id]); same card until answered; null = done
       render: (card, answer) => Node,            // the card body; call answer(value, label) from its buttons
       stillOpen: (pick) => true,                 // false = locked: dropped with a note, never sent
       send: async (picks) => ({ sent: [ids], failed: [ids], cancelled, note }),   // the game sends with KWallet.sendBatch; cancelled = closed in the wallet; note = the page's own words after a send
       after: (res, nSent) => {},                 // optional: the page draws its own result box (streak, come-back time) after each send
       mana: (n) => KWallet.planBatch(ops),       // a promise of { line } (who pays + estimate) or a plain string; with none, the bar says "Who pays is shown before you send."
       doneText: () => "Next cards in 42 min",    // the All done screen's return time
       progress: () => ({ at: 3, of: 10, label: "this hour" }),  // optional progress strip
       connect: () => KWallet.connect(),          // optional: what Send does with no wallet
     });
     flow.refresh();   // after the game's data changes (new hour, wallet switch)
   A pick is { id, card, value, label, at }. `id` must be unique per card (the card's recipe). */
(function () {
  "use strict";
  var G = typeof window !== "undefined" ? window : globalThis;
  var MAX = 10;
  var WHO_PAYS_FALLBACK = "Who pays is shown before you send.";

  function el(tag, attrs) {
    var e = G.document.createElement(tag), k, v, i;
    for (k in attrs || {}) {
      if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
      v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "text") e.textContent = String(v);
      else if (k === "class") e.className = v;
      else if (k.slice(0, 2) === "on" && typeof v === "function") e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : String(v));
    }
    for (i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c != null && c !== false) e.append(c); }
    return e;
  }
  var store = {
    get: function (k) { try { return G.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { if (v == null) G.localStorage.removeItem(k); else G.localStorage.setItem(k, v); } catch (e) { /* storage blocked: the basket lives with the page */ } }
  };
  var raf = function (f) { return typeof G.requestAnimationFrame === "function" ? G.requestAnimationFrame(f) : setTimeout(f, 16); };
  function reduced() { try { return !!(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }

  /** Pure: the basket after one answer (an answer to a card already in the basket replaces it; never more than max). */
  function addPick(basket, pick, max) {
    var out = basket.filter(function (p) { return p.id !== pick.id; });
    if (out.length >= max) return { basket: basket, added: false };
    out.push(pick);
    return { basket: out, added: true };
  }
  /** Pure: the send bar's words. */
  function sendLabel(n, max, hasWallet) {
    if (!hasWallet) return n ? "Connect a wallet to send " + n + (n === 1 ? " pick" : " picks") : "Connect a wallet";
    return "Send my picks (" + n + " of " + max + ")";
  }
  /** Pure: a basket kept only from valid saved JSON (a bad or old value is ignored, never trusted). */
  function readBasket(raw, max) {
    var a;
    try { a = JSON.parse(raw || "[]"); } catch (e) { return []; }
    if (!Array.isArray(a)) return [];
    return a.filter(function (p) { return p && typeof p.id === "string" && p.id.length <= 200 && "value" in p; }).slice(0, max);
  }

  function mount(root, o) {
    if (!root || !o || typeof o.next !== "function" || typeof o.render !== "function" || typeof o.send !== "function") throw new Error("KCardFlow.mount needs a root and next, render and send.");
    var max = Number.isInteger(o.max) && o.max > 0 && o.max <= MAX ? o.max : MAX;
    var key = function () { var w = typeof o.wallet === "function" ? String(o.wallet() || "") : ""; return w ? "kg-basket:" + (o.game || "game") + ":" + w : ""; };
    var basket = [], note = "", busy = false;
    // RL3 #278 CHANGE: answers made before a wallet connects carry into the first wallet that connects (never lost);
    // a switch from wallet A to wallet B still shows B's own basket.
    var lastKey = null;
    var manaAsk = 0;   // Vault #302: only the newest who-pays answer is shown
    var load = function () { var k = key(); if (k === lastKey) return; var carry = lastKey === "" ? basket : []; lastKey = k; if (!k) { basket = carry; return; } var stored = readBasket(store.get(k), max), seen = {}; stored.forEach(function (p) { seen[p.id] = true; }); basket = stored.concat(carry.filter(function (p) { return !seen[p.id]; })).slice(0, max); save(); };
    var save = function () { var k = key(); if (k) store.set(k, basket.length ? JSON.stringify(basket) : null); };

    var strip = el("div", { class: "kg-flow-strip", "aria-hidden": "true" });
    var stage = el("div", { class: "kg-flow-stage", "aria-live": "polite" });
    var noteEl = el("p", { class: "kg-flow-note", role: "status" });
    var sendBtn = el("button", { type: "button", class: "btn btn-primary" });
    var manaEl = el("span", { class: "kg-flow-mana" });
    var bar = el("div", { class: "kg-flow-bar" }, sendBtn, manaEl);
    var listBody = el("ol", { class: "kg-flow-list" });
    var list = el("details", { class: "kg-more kg-flow-answers" }, el("summary", { text: "Your answers" }), listBody);
    root.classList.add("kg-flow");
    root.replaceChildren(strip, stage, noteEl, list, bar);

    function drawStrip() {
      var p = typeof o.progress === "function" ? o.progress() : null;
      if (!p || !(p.of > 0)) { strip.hidden = true; return; }
      strip.hidden = false;
      var dots = [], i;
      for (i = 0; i < Math.min(p.of, 24); i++) dots.push(el("i", { class: i < p.at ? "on" : null }));
      strip.replaceChildren(el("span", { class: "kg-flow-dots" }, ...dots), el("span", { class: "kg-flow-count", text: "Card " + Math.min(p.at + 1, p.of) + " of " + p.of + (p.label ? " " + p.label : "") }));
    }
    function drawBar() {
      var hasW = typeof o.wallet === "function" && !!o.wallet();
      sendBtn.textContent = sendLabel(basket.length, max, hasW);
      sendBtn.disabled = busy || (hasW && !basket.length);
      // INBOX rule 16 (RL6 #278): the bar always says who pays before Send; a page that gives no line gets the safe fallback.
      // RL3 + Vault #302: mana() may return a promise of { line } (KWallet.planBatch reads the chain) or a plain string.
      var got = basket.length && typeof o.mana === "function" ? o.mana(basket.length) : "";
      manaEl.textContent = basket.length ? WHO_PAYS_FALLBACK : "";
      var ask = ++manaAsk;   // newer refresh wins
      Promise.resolve(got).then(function (v) { if (ask === manaAsk && basket.length) manaEl.textContent = (v && typeof v === "object" ? v.line : v) || WHO_PAYS_FALLBACK; }, function () {});
      bar.classList.toggle("kg-flow-bar-full", basket.length >= max);
    }
    function drawList() {
      listBody.replaceChildren.apply(listBody, basket.map(function (p) { return el("li", { text: (p.label || String(p.value)) + " · waiting to send" }); }));
      list.hidden = !basket.length;
    }
    function show(node) {
      var old = stage.firstElementChild;
      var card = el("div", { class: "kg-flow-card" }, node);
      if (old && !reduced()) {
        old.classList.add("kg-flow-out");
        card.classList.add("kg-flow-in");
        setTimeout(function () { if (old.parentNode === stage) old.remove(); }, 220);
        stage.append(card);
        raf(function () { raf(function () { card.classList.remove("kg-flow-in"); }); });
      } else stage.replaceChildren(card);
    }
    function answer(card, value, label) {
      var r = addPick(basket, { id: String(card.id), card: card, value: value, label: label || String(value), at: Date.now() }, max);
      if (!r.added) { note = "Your " + max + " picks are ready. Send them to keep going."; return draw(); }
      basket = r.basket; note = ""; save(); draw();
    }
    function draw() {
      drawStrip(); drawBar(); drawList();
      noteEl.textContent = note;
      if (basket.length >= max) {
        show(el("div", { class: "kg-flow-full" }, el("h3", { text: "Your " + max + " picks are ready" }), el("p", { text: "Send them to keep going. Nothing is sent until you do." })));
        return;
      }
      var answered = {}; basket.forEach(function (p) { answered[p.id] = true; });
      var card = o.next(answered);
      if (!card) {
        var back = typeof o.doneText === "function" ? String(o.doneText() || "") : "";
        show(el("div", { class: "kg-flow-done" }, el("h3", { text: "All done" }),
          el("p", { text: basket.length ? "Send your picks so they count." : (back || "Come back later for more.") }), basket.length && back ? el("p", { class: "muted", text: back }) : null));
        return;
      }
      show(o.render(card, function (value, label) { answer(card, value, label); }));
    }
    async function doSend() {
      var hasW = typeof o.wallet === "function" && !!o.wallet();
      if (!hasW) { if (typeof o.connect === "function") { try { await o.connect(); } catch (e) { /* closed */ } refresh(); } return; }
      if (busy || !basket.length) return;
      var open = typeof o.stillOpen === "function" ? basket.filter(function (p) { return o.stillOpen(p); }) : basket.slice();
      var locked = basket.length - open.length;
      if (!open.length) { basket = []; save(); note = locked === 1 ? "That pick locked before it was sent, so it was dropped." : "Those picks locked before they were sent, so they were dropped."; return draw(); }
      busy = true; drawBar();
      var res = null;
      try { res = await o.send(open); } catch (e) { res = null; }
      busy = false;
      // D-1095: never lose a pick silently. Only picks the game reports as sent leave the basket.
      var sent = {}; ((res && res.sent) || []).forEach(function (id) { sent[id] = true; });
      var nSent = open.filter(function (p) { return sent[p.id]; }).length;
      basket = open.filter(function (p) { return !sent[p.id]; });
      save();
      note = !res ? "It didn't go through. Your picks are still here: try Send again." + (locked ? " " + locked + " locked and were dropped." : "")
        : basket.length ? nSent + " sent. " + basket.length + " didn't go through and " + (basket.length === 1 ? "is" : "are") + " still here: try Send again."
        : nSent + (nSent === 1 ? " pick sent." : " picks sent.") + (locked ? " " + locked + " locked and " + (locked === 1 ? "was" : "were") + " dropped." : "");
      // Daily Card ask (2 Dec): a wallet cancel is not a failure; the page may give its own note.
      if (res && res.cancelled && !nSent) note = "Cancelled in your wallet. Nothing was sent." + (locked ? " " + locked + " locked and " + (locked === 1 ? "was" : "were") + " dropped." : "");
      if (res && typeof res.note === "string" && res.note) note = res.note;
      draw();
      if (typeof o.after === "function") { try { o.after(res, nSent); } catch (e) { /* the page's own box; never breaks the flow */ } }
    }
    sendBtn.addEventListener("click", doSend);
    function refresh() {
      load();
      // RL7 #278 L-1: saved picks that locked while the player was away leave the basket (they can never be sent).
      if (typeof o.stillOpen === "function") { var before = basket.length; basket = basket.filter(function (p) { try { return o.stillOpen(p); } catch (e) { return false; } }); if (basket.length !== before) { save(); note = (before - basket.length) + (before - basket.length === 1 ? " pick locked while you were away and was dropped." : " picks locked while you were away and were dropped."); } }
      note = basket.length && !note ? basket.length + (basket.length === 1 ? " pick is" : " picks are") + " waiting to send." : note;
      draw();
    }
    refresh();
    return { refresh: refresh, basket: function () { return basket.slice(); }, send: doSend };
  }

  var api = { WHO_PAYS_FALLBACK: WHO_PAYS_FALLBACK, mount: mount, addPick: addPick, sendLabel: sendLabel, readBasket: readBasket, MAX: MAX };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.KCardFlow = api;
})();
