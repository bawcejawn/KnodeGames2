/* Knode Games: "The Knode pool" card (owner, 12 Nov: "VHP funds ... needs a better home"; it is called the pool).
   One card for the whole platform, not for one game: the players' stake first (Vault M-896: never added to the seed), the seed shown separately,
   how the stake is split across the games, the block rewards the pool has made this week, and the time left. It reads
   stats.json (the hourly public summary, via stats.js): no chain reads, no wallet, nothing stored. `rewards.soFar`
   (VHP after the 5% fee) and `seed.vhp` are shown only once the stats file carries them. Every value is checked and
   drawn with textContent. */
(() => {
  "use strict";
  const num = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 1e12;
  const fmt = (n, d = 0) => Number(n).toLocaleString(undefined, { maximumFractionDigits: d });
  const vhp = (n) => (n >= 10000 ? fmt(Math.round(n)) : fmt(n, n < 100 ? 2 : 0));
  const left = (ms) => { const m = Math.max(1, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m}m`; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const weekName = (s) => (window.KWeeks && s.week && Number.isInteger(s.week.vault) ? window.KWeeks.label(s.week.vault) : window.KWeeks && s.week ? window.KWeeks.label(window.KWeeks.of(s.week.start)) : "This week");

  /** What the card shows, from a checked stats file: { week, staked, games, rewards, blocks, endsAt } or null. */
  function model(s, now = Date.now()) {
    if (!s || !s.staked || !num(s.staked.total) || !s.week) return null;
    const games = (s.staked.games || []).filter((g) => g && num(g.vhp) && g.vhp > 0 && typeof g.name === "string").sort((a, b) => b.vhp - a.vhp);
    const fresh = now < s.week.end && now - Date.parse(s.updated) < 6 * 3600000;   // last week's or an old figure is never shown as this week's
    const r = fresh && s.rewards && num(s.rewards.soFar) && (s.rewards.week === undefined || s.rewards.week === (s.week.vault ?? s.rewards.week)) ? s.rewards.soFar : null;
    const seed = s.seed && num(s.seed.vhp) ? s.seed.vhp : null;
    // #85/#391: each staked game's slice of THIS week, from the stake counted for the vault week (never the stake now); `rolled` is
    // what earlier weeks carried in with no staked winner. A game that doesn't earn this week counts 0 and is left out.
    const cnt = (g) => (g.counted && num(g.counted.vhp) ? g.counted.vhp : 0);
    const cTotal = (s.staked.games || []).reduce((t, g) => t + (g && typeof g.name === "string" ? cnt(g) : 0), 0);
    const rows = cTotal > 0 ? (s.staked.games || []).filter((g) => g && typeof g.name === "string" && cnt(g) > 0)
      .map((g) => ({ name: g.name, share: cnt(g) / cTotal, vhp: r === null ? null : (r * cnt(g)) / cTotal, rolled: num(g.rolled) && g.rolled > 0 ? g.rolled : 0 })).sort((a, b) => b.share - a.share) : [];
    return { rows, week: weekName(s), staked: s.staked.total, seed, games, rewards: r, blocks: s.blocks && Number.isInteger(s.blocks.vault24h) ? s.blocks.vault24h : null, endsAt: now < s.week.end ? s.week.end : null, updated: s.updated };
  }
  function stat(value, label, sub) { const d = el("div", "vc-stat"); d.append(el("b", null, value), el("span", null, label)); if (sub) d.append(el("small", null, sub)); return d; }

  /** Draw the card into `box`. Returns false (and hides the box) when there is nothing true to show. */
  function draw(box, s, now = Date.now()) {
    if (!box) return false;
    const m = model(s, now);
    if (!m || !(m.staked > 0)) { box.hidden = true; return false; }
    const head = el("div", "vc-head");
    const img = el("img", "vc-blocky"); img.src = "media/blocky-happy.svg"; img.alt = ""; img.width = 56; img.height = 56;
    const t = el("div", "vc-title"); t.append(el("h2", null, "The Knode pool"), el("p", null, "All staked VHP sits in one pool that makes blocks for every game."));
    head.append(img, t, el("span", "vc-week", m.week));
    const stats = el("div", "vc-stats");
    // Vault M-896 §2 (UI Hub, M-889 item 8): the players' real stake leads, in Vault's words; the seed is never added into it.
    const lead = el("p", "vc-lead");
    lead.append("Players' stake: ", el("b", null, `${vhp(m.staked)} VHP`), ` in ${m.games.length} ${m.games.length === 1 ? "game" : "games"}.`);
    // No placeholder: the tile appears only when the hourly update carries the figure, so nothing ever sits on "Counting…".
    if (m.rewards !== null) stats.append(stat(`${vhp(m.rewards)} VHP`, "block rewards this week so far", "after the flat 5% fee, shared by stake"));
    if (m.endsAt) stats.append(stat(left(m.endsAt - now), "left in the week", "rewards are shared when it closes"));
    if (m.blocks !== null) stats.append(stat(fmt(m.blocks), "blocks made, last 24 h", "they fund the rewards"));
    const split = el("div", "vc-split");
    split.append(el("h3", null, "How the rewards are shared"), el("p", "vc-sub", "Each game's part of the rewards matches its part of the players' stake."));
    const bar = el("div", "vc-bar"); bar.setAttribute("role", "img");
    const total = m.games.reduce((t2, g) => t2 + g.vhp, 0) || 1, legend = el("ul", "vc-legend");
    m.games.forEach((g, i) => {
      const share = g.vhp / total, seg = el("i", `vc-seg c${i % 8}`); seg.style.flexGrow = String(Math.max(share, 0.01));
      bar.append(seg);
      const li = el("li"); const dot = el("span", `vc-dot c${i % 8}`); dot.setAttribute("aria-hidden", "true");
      li.append(dot, el("span", "vc-gn", g.name), el("b", null, `${share < 0.01 ? "<1" : fmt(share * 100, share < 0.1 ? 1 : 0)}%`), el("small", null, `${vhp(g.vhp)} VHP`));
      legend.append(li);
    });
    bar.setAttribute("aria-label", m.games.map((g) => `${g.name} ${fmt((g.vhp / total) * 100, 1)}%`).join(", "));
    split.append(bar, legend);
    // This week's rewards by game (UI mock of 5 Dec, Vault's wording). Estimates for the whole game, never a per-person figure.
    let rw = el("span");
    if (m.rows.length) {
      rw = el("div", "vc-rw");
      rw.append(el("h3", null, "This week's rewards by game"));
      rw.append(el("p", "vc-rw-lbl", m.rewards !== null ? `${vhp(m.rewards)} VHP so far, not final. It changes until the week closes.` : "Each staked game's slice of the weekly rewards. The amounts show once the hourly update has them."));
      const stack = el("div", "vc-bar"); stack.setAttribute("aria-hidden", "true");
      m.rows.forEach((g, i) => { const seg = el("i", `vc-seg c${i % 8}`); seg.style.flexGrow = String(Math.max(g.share, 0.01)); stack.append(seg); });
      rw.append(stack);
      m.rows.forEach((g, i) => {
        const row = el("div", "vc-row");
        const pc = `${g.share < 0.01 ? "<1" : fmt(g.share * 100, g.share < 0.1 ? 1 : 0)}%`;
        row.append(el("b", "vc-rn", g.name), el("span", "vc-rv", g.vhp === null ? pc : `about ${vhp(g.vhp)} VHP`));
        const bar = el("div", "vc-rbar"); const fill = el("i", `c${i % 8}`); fill.style.width = `${Math.max(g.share * 100, 1)}%`; bar.append(fill); row.append(bar);
        row.append(el("span", "vc-rs", `${pc} of the counted stake · so far`));
        if (g.rolled > 0) row.append(el("span", "vc-rc", `plus ${vhp(g.rolled)} VHP carried from earlier weeks (no staked winner then)`));
        rw.append(row);
      });
      rw.append(el("p", "vc-rw-note", "Shared by everyone staked in this game who wins. More stake here means a smaller slice each. If a game has no staked winner, its part carries into that game's next week."));
      rw.append(el("p", "vc-rw-free", "Free-game prizes: 2 VHP for 1st and 1 VHP for 2nd on each free game, paid from the seed's part, smaller in a week it is short."));
      rw.append(el("p", "vc-rw-note", "These are estimates for the whole game, not for any one player. The final amounts are set when the week closes. Your own stake can be withdrawn at any time."));
    }
    const foot = el("p", "vc-foot", "Each week's rewards, after the flat 5% fee, pay the free-game prizes (2 VHP and 1 VHP) first, then are split across the staked games by each game's share of the players' stake. Your VHP is never spent: you can withdraw it any time.");
    // The seed, shown separately (Vault M-896 §2, words exactly). The number is read from the vault (totals.seed_vhp, hourly in
    // stats.json), never typed in; with no figure the block is left out.
    let seedBox = null;
    if (m.seed !== null) {
      seedBox = el("p", "vc-seed");
      seedBox.append("Platform seed: ", el("b", null, `${vhp(m.seed)} VHP`), ". The seed is owned by the platform and doesn't play. Its share of the block rewards pays the weekly free prizes first. The rest goes to the players who stake.");
    }
    box.replaceChildren(head, lead, stats, m.games.length && !m.rows.length ? split : el("span"), rw, ...(seedBox ? [seedBox] : []), foot);
    box.hidden = false;
    return true;
  }
  async function mount(id) {
    const box = document.getElementById(id);
    if (!box || !window.KStats || !window.KStats.load) return;
    draw(box, await window.KStats.load());
  }
  window.KVaultCard = { model, draw, mount };
  const start = () => { mount("vault-card"); };
  if (typeof document !== "undefined") { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start(); }
})();
