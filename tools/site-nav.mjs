// Writes the site's navigation into every page, so all pages stay the same. Edit the lists here, then run:
//   node tools/site-nav.mjs
// - TOP: the menu at the top (computers and tablets): Games ▾ · Leaderboards · Results · Stake · Tools ▾ · Rules ·
//   New to Koinos? (owner, 2026-10-28; Stake added and the Info menu removed, R-HUB-9 / R-HUB-10). Dropdowns are <details> menus (they work without JavaScript;
//   nav.js closes them on an outside tap or Escape).
// - TABS + MORE: the phone tab bar (Games · Leaders · Stake · Results · More; Swap moved into More's Tools, R-HUB-9)
//   and the "More" sheet,
//   grouped like the top menu (Play, Tools, Learn, About).
// - FOOT: the footer's links: only the few that belong at the bottom of every site (the rest is in the menus), plus
//   the quick tour now that the Info menu is gone.
// On index.html the question-game views are links to "#view" with data-view (app.js switches views in place);
// on every other page they link to "index.html#view".
import fs from "node:fs";

const ROOT = new URL("../web/", import.meta.url).pathname;

const I = {
  games: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"></rect><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"></rect><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"></rect><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"></rect>',
  play: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.6 6.7 19.4l1.2-6L3.4 9.3l6-.7z"></path>',
  race: '<path d="M5 21V4"></path><path d="M5 4h12l-2.5 4L17 12H5"></path>',
  swap: '<path d="M7 4L3 8l4 4"></path><path d="M3 8h14"></path><path d="M17 20l4-4-4-4"></path><path d="M21 16H7"></path>',
  leaders: '<path d="M6 20V10M12 20V4M18 20v-7"></path>',
  more: '<circle cx="5" cy="12" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><circle cx="19" cy="12" r="1.6"></circle>',
  results: '<path d="M9 11l3 3 8-8"></path><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"></path>',
  rules: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"></path><path d="M9 9h6M9 13h6"></path>',
  get: '<circle cx="12" cy="12" r="8.5"></circle><path d="M12 8v8M8 12h8"></path>',
  mana: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"></path>',
  pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"></path>',
  lookup: '<circle cx="11" cy="11" r="6.5"></circle><path d="M16 16l4.5 4.5"></path>',
  burn: '<path d="M12 21c-4 0-6.5-2.6-6.5-6 0-3.5 3-5.5 3.5-9 2 1.5 3 3 3 5 1-1 1.5-2 1.5-3.5 2.5 2 4.5 4.6 4.5 7.5 0 3.4-2.5 6-6 6z"></path>',
  welcome: '<circle cx="12" cy="12" r="9"></circle><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.3-2.5 3.8"></path><path d="M12 17.2v.1"></path>',
  install: '<path d="M12 4v11"></path><path d="M7.5 10.5L12 15l4.5-4.5"></path><path d="M5 20h14"></path>',
  blockx: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"></path><path d="M4 7.5l8 4.5 8-4.5M12 12v9"></path>',
  bracket: '<path d="M4 5h5v4H4zM4 15h5v4H4zM15 10h5v4h-5z"></path><path d="M9 7h3v10H9M12 12h3"></path>',
  golf: '<path d="M7 21V4l9 4-9 4"></path><path d="M4 21h8"></path>',
  fantasy: '<circle cx="12" cy="5" r="2"></circle><circle cx="5" cy="10" r="2"></circle><circle cx="19" cy="10" r="2"></circle><circle cx="8" cy="18" r="2"></circle><circle cx="16" cy="18" r="2"></circle>',
  combo: '<path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 6v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-6z"></path><path d="M14 5v14"></path>',
  vs: '<path d="M4 7h12l-3-3"></path><path d="M20 17H8l3 3"></path>',
  overunder: '<path d="M12 4v16"></path><path d="M7 9l5-5 5 5"></path><path d="M7 15l5 5 5-5"></path>',
  survivor: '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z"></path><path d="M9 12l2 2 4-4"></path>',
  lastnode: '<path d="M6 21V4"></path><path d="M6 5h11l-2.5 4 2.5 4H6"></path>',
  ruler: '<path d="M3 15.5l12.5-12.5 5.5 5.5L8.5 21z"></path><path d="M7.5 11l2.5 2.5M10.5 8l2 2M13.5 5l2.5 2.5"></path>',
  trust: '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z"></path>',
  stake: '<ellipse cx="12" cy="6" rx="7" ry="2.5"></ellipse><path d="M5 6v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6"></path><path d="M5 10v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-4"></path><path d="M5 14v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-4"></path>',
  name: '<circle cx="12" cy="12" r="3.5"></circle><path d="M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.3 6.7"></path>',
  terms: '<path d="M7 3h7l4 4v14H7z"></path><path d="M10 12h5M10 16h5"></path>',
  eco: '<circle cx="12" cy="12" r="3"></circle><circle cx="5" cy="6" r="2"></circle><circle cx="19" cy="6" r="2"></circle><circle cx="5" cy="18" r="2"></circle><circle cx="19" cy="18" r="2"></circle><path d="M9.8 10.4L6.5 7.4M14.2 10.4l3.3-3M9.8 13.6l-3.3 3M14.2 13.6l3.3 3"></path>',
  server: '<rect x="4" y="4" width="16" height="6.5" rx="1.5"></rect><rect x="4" y="13.5" width="16" height="6.5" rx="1.5"></rect><path d="M8 7.25h.01M8 16.75h.01"></path>',
};

