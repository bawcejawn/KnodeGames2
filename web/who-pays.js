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
    // RL3 (2 Dec 6:40 PM): with free Mana off, "Free to play. Mana paid by Knode Games." would contradict the rest.
    // RL4 (3 Dec): a guest or a visitor with no wallet has no Mana of its own, so they are told to connect one.
    if (state === "off") return { who: kind === "kondor" || kind === "vault" ? "Free Mana is off right now, so your own Mana pays." : "Free Mana is off right now. Connect a wallet to play.", now: "" };
    // RL6 audit #8 (owner 2:45 PM, 2 Dec): one short line under the title, not a box that pushes the game down.
    // The full "who pays" detail is shown next to Send on every page (INBOX rule 16).
    const who = kind === "vault" ? "KOIN Vault chooses who pays the Mana."
      : kind === "kondor" ? "Free while Knode Games' free Mana lasts, then your own Mana (a wallet with 25+ Mana of its own pays first)."
      : "Free to play. Mana paid by Knode Games.";
    const now = state === "low" ? "Free Mana is running low today."
      : state === "used" ? "Free Mana is used up until " + resetTime() + "." + (kind === "kondor" || kind === "vault" ? " Your own Mana still works." : " Connect a wallet to keep playing.")
      : state === "off" ? "Free Mana is off right now, so your own Mana pays."
      : "";
    return { who, now };
  }
  /** When the sponsor's day starts again (00:00 UTC), in ET, e.g. "7:00 PM ET" (8:00 PM ET in summer). */
  function resetTime(now) {
    const d = new Date(now == null ? Date.now() : now); d.setUTCHours(24, 0, 0, 0);
    try { return d.toLocaleString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET"; } catch (e) { return "7:00 PM ET"; }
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
  if (typeof window === "undefined" || typeof document === "undefined") { if (typeof module !== "undefined") module.exports = { words, stateOf, resetTime }; return; }
  window.KWhoPays = { words, stateOf, resetTime };
  if (!document.querySelector("main")) return;

  const W = window.KWallet, lib = window.koilib || window.koinos;
  let state = "unknown", box = null;
  const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null) continue; if (k === "text") e.textContent = v; else e.setAttribute(k, v); } for (const c of kids) if (c) e.append(c); return e; };

  function paint() {
    const w = words(W && W.address ? W.kind : "", state);
    if (!box) {
      if (!document.getElementById("wp-css")) {
        const s = document.createElement("style"); s.id = "wp-css";
        // RL6 audit #8: one quiet line right under the title (site variables only); a small dot shows low / used / off.
        s.textContent = ".wp{margin:2px 0 12px;font-size:14px;color:var(--muted);min-height:22px;line-height:1.5}.wp b{font-weight:600}"
          + ".wp::before{content:'';display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--mint);margin-right:8px;vertical-align:middle}"
          + ".wp.low::before{background:var(--sun)}.wp.used::before,.wp.off::before{background:var(--rose)}"
          // RL3 (2 Dec 8:32 PM) + RL6: on the four dark page tops the grey line was unreadable in light mode
          // (Race 1.45:1, Bracket 1.4:1, Fantasy 1.95:1, More or Fewer 1.2:1). A small pill in the card colour: about 17:1.
          + ":is(.fx-hero-copy,.rc-hero,.bk-hero,.ou-hero) .wp{display:inline-block;background:var(--surface);color:var(--ink);padding:2px 10px;border-radius:999px}";
        document.head.append(s);
      }
      box = el("p", { class: "wp", role: "status", "aria-live": "polite" });
      // RL6 audit #8: always right under the page title (replaces D-1026's second paragraph in the notice box).
      const anchor = document.querySelector("main h1");
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor.nextSibling);
      else document.querySelector("main").prepend(box);
    }
    box.className = `wp ${state}`;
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
