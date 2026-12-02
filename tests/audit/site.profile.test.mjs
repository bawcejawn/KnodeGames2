// M-890 B1: the profile page (me.html, me.js) and the shared player data (player-data.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (f) => fs.readFileSync(new URL("../../" + f, import.meta.url), "utf8");
const A = (n) => "1" + String(n).padStart(33, "A");   // a well-formed fake address
const ME = A(1), OTHER = A(2), THIRD = A(3);

function boot(boards) {
  const win = {};
  const fetchJson = async (url) => {
    if (url === "games.json") return { games: Object.entries(boards).map(([id, b]) => ({ id, name: id.toUpperCase(), icon: "🏇", status: "live", href: id + ".html", board: { data: `games-data/${id}/board.json`, scale: b.scale, columns: [{ key: "pts", label: "Points" }] } })) };
    const id = /games-data\/([a-z]+)\/board\.json/.exec(url)[1];
    if (!boards[id].data) throw new Error("404");
    return boards[id].data;
  };
  new Function("window", "fetch", read("web/player-data.js"))(win, async (u) => ({ ok: true, json: async () => fetchJson(u) }));
  return win.KPlayers;
}
const row = (a, o = {}) => ({ a, ranked: false, place: 1, boardPlace: 1, pts: 0, picks: 0, ...o });
const data = (week, allTime = week) => ({ v: 1, week: { rows: week }, today: { rows: [] }, lastWeek: { rows: [] }, allTime: { rows: allTime } });

test("statsFor: points, place and staked/free per game; not-played games say so", async () => {
  const K = boot({
    race: { data: data([row(ME, { ranked: true, place: 2, pts: 12 }), row(OTHER, { ranked: true, place: 1, pts: 20 })]) },
    blockx: { scale: 100, data: data([row(ME, { pts: 250, boardPlace: 3, picks: 7 })]) },
    golf: { data: data([row(OTHER, { pts: 4 })]) },
  });
  const s = await K.statsFor(ME);
  const by = Object.fromEntries(s.games.map((g) => [g.id, g]));
  assert.equal(by.race.staked, true); assert.equal(by.race.weekPoints, 12); assert.equal(by.race.weekPlace, 2); assert.equal(by.race.weekPlayers, 2);
  assert.equal(by.blockx.staked, false); assert.equal(by.blockx.weekPoints, 2.5, "Block X points are in hundredths"); assert.equal(by.blockx.weekPlace, 3);
  assert.equal(by.golf.played, false);
  assert.equal(s.gamesPlayed, 2);
  assert.equal(s.totalPoints, 14.5);
  assert.equal(s.level, 2);
});

test("a game whose board can't be read is marked, not counted as 'not played'", async () => {
  const K = boot({ race: { data: null }, golf: { data: data([row(ME, { pts: 1 })]) } });
  const s = await K.statsFor(ME);
  assert.equal(s.games.find((g) => g.id === "race").readable, false);
  assert.equal(s.gamesPlayed, 1);
});

test("levels step at 10, 50, 150, 400 and 1000 points and say how far the next is", async () => {
  const K = boot({});
  assert.deepEqual([0, 9.9, 10, 49, 50, 150, 400, 999, 1000, 5000].map((p) => K.levelOf(p).level), [1, 1, 2, 2, 3, 4, 5, 5, 6, 6]);
  assert.equal(K.levelOf(8).toNext, 2);
  assert.deepEqual([0, 10, 50, 150, 400, 1000, 99999].map((p) => K.levelOf(p).name), ["Rookie", "Scout", "Tracker", "Ranger", "Champion", "Legend", "Legend"], "D-976 names");
  assert.equal(K.levelOf(2000).next, null);
});

test("counts: each wallet once in the totals; staked and free are this week's; under 10 reads 'Be one of the first'", async () => {
  const K = boot({
    race: { data: data([row(ME, { ranked: true }), row(OTHER)], [row(ME), row(OTHER), row(THIRD)]) },
    golf: { data: data([row(ME)], [row(ME)]) },
  });
  const c = await K.counts();
  const race = c.games.find((g) => g.id === "race");
  assert.equal(race.week, 2); assert.equal(race.staked, 1); assert.equal(race.free, 1); assert.equal(race.all, 3);
  assert.equal(c.totalAll, 3); assert.equal(c.totalWeek, 2); assert.equal(c.totalStaked, 1); assert.equal(c.totalFree, 1);
  assert.equal(K.countText(9), "Be one of the first");
  assert.equal(K.countText(12), "12");
  assert.equal(K.countText(1234), "1,234");
});

