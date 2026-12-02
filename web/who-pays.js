/* Who pays the Mana (M-890 B4, D-958): one line at the top of every game page that says, in plain words, who pays for your
   plays and whether Knode Games' free Mana is available right now. Shared by all game pages (before this, only Block X
   said it). Mana is what a Koinos transaction uses instead of a fee; the Mana sponsor is a wallet that pays it for free plays.
   Read-only: three chain reads (the sponsor's settings and today's use), repeated at most every 5 minutes. No wallet
   action, no storage. Text only. */
(() => {
  "use strict";
  const SPONSOR = "1ByDDSBUzy5zkRceELc54Jh8i41yNRoKt8";
  const LOW = 0.9;   // 90% of today's budget used = "running low"

  /** The two sentences for a wallet kind and the sponsor's state ("ok" | "low" | "used" | "off" | "unknown"). Pure. */
  function words(kind, state) {
    const who = kind === "guest" ? "Free: Knode Games' Mana sponsor pays for your plays."
      : kind === "vault" ? "KOIN Vault chooses who pays the Mana for each play."
      : kind === "kondor" ? "Free when Knode Games' Mana sponsor can pay. If it can't, your wallet asks to use your own Mana."
      : "Free to play: Knode Games' Mana sponsor pays the Mana. Connect a wallet or play as a guest.";
    const now = state === "ok" ? "Free plays are available right now."
      : state === "low" ? "Free plays are running low today."
      : state === "used" ? "Free plays are used up for today. They come back at 00:00 UTC. " + (kind === "kondor" || kind === "vault" ? "Your own Mana still works." : "Connect a wallet to keep playing.")
      : state === "off" ? "The free plays are switched off right now, so your wallet pays with its own Mana."
      : "";
    return { who, now };
  }
  /** The sponsor's state from its settings and today's use (all base units as strings). Free-pool wallets (guests) use the free budget too. */
  function stateOf(cfg, total, free, kind, today) {
    if (!cfg) return "unknown";
    if (cfg.enabled !== true) return "off";   // R4-93: the chain leaves a false flag out, so "not true" means switched off
    const used = (u) => (u && String(u.day) === today ? BigInt(u.used_day || "0") : 0n);
    const checks = [[BigInt(cfg.max_mana_per_day || "0"), used(total)]];
    if (kind === "guest" || !kind) checks.push([BigInt(cfg.max_mana_free_day || "0"), used(free)]);
    let low = false;
    for (const [cap, u] of checks) { if (cap <= 0n) continue; if (u >= cap) return "used"; if (Number((u * 1000n) / cap) / 1000 >= LOW) low = true; }
    return low ? "low" : "ok";
  }
  if (typeof window === "undefined" || typeof document === "undefined") { if (typeof module !== "undefined") module.exports = { words, stateOf }; return; }
  window.KWhoPays = { words, stateOf };
  if (!document.querySelector("main")) return;

  const W = window.KWallet, lib = window.koilib || window.koinos;
  let state = "unknown", box = null, inBox = false;
  const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null) continue; if (k === "text") e.textContent = v; else e.setAttribute(k, v); } for (const c of kids) if (c) e.append(c); return e; };

  function paint() {
    const w = words(W && W.address ? W.kind : "", state);
    if (!box) {
      if (!document.getElementById("wp-css")) {
        const s = document.createElement("style"); s.id = "wp-css";
        s.textContent = ".wp{margin:10px 0;padding:10px 14px;border:1px solid var(--line);border-left:4px solid var(--mint);border-radius:var(--r-sm);background:var(--surface);font-size:14px}"
          + ".wp{min-height:110px}.wp.low{border-left-color:var(--sun)}.wp.used,.wp.off{border-left-color:var(--rose)}.wp b{display:block}"
          // D-1026: inside the game page's one notice box, the line is a second paragraph under a thin rule, not a second box.
          + ".wp-in{margin:8px 0 0;padding:8px 0 0;border:0;border-top:1px solid var(--line);border-radius:0;background:none;min-height:44px;font-size:14px}"
          + ".wp-in.low{border-top-color:var(--sun)}.wp-in.used,.wp-in.off{border-top-color:var(--rose)}";
        document.head.append(s);
      }
      box = el("div", { class: "wp", role: "status", "aria-live": "polite" });
      const anchor = document.querySelector("main .page-box") || document.querySelector("main h1");
      if (anchor && anchor.tagName === "ASIDE" && anchor.append) { inBox = true; anchor.append(box); }   // D-1026: one notice box above the game
      else if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor.nextSibling);
      else document.querySelector("main").prepend(box);
    }
    box.className = inBox ? `wp-in ${state}` : `wp ${state}`;
    box.replaceChildren(...[el("b", { text: w.who }), w.now ? el("span", { text: " " + w.now })   /* RL3 nit: a space between the two sentences */ : null].filter(Boolean));   // R4-93: a null child would show the word "null"
  }

  async function read() {
    try {
      const RPCS = ["https://koinos.armana.io", "https://api.koinosblocks.com"]; if (Math.random() < 0.5) RPCS.reverse();
      const U64 = { type: "uint64", options: { jstype: "JS_STRING" } };
      const types = { nested: { t: { nested: {
        empty: { fields: {} },
        usage: { fields: { day: { ...U64, id: 1 }, used_day: { ...U64, id: 2 }, week: { ...U64, id: 3 }, used_week: { ...U64, id: 4 } } },
        config: { fields: { enabled: { type: "bool", id: 1 }, max_mana_per_day: { ...U64, id: 8 }, max_mana_free_day: { ...U64, id: 11 } } },
      } } } };
      const c = new lib.Contract({ id: SPONSOR, provider: new lib.Provider(RPCS), abi: { methods: {
        get_config: { entry_point: 0xbc4fcdd4, argument: "t.empty", return: "t.config", read_only: true },
        get_total_usage: { entry_point: 0x49cdf951, argument: "t.empty", return: "t.usage", read_only: true },
        get_free_usage: { entry_point: 0x73b615e1, argument: "t.empty", return: "t.usage", read_only: true },
      }, koilib_types: types } });
      const [cfg, total, free] = await Promise.all([c.functions.get_config({}), c.functions.get_total_usage({}), c.functions.get_free_usage({})]);
      const today = String(Math.floor(Date.now() / 86400000));   // the sponsor counts by UTC day
      state = stateOf(cfg.result, total.result, free.result, W && W.address ? W.kind : "", today);
    } catch { state = "unknown"; }
    paint();
  }
  if (W && W.subscribe) W.subscribe(paint);
  paint();
  if (lib && lib.Contract) { read(); setInterval(() => { if (!document.hidden) read(); }, 300000); }
})();
