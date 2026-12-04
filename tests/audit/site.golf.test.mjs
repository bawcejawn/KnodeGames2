// Block Golf page (golf.html, golf.js, golf.css): the same strict page rules as every game page, nothing built
// from HTML, read-only (no transaction, no storage), and every element the script draws into exists. Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const APP = process.env.APP || ".";
const read = (f) => {
  const direct = `${APP}/${f}`;
  const nested = `${APP}/web/${f}`;
  return fs.readFileSync(fs.existsSync(direct) ? direct : nested, "utf8");
};
const html = read("web/golf.html"), js = read("web/golf.js");
const csp = (h) => (/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(h) || [])[1];

test("the same Content-Security-Policy as the other game pages; no inline scripts or handlers", () => {
  assert.equal(csp(html), csp(read("web/blockx.html")));
  assert.doesNotMatch(html, /<script>(?!\s*<\/script>)|<script(?![^>]*\bsrc=)[^>]*>/i, "no inline script");
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, "no inline handlers");
  for (const m of html.matchAll(/<script src="https:[^"]+"[^>]*>/g)) assert.match(m[0], /integrity="sha384-[^"]+" crossorigin="anonymous"/, "CDN scripts pinned");
});

test("scripts load in order: wallet first, names and the stake panel, the shared rules, the board, the page, analytics", () => {
  const srcs = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]).filter((s) => !s.startsWith("https:"));
  assert.deepEqual(srcs, ["data-source.js", "guest.js", "wallet.js", "header-wallet.js", "nav.js", "send-progress.js", "names.js", "stake-panel.js", "weeks.js", "golf-math.js", "board.js", "data-note.js", "golf.js", "vendor/posthog-1.438.13.js", "analytics.js"]);
  assert.match(html, /<link rel="stylesheet" href="board\.css">\s*<link rel="stylesheet" href="golf\.css">/);
});

test("golf.js builds nothing from HTML, sends nothing and stores nothing", () => {
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  assert.doesNotMatch(js, /localStorage|sessionStorage|indexedDB|document\.cookie/);
  assert.doesNotMatch(js, /\.send\(|signTransaction|method:\s*"POST"/);
  assert.match(js, /const DATA = "https:\/\/raw\.githubusercontent\.com\/bawcejawn\/KnodeGames2\/games-data\/golf\/"/);
  assert.ok(csp(html).includes("https://raw.githubusercontent.com/bawcejawn/KnodeGames2/games-data/"), "the page may read games-data");
});

test("every element the script uses exists once in the page", () => {
  const ids = new Set([...js.matchAll(/\$\("([a-z0-9-]+)"\)/g)].map((m) => m[1]));
  assert.ok(ids.size > 10);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, "g")) || []).length, 1, id);
});