test("the page: no inline script, only this site's scripts, plain words and no gambling words", () => {
  const html = read("web/me.html"), js = read("web/me.js") + read("web/player-data.js");
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
  assert.match(html, /<script src="player-data\.js"><\/script>\s*<script src="me\.js"><\/script>/);
  assert.match(html, /Share my profile/);
  for (const bad of [/\b(earn|earnings|returns|APY|guaranteed|bet|bets|odds|wager|gamble|parlay)\b/i]) { assert.doesNotMatch(html, bad); assert.doesNotMatch(js, bad); }
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|document\.write/);
  assert.match(js, /ADDR\.test\(a\)/, "?a= is checked before use");
});

// M-890 B3: the players strip.
test("players strip: on the Games page, loaded after player-data.js, real numbers, 'Be one of the first' under 10, text only", () => {
  const html = read("web/games.html"), js = read("web/players-strip.js");
  assert.match(html, /<div data-players-strip><\/div>/);
  assert.match(html, /<script src="player-data\.js"><\/script>\s*<script src="players-strip\.js"><\/script>\s*<script src="names\.js">/);
  assert.match(js, /g\.week >= 10 \? g\.week\.toLocaleString\("en-US"\) : "Be one of the first"/);
  assert.match(js, /c\.totalAll >= 10 \? plural\(c\.totalAll, "player"\) : P\.countText\(c\.totalAll\)/);
  assert.doesNotMatch(js, /innerHTML/);
  assert.doesNotMatch(js, /\b(earn|earnings|bet|bets|odds|wager|gamble|guaranteed)\b/i);
});

