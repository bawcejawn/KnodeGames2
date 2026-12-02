/* me.html: "My profile" (M-890 B1, D-957/D-958). One screen: the wallet's name, level, points and place in every game,
   and a link to share it. It shows the connected wallet, or any wallet from ?a=<address> (chain data is public).
   Read-only: no transaction, no storage. Everything is set as text (names and numbers), never as HTML. */
(() => {
  "use strict";
  const W = window.KWallet, P = window.KPlayers;
  const $ = (id) => document.getElementById(id);
  const fmt = (x) => (typeof x === "number" && isFinite(x) ? x.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "–");
  const short = (a) => a.slice(0, 4) + "…" + a.slice(-4);
  const nameOf = (a) => (window.KNames ? window.KNames.of(a) : short(a));
  const say = (t) => { $("me-msg").textContent = t; };
  const fromLink = () => { try { const a = new URLSearchParams(location.search).get("a"); return a && P && P.ADDR.test(a) ? a : ""; } catch { return ""; } };
  const asked = () => lookup || fromLink();
  let shown = "", lookup = "";   // lookup = the wallet typed into the box ("" = the page's own wallet or the ?a= link)

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v == null) continue; if (k === "text") e.textContent = v; else e.setAttribute(k, v); }
    for (const c of kids) if (c) e.append(c);
    return e;
  }

  function gameRow(g) {
    const status = !g.readable ? "Couldn't read this game's board right now."
      : !g.played ? "Not played yet."
      : `${g.staked ? "Staked" : "Free play"}: ${fmt(g.weekPoints)} ${g.label.toLowerCase()} this week${g.weekPlace ? ` · place ${g.weekPlace} of ${g.weekPlayers}` : ""}`;
    return el("div", { class: "g" },
      el("span", { class: "mi", "aria-hidden": "true", text: g.icon }),
      el("div", { class: "gb" }, el("div", { class: "gn", text: g.name }), el("div", { class: "gs", text: status })),
      g.href ? el("a", { class: "btn", href: g.href, text: g.played ? "Open" : "Play" }) : null);
  }

  function draw(s, mine) {
    shown = s.address;
    $("me-name").textContent = mine ? "My profile" : nameOf(s.address);
    $("me-sub").textContent = mine ? nameOf(s.address) : "A Knode Games player. Everything here is public on the Koinos chain.";
    $("me-connect").hidden = !!W.address || !mine;
    $("me-copy-addr").hidden = false; $("me-share").hidden = false;
    $("me-share").textContent = mine ? "Share my profile" : "Share this profile";   // R4-91: someone else's profile is not "my" profile
    $("me-games-h").textContent = mine ? "Your games this week" : "Games this week";
    $("me-level").hidden = false; $("me-games").hidden = false;
    $("me-lvl-n").textContent = String(s.level);
    $("me-lvl-t").textContent = `Level ${s.level}`;
    $("me-lvl-s").textContent = s.next === null ? "Top level reached." : `${fmt(s.toNext)} more points to level ${s.level + 1}.`;
    $("me-pts").textContent = fmt(s.totalPoints);
    $("me-gp").textContent = String(s.gamesPlayed);
    const best = s.games.filter((g) => g.weekPlace).sort((a, b) => a.weekPlace - b.weekPlace)[0];
    $("me-best").textContent = best ? `#${best.weekPlace}` : "–";
    const shownGames = s.games.filter((g) => g.played).concat(s.games.filter((g) => !g.played));
    $("me-list").replaceChildren(...shownGames.map(gameRow));
  }

  async function render() {
    const a = asked(), mine = !a;
    const who = a || (W && W.address) || "";
    if (!who) {
      $("me-name").textContent = "My profile";
      $("me-sub").textContent = "Connect your wallet to see your points and your place in every game.";
      $("me-connect").hidden = false; $("me-copy-addr").hidden = true; $("me-share").hidden = true;
      $("me-level").hidden = true; $("me-games").hidden = true; shown = "";
      return;
    }
    say("Loading…");
    try { draw(await P.statsFor(who), mine); say(""); }
    catch { say("Couldn't load the boards right now. Try again in a moment."); }
  }

  const link = () => `${location.origin}${location.pathname.replace(/[^/]*$/, "")}me.html?a=${shown}`;
  async function copy(text, ok) {
    try { await navigator.clipboard.writeText(text); say(ok); }
    catch { say("Couldn't copy here. Select it and copy by hand."); }
  }
  // Look up any player: a wallet address (checked, so a typo is caught) or a Knode Games name / @name.
  const findMsg = (t) => { $("me-find-msg").textContent = t; };
  async function find() {
    const q = $("me-q").value.trim();
    if (!q) { findMsg("Type a name, an @name or an address."); return; }
    let a = "";
    if (/^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(q)) {
      if (!(await P.isKoinosAddress(q))) { findMsg("That doesn't look like a real Koinos address. Check it for a typo."); return; }
      a = q;
    } else a = P.findByName(q);
    if (!a) { findMsg("No player with that name. Check the spelling, or paste the wallet address."); return; }
    findMsg(""); lookup = a; $("me-back").hidden = false;
    try { history.replaceState(null, "", `?a=${a}`); } catch { /* the address bar stays as it is */ }
    render();
  }
  $("me-go").addEventListener("click", find);
  $("me-q").addEventListener("keydown", (e) => { if (e.key === "Enter") find(); });
  $("me-back").addEventListener("click", () => { lookup = ""; $("me-q").value = ""; $("me-back").hidden = true; findMsg(""); try { history.replaceState(null, "", location.pathname); } catch {} render(); });
  $("me-connect").addEventListener("click", async () => { try { await W.connect(); } catch (e) { say(String((e && e.message) || e)); } });
  $("me-copy-addr").addEventListener("click", () => shown && copy(shown, "Address copied."));
  $("me-share").addEventListener("click", async () => {
    if (!shown) return;
    const url = link();
    if (navigator.share) { try { await navigator.share({ title: asked() ? "A Knode Games profile" : "My Knode Games profile", url }); return; } catch { /* cancelled: fall back to copy */ } }
    copy(url, "Link copied. Anyone with it can see this profile.");
  });
  if (W && W.subscribe) W.subscribe(() => { if (!asked()) render(); });
  if (fromLink()) $("me-back").hidden = false;
  render();
})();