test("game links come only from games.json pages on this site", () => {
  assert.match(js, /\/\^\[a-z0-9-\]\+\\\.html\(#\[a-z0-9\/-\]\*\)\?\$\/\.test\(g\.href\)/);
});

test("the page's stroke key matches the shared rules", () => {
  const box = { window: {} };
  vm.runInNewContext(read("web/golf-math.js"), box);
  const G = box.window.KGolf;
  assert.equal(JSON.stringify(G.BANDS.map((b) => b[0])), "[5,25,65,90,100]");
  for (const pct of [5, 25, 65, 90]) assert.ok(html.includes(`Top ${pct}%`) || js.includes(`Top ${pct}%`), `${pct}% in the key`);
  // D-586: Block Golf is free to play: everyone who scored is in the field, one place per wallet, 3 make a hole.
  assert.match(html, /Everyone who scored on that game that week, one place per wallet/);
  assert.match(html, /A hole needs at least 3 players who scored/);
  assert.equal(G.PRACTICE_MIN_FIELD, 3);
  assert.doesNotMatch(html + js, /at least 1 VHP\)|hold at least 1 VHP or stake in Knode Games/, "Repo Lens G-6: Golf's own staking rule");
  assert.doesNotMatch(html, /counted by the VHP they have staked|Block Golf stakers|Two boards|Staked board/, "no staked rules on the page");
  assert.match(html, /Block Golf is free to play\.<\/b> No staking and no prizes/);
  assert.match(html, /<b>One board\.<\/b> Everyone plays on the same board/);
});

test("games.json: Block Golf is live, with its page and its leaderboard on games-data; the menus link it", () => {
  const g = JSON.parse(read("web/games.json")).games.find((x) => x.id === "golf");
  assert.equal(g.status, "live");
  assert.equal(g.href, "golf.html");
  assert.ok(g.line.length <= 200);
  for (const p of ["golf.html", "blockx.html", "index.html", "games.html"]) assert.match(read(p), /href="golf\.html"/, `${p} links Block Golf`);
  assert.equal(g.board.data, "games-data/golf/board.json");
  assert.deepEqual(g.board.columns.map((c) => c.key), ["pts", "topar", "holes", "lost"]);
});

test("standards every game page meets: nicknames (D-078), stake badge and panel for game 6 (D-031), the Sunday line (D-125)", () => {
  assert.match(js, /window\.KNames\.of\(a\)/, "names through names.js");
  // GAME-PAGE-STANDARD (M-607): the board moved to the Leaderboards page (it shows nicknames there); the leader's card
  // line here still names the wallet through names.js.
  assert.match(js, /nameOf\(card\.a\)/, "the leader's card line shows a nickname");
  assert.doesNotMatch(js + html, /KBoard\.create|id="gf-board"|id="board-box"/, "no copy of the board on the game page");
  assert.match(html, /<a href="index\.html#leaderboard\/golf">Leaderboard<\/a>/);
  assert.match(html, /<a class="btn ghost" href="index\.html#results\/golf">Results →<\/a>/, "the Results tab is linked (#137)");
  assert.match(js, /const GAME_ID = 6;/);
  // D-586: no stake badge (nothing invites staking); the panel only for a wallet that still has stake in Block Golf.
  assert.doesNotMatch(js + html, /KStake\.badge|stake-badge/);
  assert.match(js, /KStake\.status\(GAME_ID, who\); if \(!mounted && st && st\.amount > 0n\) \{ mounted = true; window\.KStake\.mount\(\$\("golf-stake"\), \{ game: GAME_ID \}\)/);
  assert.match(html, /<section class="gf-card" id="golf-stake" hidden>/);
  assert.match(html, /Sunday is review day: results are checked, and the week goes final from Monday 00:00 UTC, once every game's results are final/);
  assert.doesNotMatch(html, /paid from Monday|Lowest score (of the week )?wins/, "M-772: Golf pays no prizes; the lowest score tops the board");
  assert.doesNotMatch(html + js, /bawcejawn\.github\.io\/Knode|\/Knode\/|final 12 hours/, "no old repo address or 12-hour final");
});

test("week labels: Golf names weeks as players see them (D-063: vault week 4 is Week 4)", () => {
  assert.doesNotMatch(js, /wf\.week \+ 1/, "never vault week + 1");
  assert.match(js, /window\.KWeeks\.label\(w\)/);
  assert.match(js, /G\.shareText\(card, weekLabel\(wf\.week\)\)/);
  // B13-B5: the card line itself names the week through weekLabel, and no other `Week ${…}` is built on the page
  assert.match(js, /\$\("card-sub"\)\.textContent = `\$\{weekLabel\(wf\.week\)\} · /);
  assert.deepEqual(js.match(/`Week \$\{[^}]*\}/g), ["`Week ${w}"], "only weekLabel's own fallback");
  const box = { window: {} }; box.globalThis = box.window;
  new Function("window", "globalThis", fs.readFileSync(`${APP}/web/weeks.js`, "utf8"))(box.window, box.window);
  assert.equal(box.window.KWeeks.label(4), "Week 4");   // owner, 9 Nov: Week 4 = Mon 16 (vault week 4)
});

test("npm run golf exists (golf.yml runs it every hour)", () => {
  assert.equal(JSON.parse(read("package.json")).scripts.golf, "tsx bot/games/golf.ts");
  assert.match(read(".github/workflows/golf.yml"), /run: npm run golf\n/);
});

test("the Clubhouse: the page's ladder text matches the shared rules, and it reads clubhouse.json", () => {
  const box = { window: {} };
  vm.runInNewContext(read("web/golf-math.js"), box);
  const G = box.window.KGolf;
  assert.deepEqual([...G.CLUB_LADDER], [7, 6, 5, 4, 4, 3, 3, 2, 2, 1]);
  assert.match(html, /0 = lost ball, 1 = double bogey, 2 = bogey, 3 or 4 = par, 5 or 6 = birdie, 7 or 8 = eagle, 9 or more = hole in one/);
  assert.match(html, /earned once, the first week it's seen, and kept for good/);
  assert.match(js, /fetchJson\(DATA \+ "clubhouse\.json"\)/);
  assert.match(js, /href: "#clubhouse"/);
  for (const f of Object.keys(G.CLUB_FEATURES)) assert.ok(G.isFeature(f), f);
  assert.equal(G.featureName("play-race", "Producer Race"), "Played Producer Race");
});

test("GAME-PAGE-STANDARD (M-607): box first, the scorecard open, then one links row and two closed rows, nothing else open", () => {
  const main = html.slice(html.indexOf('<main class="gf">'), html.indexOf("</main>"));
  assert.match(main, /^<main class="gf">\s*<aside class="page-box" data-game="golf">/, "the shared box is first in <main>");
  assert.match(main, /<h1>Block Golf<\/h1>\s*<p class="gf-links"><a href="#rules" id="rules-link">Rules<\/a> · <a href="index\.html#results\/golf">Results<\/a> · <a href="index\.html#leaderboard\/golf">Leaderboard<\/a> · <a href="ruler\.html">Ruler<\/a><\/p>/);
  assert.doesNotMatch(main, /gf-kicker|gf-lede|id="practice"|id="how"/, "no second intro, no note box, no old How it works");
  const folds = [...main.matchAll(/<details([^>]*)>/g)].map((m) => m[1]);
  assert.deepEqual(folds, [' class="fold" id="curious"', ' class="fold gf-how" id="rules"'], "exactly two fold-outs, closed on load (no open attribute)");
  // After the scorecard: only the hidden stake panel, the links row and the two fold-outs (Holes + Clubhouse inside "curious").
  const after = main.slice(main.indexOf('id="card-box"'));
  const top = after.slice(after.indexOf("</section>") + 10).replace(/<details[\s\S]*?<\/details>/g, "");
  assert.deepEqual([...top.matchAll(/<section[^>]*>/g)].map((m) => m[0]), ['<section class="gf-card" id="golf-stake" hidden>'], "no open section after the play area");
  const curious = main.slice(main.indexOf('id="curious"'), main.indexOf("</details>", main.indexOf('id="curious"')));
  assert.match(curious, /id="todo-box"/); assert.match(curious, /id="clubhouse"/);
  const rules = main.slice(main.indexOf('id="rules"'));
  for (const s of [/Block Golf is free to play\.<\/b> No staking and no prizes/, /Points = 7 for each counted hole, minus your strokes/, /Sunday is review day/]) assert.match(rules, s);
  assert.match(js, /a link to something inside a closed fold-out \(Rules, the Clubhouse\) opens that row/);
  assert.match(js, /\$\("curious"\)\.hidden = \$\("todo-box"\)\.hidden && \$\("clubhouse"\)\.hidden && \$\("record"\)\.hidden;/, "#R3-29: no empty For the curious row (now with Your record)");
});

test("Golf's words agree everywhere: the lowest score tops the board, nothing is won (M-772, M-1013)", () => {
  const res = read("web/results.js"), gj = read("web/games.json");
  const start = res.indexOf("  const golf = {");
  assert.ok(start > 0, "results.js has the golf adapter");
  const golfAdapter = res.slice(start, res.indexOf("const ADAPTERS", start));
  for (const [name, text] of [["golf.html (incl. the share tags)", html], ["results.js", golfAdapter], ["games.json", gj]]) {
    assert.doesNotMatch(text, /lowest score (of the week )?wins/i, `${name}: Golf pays no prizes, so the lowest score tops the board`);
  }
  assert.equal((html.match(/the lowest score of the week tops the board\./gi) || []).length, 4, "the description, og and twitter tags, and the Rules row");
  assert.match(res, /your worst hole is dropped\. The lowest score tops the board\. /);
});

test("Golf's docs are current: the game file says free to play, and the runbook exists (DoD-6)", () => {
  const doc = read("docs/games/BlockGolf.md"), rb = read("docs/GOLF-RUNBOOK.md");
  assert.match(doc, /\*\*What it pays:\*\* nothing\. Block Golf is free to play/);
  assert.doesNotMatch(doc, /golf-v2|PR #187|Held for the Shared Game Kit/, "no 5 Nov status left");
  assert.match(rb, /never change or delete the GitHub variable `GOLF_STAKED_FROM_WEEK`/);
  assert.match(rb, /npm run golf -- status/);
  assert.match(rb, /`npm run bot -- game-add 6 "Block Golf" --free`/, "D-1036: the restart is --free only");
  assert.match(rb, /`npm run bot -- game-apply 6`/, "Vault: the restart happens only with game-apply after the 48-hour notice");
  assert.match(rb, /\*\*0 VHP staked\*\*/, "Vault: no stake may be left in game 6");
  assert.doesNotMatch(rb + doc, /game-add 6[^`\n]*--staked/, "never a --staked restart for Golf");
  assert.doesNotMatch(rb + doc, /\.env\b[^`]*=|PRIVATE|seed phrase/i, "no secrets asked for");
});

test("Golf's first screen (D-1081): one sentence, one primary button, a short scorecard line", () => {
  const js = read("web/golf.js");
  const at = html.indexOf('<div class="kg-next gf-next" id="next">');
  assert.ok(at > html.indexOf('<div class="gf-intro">') && at < html.indexOf('id="card-box"'), "Your move sits under the title and your week, above the scorecard");
  const next = html.slice(at, html.indexOf('<p class="status" id="status"'));
  assert.equal((html.match(/class="btn btn-primary"/g) || []).length, 1, "exactly one primary button on the page");
  assert.match(next, /<a class="btn btn-primary" id="next-btn" href="games\.html">Play a game<\/a>/);
  assert.match(next, /<p class="kg-next-t" id="next-t">No round yet: play any game this week to start one\.<\/p>/, "one sentence, not a copy of the box");
  assert.match(js, /function drawNext\(\)/);
  assert.match(js, /drawCard\(\); drawNext\(\); drawTodo\(\); drawClub\(\);/);
  assert.match(js, /`Your round: \$\{n\} of \$\{live\.length\} holes played\$\{so\} · next: \$\{name\}\.`, `Play \$\{name\}`, href/);
  assert.match(js, /`Your round: all \$\{live\.length\} holes played\$\{so\}\.`, "See the leaderboard"/);
  assert.match(js, /`\$\{weekLabel\(wf\.week\)\} · \$\{state\} · \$\{live\.length\} holes\$\{scoring\.length < live\.length \? ` \(\$\{scoring\.length\} counting\)` : ""\} · par \$\{G\.PAR \* counted\}`/);
  assert.doesNotMatch(js, /after the mulligan`|showing the leader's card|from \$\{day\(wf\.start\)\} \(UTC\)/, "the long scorecard line is gone");
  assert.match(html, /<b>The mulligan\.<\/b>/, "the mulligan is still explained in the Rules fold");
});

test("Golf's first screen: a final week never says \"No round yet\" (RL6 on #284)", () => {
  const js = read("web/golf.js");
  const body = js.slice(js.indexOf("function drawNext()"), js.indexOf("function drawTodo()"));
  const fin = body.indexOf("if (wf && wf.final)"), none = body.indexOf("No round yet");
  assert.ok(fin > 0 && fin < none, "the final-week branch comes before the No-round-yet line");
  assert.match(body, /`\$\{weekLabel\(wf\.week\)\} is final: you finished \$\{G\.toParText\(mine\.toPar\)\}, place \$\{mine\.place\} of \$\{wf\.cards\.length\}\.`, "See the leaderboard"/);
  assert.match(body, /"This week's course is closed\. The new week's scorecards appear within the hour\.", "See the leaderboard"/);
  assert.match(body, /if \(!wf \|\| !who\) return go\("No round yet: play any game this week to start one\."/);
  assert.doesNotMatch(body, /wf\.final \|\| !who/, "final weeks no longer fall into No round yet");
});

test("Golf scorecard: a live hole with too few scorers reads \"Not counted yet\", never \"Didn't play · Lost ball\" (owner bots bug 1)", () => {
  const js = read("web/golf.js");
  const draw = js.slice(js.indexOf("function drawCard()"), js.indexOf("function drawNext()"));
  assert.match(draw, /const onCards = new Set\(wf\.cards\.flatMap\(\(c\) => c\.holes\.map\(\(x\) => x\[0\]\)\)\);/);
  assert.match(draw, /const counts = \(h\) => h\.status !== "skipped" && \(wf\.cards\.length \? onCards\.has\(h\.id\) : !h\.why\);/);
  assert.match(draw, /const counted = scoring\.length >= 2 \? scoring\.length - 1 : 0;/, "par counts only holes on the cards");
  const not = draw.indexOf("if (!counts(h))"), lost = draw.indexOf('"Didn\'t play"');
  assert.ok(not > 0 && not < lost, "the not-counted branch runs before the Didn't-play line");
  assert.match(draw, /el\("span", \{ class: "gf-tag", text: wf\.final \? "Not counted" : "Not counted yet" \}\), el\("span", \{ class: "gf-name", text: needLine\(h, wf\) \}\)/, "RL3: a final week says \"Not counted\" (it never will count); A1: the reason line comes from needLine");
  assert.match(js, /function playedBy\(wf, card, who\)/);
  assert.equal((js.match(/const played = playedBy\(wf, card, who\);/g) || []).length, 2, "next step and to-do both count a hole the wallet played but that isn't counted yet");
});

test("Golf IDEAS A1 \"This hole needs you\": a live hole with too few scorers says how many more it needs", () => {
  const js = read("web/golf.js");
  const fn = js.slice(js.indexOf("function needLine(h, wf)"), js.indexOf("function gameCell("));
  assert.match(fn, /if \(wf\.final \|\| !m \|\| !Number\.isInteger\(h\.field\)\) return h\.why \|\| "";/, "a final week or an unknown count keeps the recorder's own reason");
  assert.match(fn, /`\$\{h\.field\} of \$\{need\} players have scored: \$\{more === 1 \? "one more" : more \+ " more"\} and this hole counts\$\{mine \? " \(you've scored\)" : ""\}`/);
  assert.match(fn, /r\[0\] === who && r\[2\] === 1/, "\"you've scored\" only for a wallet that scored, not one that only played");
  assert.match(js, /el\("span", \{ class: "gf-name", text: needLine\(h, wf\) \}\)/);
});

test("Golf \"Your record\" (owner 5:07 PM; bots asked for a record across all games): per game, weeks played, best place, this week", () => {
  const js = read("web/golf.js");
  assert.match(html, /<section class="gf-todo" id="record" hidden aria-labelledby="record-title">/);
  assert.match(html, /<th scope="col" class="num">Weeks played<\/th><th scope="col" class="num">Best place<\/th><th scope="col">This week<\/th>/);
  assert.ok(html.indexOf('id="record"') > html.indexOf('id="clubhouse"'), "inside the same fold, after the Clubhouse");
  const fn = js.slice(js.indexOf("function drawRecord()"), js.indexOf("// GAME-PAGE-STANDARD (M-607): the board lives"));
  assert.match(fn, /box\.hidden = !who \|\| !all\.length;/, "a guest sees no record");
  assert.match(fn, /if \(h\.id === G\.CLUBHOUSE\) continue;/, "game holes only (the Clubhouse has its own box)");
  assert.match(fn, /"Played, not counted yet" : "Not played yet"/);
  assert.doesNotMatch(fn, /innerHTML/);
  assert.match(js, /const older = list\.slice\(-12, -2\);/, "at most 12 weeks, the older ones after the first screen");
  assert.match(js, /drawCard\(\); drawNext\(\); drawTodo\(\); drawClub\(\); drawRecord\(\);/);
});

test("Golf IDEAS A2: the Clubhouse names the easiest feature not earned yet, with a link (free ones first)", () => {
  const js = read("web/golf.js");
  assert.match(html, /<p class="gf-sub" id="club-next" hidden><\/p>/);
  assert.ok(html.indexOf('id="club-next"') > html.indexOf('id="club-sub"') && html.indexOf('id="club-next"') < html.indexOf('id="club-list"'), "under the Clubhouse line, above the list");
  assert.match(js, /const nx = who && !wf\.final \? clubNext\(mine, course\) : null/, "a guest or a final week gets no suggestion");
  const fn = js.slice(js.indexOf("const CLUB_EASY = ["), js.indexOf("// Your record:"));
  const order = [...fn.matchAll(/\["([a-z0-9-]+)", "([a-z0-9-]+\.html)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ["name", "blockx-3-days", "all-games"], "free things only: never stake, swap, burn or claim (RL3 on #370)");
  const clubNext = new Function("games", `${fn}; return clubNext;`)(new Map([["race", { name: "Producer Race", href: "race.html" }]]));
  assert.equal(clubNext({}, ["play-race"]).text, "Play Producer Race", "an unplayed course game comes first");
  assert.equal(clubNext({ "play-race": 1 }, ["play-race"]).text, "Get an @name");
  assert.equal(clubNext({ "play-race": 1, name: 1, "blockx-3-days": 2, "all-games": 3 }, ["play-race"]), null, "every free feature earned: no line");
  for (const m of fn.matchAll(/"([a-z0-9-]+\.html)"/g)) assert.ok(fs.existsSync(`${APP}/web/${m[1]}`) || fs.existsSync(`${APP}/${m[1]}`), `${m[1]} exists`);
  assert.match(fn, /mine\[f\] !== undefined \|\| !g \|\| typeof g\.href !== "string"/, "a game with no live page is skipped");
  assert.doesNotMatch(fn, /innerHTML/);
});
