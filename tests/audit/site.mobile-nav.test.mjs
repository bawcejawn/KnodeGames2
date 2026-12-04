// Phone navigation (owner, 2026-10-28): every page's bottom tab bar reaches Games, Leaderboards, Results and Swap in one
// tap, and everything else (Daily Questions and the Producer Race included) through the "More" sheet; every page's block is exactly what tools/site-nav.mjs
// writes; site/nav.js is plain (no network, no storage) and loads after the wallet scripts.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const APP = process.env.APP || ".";
const pages = fs.readdirSync(`${APP}/web`).filter((f) => f.endsWith(".html"));
// Pages are listed by name from web/; other reads already name web/ (KnodeGames2 layout).
const read = (p) => fs.readFileSync(`${APP}/${p.startsWith("web/") ? p : `web/${p}`}`, "utf8");
// D-1060 follow-up: menus are synced from tools/site-nav.mjs when the site is assembled for publishing, so the menu
// checks read the PUBLISHED pages (web/ may lag a merged menu change without main going red).
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "nav-site-"));
execFileSync(process.execPath, [`${APP}/tools/ci/assemble-site.mjs`, OUT], { stdio: "pipe" });
process.on("exit", () => fs.rmSync(OUT, { recursive: true, force: true }));
// The build also adds ?v=<commit> to same-site file links (tools/ci/cache-version.mjs, own test); take it out here.
const pub = (p) => fs.readFileSync(path.join(OUT, p.replace(/^web\//, "")), "utf8").replace(/\?v=[0-9a-f]{7}"/g, '"');

test("every page with a tab bar has Games · Stake · Leaders · More and a More sheet with the rest", () => {
  let n = 0;
  for (const p of pages) {
    const h = pub(p);
    if (!/class="tabbar"/.test(h)) continue;
    n++;
    const bar = h.match(/<nav class="tabbar"[\s\S]*?<\/nav>/)[0];
    const labels = [...bar.matchAll(/<\/svg>([^<]+)<\/(?:a|button)>/g)].map((m) => m[1]);
    assert.deepEqual(labels, ["Games", "Stake", "Leaders", "More"], `${p}: tab bar`);
    assert.match(bar, /href="games\.html"/, `${p}: Games`);
    assert.match(bar, /leaderboard/, `${p}: Leaderboards`);
    assert.match(bar, /href="stake\.html"/, `${p}: Stake`);
    assert.match(bar, /<button type="button" class="tb-more" aria-expanded="false" aria-controls="more-sheet">/, `${p}: More button`);
    const sheet = h.match(/<div class="more-sheet" id="more-sheet" hidden>[\s\S]*?<\/div>/);
    assert.ok(sheet, `${p}: More sheet starts hidden`);
    for (const target of ["play", "race.html", "results", "how", "swap.html", "start.html", "get.html", "names.html", "mana.html", "pulse.html", "node.html", "burn.html", "welcome", "install.html", "trust.html", "terms.html"])
      assert.ok(sheet[0].includes(target), `${p}: More sheet links ${target}`);
    assert.match(h, /<script src="header-wallet\.js"><\/script>\s*<script src="nav\.js"><\/script>|<script src="nav\.js"><\/script>\s*<\/body>/, `${p}: nav.js after the wallet scripts`);
  }
  assert.ok(n >= 13, "pages checked (the games hub included)");
});

test("nav.js only touches the page: no network, storage, eval or HTML injection", () => {
  const js = read("web/nav.js");
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|localStorage|sessionStorage|indexedDB|eval\(|new Function|innerHTML|insertAdjacentHTML|document\.write/);
});

test("every PUBLISHED page's tab bar and More sheet are exactly what tools/site-nav.mjs writes (synced at publish)", async () => {
  const { withNav } = await import(`${process.cwd()}/${APP}/tools/site-nav.mjs`);
  for (const p of pages) {
    const src = read(p), once = withNav(p, src);
    assert.equal(withNav(p, once), once, `${p}: site-nav is stable (a second run changes nothing)`);
    const h = pub(p);
    assert.equal(withNav(p, h), h, `${p}: the published page's menus (top, tab bar, More sheet, footer) are site-nav's`);
  }
});

test("every page with the top menu has a 'Play free' button that goes to the Producer Race's picks (owner, 9 Nov)", () => {
  for (const p of pages) {
    const h = pub(p);
    if (!h.includes('<nav class="tabs"')) continue;
    const want = p === "race.html" ? "#pick-zone" : "race.html#pick-zone";
    assert.ok(h.includes(`</nav>\n      <a class="btn btn-play-free" href="${want}">Play free</a>`), `${p}: Play free → ${want}`);
    assert.equal(h.split("btn-play-free").length - 1, 1, `${p}: one Play free button`);
  }
  assert.match(read("web/race.html"), /<div id="pick-zone">/);
  // The home page's own main button is "Play now" to Tonight's card (owner bot review, 2 Dec), never to the questions.
  const idx = read("web/index.html");
  assert.match(idx, /<a class="btn btn-primary btn-big" href="daily-card\.html" id="welcome-go">Play now<\/a>/);
  assert.doesNotMatch(idx, /href="#play">Play free/);
});

test("every PUBLISHED page listed in tools/site-seo.mjs carries exactly its search and share tags (synced at publish)", async () => {
  const { PAGES, apply } = await import(`${process.cwd()}/${APP}/tools/site-seo.mjs`);
  for (const sp of PAGES) {
    const h = pub(sp.file);
    assert.equal(apply(h, sp), h, `${sp.file}: the published page's tags are site-seo's`);
  }
});
