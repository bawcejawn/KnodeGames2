/* Phone navigation: the bottom tab bar (Games · Leaders · Results · Swap · More, written by tools/site-nav.mjs) and the "More" sheet with every other page.
   Marks the tab for the page you're on, and opens/closes the sheet. No storage, no network. Also adds the small "Share this game" link (D-1112). */
(function () {
  "use strict";
  const bar = document.querySelector(".tabbar");
  const sheet = document.getElementById("more-sheet");
  if (!bar) return;
  const btn = bar.querySelector(".tb-more");

  // A link's "place": its file, plus the view for index.html (#play, #leaderboard, ...; no hash = the welcome page).
  const place = (u) => {
    const file = u.pathname.split("/").pop() || "index.html";
    if (file !== "index.html") return file;
    const view = (u.hash || "").slice(1).split("/")[0];
    return "index.html#" + (["play", "leaderboard", "results", "how", "welcome"].includes(view) ? view : "welcome");
  };

  function mark() {
    const here = place(location);
    let inSheet = false;
    document.querySelectorAll(".tabbar a, .more-panel a, .tabs a").forEach((a) => {
      const on = place(new URL(a.getAttribute("href"), location.href)) === here;
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
      if (on && a.closest(".more-panel")) inSheet = true;
    });
    if (btn) btn.classList.toggle("on", inSheet);
    // A dropdown is lit when the page you're on is inside it.
    document.querySelectorAll(".tabs .dd").forEach((d) => d.classList.toggle("on", !!d.querySelector('a[aria-current="page"]')));
  }

  function open(yes) {
    if (!sheet || !btn) return;
    sheet.hidden = !yes;
    btn.setAttribute("aria-expanded", String(yes));
    document.documentElement.classList.toggle("sheet-open", yes);
  }

  if (btn && sheet) {
    btn.addEventListener("click", () => open(sheet.hidden));
    // Tapping outside the panel, or any link in it, closes the sheet.
    sheet.addEventListener("click", (e) => { if (e.target === sheet || e.target.closest("a")) open(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !sheet.hidden) { open(false); btn.focus(); } });
    // Turning the phone or widening the window past the phone layout closes it too.
    window.addEventListener("resize", () => { if (!sheet.hidden && window.innerWidth > 760) open(false); });
  }

  // Top-menu dropdowns (<details>): one open at a time; an outside tap, Escape or picking a link closes them.
  const dds = [...document.querySelectorAll(".tabs .dd")];
  const closeAll = (except) => dds.forEach((d) => { if (d !== except) d.open = false; });
  dds.forEach((d) => {
    d.addEventListener("toggle", () => { if (d.open) closeAll(d); });
    d.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => { d.open = false; }));
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".tabs .dd")) closeAll(null); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && dds.some((d) => d.open)) { const o = dds.find((d) => d.open); closeAll(null); o.querySelector("summary").focus(); } });

  // Index switches views by hash; app.js also marks its own tabs, this runs after it so both agree.
  window.addEventListener("hashchange", () => setTimeout(mark, 0));
  window.addEventListener("pageshow", () => { open(false); mark(); });
  mark();
})();

/* Share link (D-1112, task #72): one small "Share this game ↗" link on each game page that shares THAT page.
   It goes at the end of the page's own links row ("Rules · … · Share this game ↗"), or as one quiet line at the end
   of the page when there is no row. It shares only origin + path: no query and no hash, so no wallet address, guest
   name or view (#results/…) can slip in. One fixed exception: Daily Questions lives on Home's #play view.
   Phone: the phone's own Share sheet. Computer: copies the link and says so. Neither: shows the link to copy.
   The words are each game's name and "short" line in web/games.json, copied here word for word (a test keeps them equal). */
(function () {
  "use strict";
  const GAMES = {
    "race.html": ["race", "Producer Race", "Pick the producer that wins each race."],
    "blockx.html": ["blockx", "Who Signs Block X", "Pick who signs the next milestone block."],
    "survivor.html": ["survivor", "Survivor", "One producer a day. Two lives. Outlast everyone."],
    "fantasy.html": ["fantasy", "Fantasy Producers", "Draft five producers and name a captain."],
    "golf.html": ["golf", "Block Golf", "Your places in every game set your score."],
    "bracket.html": ["bracket", "Producer Bracket", "Pick every winner in a weekly knockout."],
    "lastnode.html": ["lastnode", "Last Node Standing", "One node is knocked out each hour. Pick a survivor."],
    "vs.html": ["vs", "Knode Games VS", "Pick which producers beat our node."],
    "overunder.html": ["overunder", "More or Fewer", "Will a producer sign more or fewer blocks?"],
    "combo.html": ["combo", "Combo Card", "Put 2 to 10 picks on one card."],
    "daily-card.html": ["daily-card", "Tonight's card", "Tonight's picks, on one screen."],
    "index.html#play": ["questions", "Daily Questions", "Answer quick questions about block producers."],
    "games.html": ["all", "Knode Games", "Free prediction games on Koinos. Pick producers, blocks and races."],
  };
  const file = location.pathname.split("/").pop() || "index.html";
  const key = file === "index.html" ? "index.html#play" : file;
  const g = GAMES[key];
  const main = document.querySelector("main");
  if (!g || !main) return;
  const [id, name, short] = g;
  const url = location.origin + location.pathname + (id === "questions" ? "#play" : "");
  const text = id === "all" ? `Knode Games: ${short}` : `${name} on Knode Games: ${short}`;

  const a = document.createElement("a");
  a.className = "share-link";
  a.href = url;
  a.textContent = id === "all" ? "Share Knode Games ↗" : "Share this game ↗";
  const note = document.createElement("span");
  note.className = "share-note";
  note.setAttribute("role", "status");
  const say = (t) => { note.textContent = t; };
  a.addEventListener("click", (e) => {
    e.preventDefault();
    say("");
    if (navigator.share) { navigator.share({ title: name, text, url }).catch(() => { /* closed by the player */ }); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => { say(" Link copied."); setTimeout(() => say(""), 3000); }, () => say(` Copy this link: ${url}`));
      return;
    }
    say(` Copy this link: ${url}`);
  });

  const scope = id === "questions" ? document.getElementById("view-play") : main;
  if (!scope) return;
  const row = id === "questions" ? null : main.querySelector('p[class$="-links"]');
  if (row) { row.append(" · ", a, note); return; }
  const line = document.createElement("p");
  line.className = "share-line";
  line.append(a, note);
  scope.append(line);
})();