// [label, link, icon]. A link starting with "#" is a question-game view on index.html.
export const TABS = [["Games", "games.html", "games"], ["Stake", "stake.html", "stake"], ["Leaders", "#leaderboard", "leaders"]];
// The More sheet, in groups (each group a heading, then its links).
export const MORE_GROUPS = [
  ["Play", [["Tonight's card", "daily-card.html", "play"], ["Daily Questions", "#play", "play"], ["Producer Race", "race.html", "race"], ["Who Signs Block X", "blockx.html", "blockx"], ["Producer Bracket", "bracket.html", "bracket"], ["Block Golf", "golf.html", "golf"], ["Fantasy Producers", "fantasy.html", "fantasy"], ["Last Node Standing", "lastnode.html", "lastnode"], ["Survivor", "survivor.html", "survivor"], ["Knode Games VS", "vs.html", "vs"], ["More or Fewer", "overunder.html", "overunder"], ["Combo Card", "combo.html", "combo"], ["Results", "#results", "results"], ["Rules", "#how", "rules"]]],
  ["Tools", [["Get VHP", "get.html", "get"], ["Get an @name", "names.html", "name"], ["Swap VHP → KOIN", "swap.html", "swap"], ["Burn KOIN", "burn.html", "burn"], ["Mana levels", "mana.html", "mana"], ["Producer lookup", "node.html", "lookup"], ["Run a node", "run-node.html", "server"], ["Network pulse", "pulse.html", "pulse"]]],
  ["Learn", [["New to Koinos?", "start.html", "welcome"], ["Ecosystem", "ecosystem.html", "eco"], ["New here? Quick tour", "#welcome", "welcome"], ["Ruler", "ruler.html", "ruler"]]],
  ["About", [["Install app", "install.html", "install"], ["Trust", "trust.html", "trust"], ["Fairness", "fairness.html", "trust"], ["Terms &amp; risks", "terms.html", "terms"]]],
];
export const MORE = MORE_GROUPS.flatMap(([, links]) => links);
// The top menu: a link, or a dropdown { label, items }. Add a new live game to the Games dropdown when it ships.
const TOOLS_ITEMS = [["Get VHP", "get.html"], ["Get an @name", "names.html"], ["Swap VHP → KOIN", "swap.html"], ["Burn KOIN", "burn.html"], ["Mana levels", "mana.html"], ["Producer lookup", "node.html"], ["Run a node", "run-node.html"], ["Network pulse", "pulse.html"]];
export const TOP = [
  { label: "Games", items: [["All games", "games.html"], ["Tonight's card", "daily-card.html"], ["Daily Questions", "#play"], ["Producer Race", "race.html"], ["Who Signs Block X", "blockx.html"], ["Producer Bracket", "bracket.html"], ["Block Golf", "golf.html"], ["Fantasy Producers", "fantasy.html"], ["Last Node Standing", "lastnode.html"], ["Survivor", "survivor.html"], ["Knode Games VS", "vs.html"], ["More or Fewer", "overunder.html"], ["Combo Card", "combo.html"]] },
  { label: "Leaderboards", link: "#leaderboard" },
  { label: "Stake", link: "stake.html" },
  { label: "More", items: [["Results", "#results"], ["Rules", "#how"], ["Ruler", "ruler.html"], ["New to Koinos?", "start.html"], ["Ecosystem", "ecosystem.html"], ...TOOLS_ITEMS] },
];
// "Play free" beside the wallet button on every page (owner, 9 Nov: yes; "it should take them to the producer race game,
// NOT THE QUESTIONS game"): straight to the Producer Race's pick list, where a guest plays free with no sign-up.
export const PLAY_FREE = "race.html#pick-zone";
export function playFree(file) {
  return `<a class="btn btn-play-free" href="${file === "race.html" ? "#pick-zone" : PLAY_FREE}">Play free</a>`;
}
// Rules opens on the page's own game where there is one.
const RULES_TAB = { "race.html": "race", "swap.html": "swap" };
export const FOOT = [["New here? Quick tour", "#welcome"], ["Trust", "trust.html"], ["Fairness", "fairness.html"], ["Terms &amp; risks", "terms.html"], ["Install app", "install.html"], ["Knode Games on X", "https://x.com/KnodeGames"], ["Source code", "https://github.com/bawcejawn/KnodeGames2"]];