// R4-92: every page that loads player-data.js can read what it reads (boards, stats file); Race board was the only one counted.
test("every page that loads player-data.js lets the CSP read race-data, games-data and stats-data", () => {
  const pages = fs.readdirSync(new URL("../../web/", import.meta.url)).filter((f) => f.endsWith(".html") && /src="player-data\.js"/.test(read("web/" + f)));
  assert.ok(pages.includes("games.html") && pages.includes("me.html"), pages.join());
  for (const p of pages) {
    const c = read("web/" + p).match(/connect-src ([^;"]*)/)[1];
    for (const d of ["race-data", "games-data", "stats-data"]) assert.ok(c.includes(`https://raw.githubusercontent.com/bawcejawn/KnodeGames2/${d}/`), `${p}: connect-src has ${d}`);
  }
});

function bootWithStats(stats) {
  const win = {};
  const fetchJson = async (url) => {
    if (url === "games.json") return { games: [{ id: "race", name: "Race", icon: "🏇", status: "live", href: "race.html", board: { data: "race-data/board.json", columns: [{ label: "Points" }] } }] };
    if (/stats-data\/stats\.json$/.test(url)) { if (!stats) throw new Error("404"); return stats; }
    return { v: 1, week: { rows: [row(ME, { ranked: true }), row(OTHER)] }, today: { rows: [] }, lastWeek: { rows: [] }, allTime: { rows: [row(ME), row(OTHER)] } };
  };
  new Function("window", "fetch", read("web/player-data.js"))(win, async (u) => ({ ok: true, json: async () => fetchJson(u) }));
  return win.KPlayers;
}
test("counts use stats.json: totals and per-game week from players.byGame, Daily Questions added; no file means the boards", async () => {
  const st = { players: { week: 30, lastWeek: 5, allTime: 80, today: 2 }, byGame: { questions: { week: 21, lastWeek: 4 }, race: { week: 12, lastWeek: 3 }, evil: { week: -1, lastWeek: 0 } } };
  const c = await bootWithStats(st).counts();
  assert.equal(c.totalAll, 80); assert.equal(c.totalWeek, 30);
  const q = c.games.find((g) => g.id === "questions");
  assert.deepEqual([q.week, q.staked, q.free, q.readable], [21, null, null, true]);
  assert.equal(c.games.find((g) => g.id === "race").week, 12);
  assert.ok(!c.games.some((g) => g.id === "evil"), "a bad row is ignored");
  const b = await bootWithStats(null).counts();
  assert.equal(b.totalAll, 2); assert.ok(!b.games.some((g) => g.id === "questions"));
});

// Repo Lens 3 (R3-54): a bad stats.json never breaks the strip or shows a wrong number.
test("a bad stats.json (bad types, bad slug) is ignored: the boards are used, and bad rows are dropped one by one", async () => {
  const bads = [
    { players: { week: "30", allTime: 80 }, byGame: {} },                 // text where a number belongs
    { players: { week: 30, allTime: -1 }, byGame: {} },                   // negative
    { players: { week: 30, allTime: 80.5 }, byGame: {} },                 // not a whole number
    { players: null }, null, "oops", [],
  ];
  for (const b of bads) {
    const c = await bootWithStats(b).counts();
    assert.equal(c.totalAll, 2, JSON.stringify(b));                       // the two board wallets, no questions row
    assert.ok(!c.games.some((g) => g.id === "questions"));
  }
  const good = { players: { week: 30, allTime: 80 }, byGame: { "../etc": { week: 9, lastWeek: 9 }, "Bad Slug": { week: 9, lastWeek: 9 }, questions: { week: "5", lastWeek: 1 }, race: { week: 12, lastWeek: 3 } } };
  const c = await bootWithStats(good).counts();
  assert.equal(c.totalAll, 80);
  assert.ok(!c.games.some((g) => g.id === "questions" || /[ .\/]/.test(g.id)), "bad slug and bad types are dropped");
  assert.equal(c.games.find((g) => g.id === "race").week, 12);
});

// M-890 B2: look up any player by address or name.
test("isKoinosAddress: a real address passes; a mistyped one, a wrong shape and junk fail", async () => {
  const K = boot({});
  assert.equal(await K.isKoinosAddress("1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr"), true);
  assert.equal(await K.isKoinosAddress("1FKTpXBhhHEbu5vVchM8UsVbAvPArJsRmR"), true);
  assert.equal(await K.isKoinosAddress("1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1ss"), false, "one letter changed");
  assert.equal(await K.isKoinosAddress("1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1s"), false, "too short");
  assert.equal(await K.isKoinosAddress("hello"), false);
  assert.equal(await K.isKoinosAddress(null), false);
});

test("findByName: Knode Games names and @nicknames match (case and lookalikes ignored); hidden and unknown do not", () => {
  const win = {};
  new Function("window", "fetch", read("web/player-data.js"))(win, async () => ({ ok: false }));
  const fold = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
  win.KNames = { rules: { fold }, db: () => ({ names: { [ME]: "Sam Fox", [OTHER]: "Hidden One" }, nicknames: { [THIRD]: "koinfan" }, hidden: { [OTHER]: 1 } }) };
  assert.equal(win.KPlayers.findByName("sam fox"), ME);
  assert.equal(win.KPlayers.findByName("@KoinFan"), THIRD);
  assert.equal(win.KPlayers.findByName("Hidden One"), "");
  assert.equal(win.KPlayers.findByName("nobody"), "");
  assert.equal(win.KPlayers.findByName(""), "");
});

test("the lookup box: the address is checked before use, the box is plain text, and the URL keeps only ?a=", () => {
  const html = read("web/me.html"), js = read("web/me.js");
  assert.match(html, /id="me-q"[^>]*aria-label/);
  assert.match(js, /P\.isKoinosAddress\(q\)/);
  assert.match(js, /history\.replaceState\(null, "", `\?a=\$\{a\}`\)/);
  assert.doesNotMatch(js, /innerHTML/);
});

// R4-91 L-1: ?a=<not an address> is ignored (falls back to "", i.e. my own profile); a real address is taken.
function fromLinkWith(search) {
  const src = read("web/me.js"), line = src.split("\n").find((l) => l.includes("const fromLink = "));
  assert.ok(line, "fromLink is in me.js");
  const P = { ADDR: /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/ };
  return new Function("location", "URLSearchParams", "P", line + "\nreturn fromLink();")({ search }, URLSearchParams, P);
}
test("?a=notanaddress falls back to an empty string; a well-formed address is used", () => {
  assert.equal(fromLinkWith("?a=notanaddress"), "");
  assert.equal(fromLinkWith("?a="), "");
  assert.equal(fromLinkWith(""), "");
  assert.equal(fromLinkWith("?a=" + ME), ME);
});

test("someone else's profile says 'Share this profile' and 'Games this week'; yours says 'my' and 'Your'", () => {
  const js = read("web/me.js");
  assert.match(js, /mine \? "Share my profile" : "Share this profile"/);
  assert.match(js, /mine \? "Your games this week" : "Games this week"/);
  assert.match(read("web/me.html"), /id="me-games-h"/);
});
