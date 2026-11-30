/* The players strip (M-890 B3, D-958): how many players each game has, and in total, staked and free. A shared piece: put
   <div data-players-strip></div> on any page and load player-data.js, then this file. Real numbers always; under 10 the
   strip says "Be one of the first" instead of a small number. Counts come from stats-data/stats.json (players.byGame, Daily Questions included) and each game's board for the staked / free split. Read-only; text only. */
(() => {
  "use strict";
  const P = window.KPlayers;
  const hosts = document.querySelectorAll("[data-players-strip]");
  if (!P || !hosts.length) return;
  if (!document.getElementById("ps-css")) {
    const s = document.createElement("style"); s.id = "ps-css";
    s.textContent = ".ps{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-lg);padding:14px 16px;margin:14px 0}"
      + ".ps-t{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 14px}.ps-n{font-family:var(--display);font-weight:800;font-size:26px}"
      + ".ps-s{color:var(--muted);font-size:14px}.ps-g{display:flex;gap:6px;overflow-x:auto;margin-top:10px;padding-bottom:2px;-webkit-overflow-scrolling:touch}"
      + ".ps-g a{flex:none;display:flex;gap:6px;align-items:center;padding:6px 11px;border:1px solid var(--line);border-radius:99px;font-size:13px;color:var(--ink);text-decoration:none;white-space:nowrap}"
      + ".ps-g b{font-variant-numeric:tabular-nums}";
    document.head.append(s);
  }
  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v == null) continue; if (k === "text") e.textContent = v; else e.setAttribute(k, v); }
    for (const c of kids) if (c) e.append(c);
    return e;
  };
  const plural = (n, w) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;

  async function draw(host) {
    host.className = "ps"; host.setAttribute("aria-live", "polite");
    host.replaceChildren(el("div", { class: "ps-s", text: "Counting players…" }));
    let c;
    try { c = await P.counts(); } catch { host.replaceChildren(el("div", { class: "ps-s", text: "Couldn't count players right now." })); return; }
    const big = c.totalAll >= 10 ? plural(c.totalAll, "player") : P.countText(c.totalAll);
    const week = c.totalWeek >= 10
      ? `This week: ${plural(c.totalStaked, "staked player")} · ${plural(c.totalFree, "free player")}`
      : "Join this week's boards: free to play.";
    host.replaceChildren(
      el("div", { class: "ps-t" }, el("span", { class: "ps-n", text: big }), el("span", { class: "ps-s", text: c.totalAll >= 10 ? "have played Knode Games" : "" })),
      el("div", { class: "ps-s", text: week }),
      el("div", { class: "ps-g" }, ...c.games.filter((g) => g.readable).map((g) => {
        const href = /^[a-z0-9-]+\.html(#[a-z0-9-]+)?$/.test(g.href || "") ? g.href : null;
        const chip = el(href ? "a" : "span", { href }, el("span", { "aria-hidden": "true", text: g.icon }), el("span", { text: g.name }), el("b", { text: g.week >= 10 ? g.week.toLocaleString("en-US") : "Be one of the first" }));
        chip.title = g.staked === null ? `${g.name}: ${plural(g.week, "player")} this week` : `${g.name}: ${plural(g.staked, "staked player")} and ${plural(g.free, "free player")} this week; ${plural(g.all, "player")} in all`;
        return chip;
      })));
  }
  hosts.forEach(draw);
})();