// One icon per game everywhere (D-748): a game's link in the Games drop-down and the More sheet shows that game's emoji
// from web/games.json ("icon"), the same one as its Home tile and its All games card (tests/audit/site.game-icons.test.mjs).
const GAMES = JSON.parse(fs.readFileSync(ROOT + "games.json", "utf8")).games;
// Each icon is checked the same way games.js checks it (a short emoji, no letters or markup; a known colour), so a bad
// games.json entry stops the build instead of reaching every page (M-657 follow-up).
const ICON_ACCENTS = new Set(["blue", "violet", "mint", "sun", "hot"]);
for (const g of GAMES) {
  if (typeof g.icon !== "string") continue;
  if (!(g.icon.length >= 1 && g.icon.length <= 8 && !/[<>&"'A-Za-z0-9\s]/.test(g.icon)) || !ICON_ACCENTS.has(g.accent))
    throw new Error(`games.json: ${g.id} has a bad icon or accent`);
}
/** The menu link ("race.html", "#play") → the game's emoji, for every game in games.json. */
export const GAME_ICON = new Map(GAMES.filter((g) => typeof g.icon === "string" && g.href)
  .map((g) => [g.href === "index.html#play" ? "#play" : g.href, g.icon]));
const GAME_ACCENT = new Map(GAMES.filter((g) => typeof g.icon === "string" && g.href)
  .map((g) => [g.href === "index.html#play" ? "#play" : g.href, g.accent]));
const mi = (link) => (GAME_ICON.has(link) ? `<span class="mi gi acc-${GAME_ACCENT.get(link)}" aria-hidden="true">${GAME_ICON.get(link)}</span>` : "");
const svg = (k) => `<svg aria-hidden="true" viewBox="0 0 24 24">${I[k]}</svg>`;
function href(file, link) {
  if (!link.startsWith("#")) return `href="${link}"`;
  return file === "index.html" ? `href="${link}" data-view="${link.slice(1)}"` : `href="index.html${link}"`;
}

/** The tab bar and More sheet for one page. */
export function navBlock(file) {
  const tabs = TABS.map(([l, h, i]) => `    <a ${href(file, h)}>${svg(i)}${l}</a>`);
  const more = MORE_GROUPS.flatMap(([g, links]) => [`      <p class="ms-h">${g}</p>`, ...links.map(([l, h, i]) => `      <a ${href(file, h)}>${mi(h) || svg(i)}<span>${l}</span></a>`)]);
  return [
    '<nav class="tabbar" aria-label="Main">',
    ...tabs,
    `    <button type="button" class="tb-more" aria-expanded="false" aria-controls="more-sheet">${svg("more")}More</button>`,
    "  </nav>",
    '  <div class="more-sheet" id="more-sheet" hidden>',
    '    <nav class="more-panel" aria-label="More pages">',
    ...more,
    "    </nav>",
    "  </div>",
  ].join("\n");
}

/** The page a link points at, for marking the current page: "race.html", or "index.html#play". */
const target = (link) => (link.startsWith("#") ? "index.html" + link.split("/")[0] : link);
const cur = (file, link) => (!link.startsWith("#") && !link.startsWith("http") && target(link) === file ? ' aria-current="page"' : "");

/** The top menu for one page. */
export function topBlock(file) {
  const a = (l, h, cls, icon = "") => `<a ${href(file, h === "#how" && RULES_TAB[file] ? `#how/${RULES_TAB[file]}` : h)}${cls ? ` class="${cls}"` : ""}${cur(file, h)}>${icon}${l}</a>`;
  const rows = TOP.map((t) => {
    if (!t.items) return `        ${a(t.label, t.link, t.cls)}`;
    const on = t.items.some(([, h]) => cur(file, h));
    return [`        <details class="dd${on ? " on" : ""}">`, `          <summary>${t.label}</summary>`, '          <div class="dd-menu">',
      ...t.items.map(([l, h]) => `            ${a(l, h, undefined, t.label === "Games" ? mi(h) : "")}`), "          </div>", "        </details>"].join("\n");
  });
  return ['<nav class="tabs" aria-label="Sections">', ...rows, "      </nav>", `      ${playFree(file)}`].join("\n");
}

/** The quiet "Run your own node" line above the footer links on every page: the two ways to run one (owner, 13 Nov).
 *  Koinos AI's address is the one in ads.json "featured" (a test keeps the two the same). */
export const NODE_KIT = "https://www.koinosai.com/";
export function nodeBlock(file = "index.html") {
  return `<p class="foot-node"><b>Run your own node:</b> <a href="${NODE_KIT}" target="_blank" rel="noopener">Koinos AI, your own AI and node</a> · <a href="run-node.html">Step by step with PowerShell and Docker</a></p>`;
}

/** The footer's links. */
export function footBlock(file = "index.html") {
  const links = FOOT.map(([l, h]) => (h.startsWith("http") ? `<a href="${h}" target="_blank" rel="noopener">${l}</a>` : `<a ${href(file, h)}>${l}</a>`));
  return `<span class="foot-links">${links.join(" · ")}</span>`;
}

// race.html and golf.html keep their own menu look until their PRs merge (B2); they are left as they are for now.
export const HOLD_UI = new Set();   // B2 (23 Nov): race.html and golf.html now get the bold menus too
const BOX_LINK = '<link rel="stylesheet" href="page-box.css">';
export const PAGE_BOX = JSON.parse(fs.readFileSync(new URL("./page-box.json", import.meta.url), "utf8"));
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
export function boxHtml(key) {
  const b = PAGE_BOX[key];
  return b ? `<aside class="page-box" data-game="${b[0]}"><p>${esc(b[1])}</p></aside>` : "";
}
const UI_LINK = '<link rel="stylesheet" href="hub-ui.css">';

/** Replace the existing blocks in a page's HTML: the top menu, the footer's links, and the tab bar + More sheet. */
export function withNav(file, html) {
  let out = html;
  // The one short box at the top of every page (owner, D-730): text in tools/page-box.json, look in page-box.css.
  if (/<nav class="tabs"/.test(out)) {
    if (!out.includes(BOX_LINK) && out.includes(UI_LINK)) out = out.replace(UI_LINK, `${BOX_LINK}\n  ${UI_LINK}`);
    else if (!out.includes(BOX_LINK) && out.includes("</head>")) out = out.replace(/(\n)([ \t]*)<\/head>/, (m, nl, ind) => `${nl}${ind}  ${BOX_LINK}${nl}${ind}</head>`);
    out = out.replace(/\n[ \t]*<aside class="page-box"[^\n]*<\/aside>/g, "");
    if (file === "index.html") {
      out = out.replace(/(<section class="view[^"]*" id="view-([a-z]+)"[^>]*>)/g, (m, tag, v) => boxHtml(`index.html#${v}`) ? `${tag}\n      ${boxHtml(`index.html#${v}`)}` : m);
    } else if (boxHtml(file)) {
      out = out.replace(/(<main[^>]*>)/, (m) => `${m}\n    ${boxHtml(file)}`);
    }
  }
  // The bolder menu look (hub-ui.css) loads last, on every page with the menus except the held ones.
  if (!HOLD_UI.has(file) && /<nav class="tabs"|<nav class="tabbar"/.test(out) && !out.includes(UI_LINK) && out.includes("</head>"))
    out = out.replace(/(\n)([ \t]*)<\/head>/, (m, nl, ind) => `${nl}${ind}  ${UI_LINK}${nl}${ind}</head>`);
  const t = out.indexOf('<nav class="tabs"');
  if (t >= 0) {
    // The top menu ends at its own closing </nav> (dropdowns use <details>, never a nested <nav>).
    const end = out.indexOf("</nav>", t);
    let rest = out.slice(end + "</nav>".length);
    const old = /^\n\s*<a class="btn btn-play-free"[^\n]*<\/a>/.exec(rest);   // the Play free button written last time
    if (old) rest = rest.slice(old[0].length);
    out = out.slice(0, t) + topBlock(file) + rest;
  }
  out = out.replace(/<span class="foot-links">[^\n]*?<\/span>/, footBlock(file));
  // The node line sits in the footer, just above its row; written once, then replaced in place.
  if (/<p class="foot-node">/.test(out)) out = out.replace(/<p class="foot-node">[^\n]*?<\/p>/, nodeBlock(file));
  else out = out.replace(/(\n(\s*))<div class="foot-row">/, (m, nl, ind) => `${nl}${nodeBlock(file)}${nl}<div class="foot-row">`);
  const i = out.indexOf('<nav class="tabbar"');
  if (i < 0) return out;
  const sheet = out.indexOf('<div class="more-sheet"', i);
  const close = out.indexOf("</nav>\n  </div>", sheet);
  if (sheet < 0 || close < 0) throw new Error(`${file}: tab bar found but no More sheet after it`);
  return out.slice(0, i) + navBlock(file) + out.slice(close + "</nav>\n  </div>".length);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const f of fs.readdirSync(ROOT).filter((x) => x.endsWith(".html"))) {
    const p = ROOT + f, old = fs.readFileSync(p, "utf8"), now = withNav(f, old);
    if (now !== old) { fs.writeFileSync(p, now); console.log(`nav written: ${f}`); }
  }
}
