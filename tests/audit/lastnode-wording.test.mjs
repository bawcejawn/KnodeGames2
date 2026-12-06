// Last Node page wording (owner, 23 Nov 2026, option A; M-454/M-463/M-494): "Last Node Standing" in solid letters and one
// spelling, the tagline, "unluckiest" (never "slowest") in the description, no stray "null" in "Your run".
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
const read = (f) => fs.readFileSync(new URL(`../../web/${f}`, import.meta.url), "utf8");
const html = read("lastnode.html"), css = read("lastnode.css"), js = read("lastnode.js");

test("the title is 'Last Node Standing' in solid letters, with the tagline", () => {
  assert.match(html, /<h1>Last Node <span>Standing<\/span><\/h1>/);
  assert.match(html, /<p class="ln-tagline">Every hour one node is knocked out\. Be on the last one\.<\/p>/);
  assert.match(html, /<title>Last Node Standing · Every hour one node is knocked out<\/title>/);
  assert.doesNotMatch(css, /text-stroke/);
  assert.doesNotMatch(css, /\.ln-hero h1 \{[^}]*text-transform/);
});

test("the cut is the unluckiest node, not the slowest", () => {
  assert.doesNotMatch(html, /slowest/i);
  assert.match(html, /<meta name="description" content="[^"]*unluckiest node is knocked out/);
});

test("labels spell the name one way, and 'Your run' never shows null", () => {
  assert.doesNotMatch(js, /"last node standing"|"The last node standing"/);
  assert.doesNotMatch(js, /"Play free"\) : null\)/);
});

test("DoD-4 share: 'Copy my race' text once a run is over, nothing while it runs, no gambling words", async () => {
  const { pathToFileURL } = await import("node:url");
  await import(pathToFileURL(new URL("../../web/lastnode-math.js", import.meta.url).pathname).href);
  const L = globalThis.KLastNode, name = (a) => `N-${a}`;
  assert.equal(typeof L.shareText, "function");
  assert.equal(L.shareText({ entered: true, node: "x", survived: 3, points: 3, out: 0, rode: false }, name, "Wed 1:00 AM"), "", "still riding");
  assert.equal(L.shareText({ entered: false }, name, "Wed 1:00 AM"), "");
  assert.equal(L.shareText({ entered: true, node: "x", survived: 9, points: 14, out: 0, rode: true, jumped: false }, name, "Wed 1:00 AM"),
    "Last Node Standing, the Wed 1:00 AM race: I rode N-x home. 9 cuts survived, 14 points.\nhttps://knodegames.com/lastnode.html");
  assert.equal(L.shareText({ entered: true, node: "y", survived: 1, points: 1, out: 2, rode: false }, name, "Wed 1:00 AM"),
    "Last Node Standing, the Wed 1:00 AM race: My node N-y was knocked out at cut 2. 1 cut survived, 1 point.\nhttps://knodegames.com/lastnode.html");
  assert.match(L.shareText({ entered: true, node: "x", survived: 9, points: 12, out: 0, rode: true, jumped: true }, name, "Wed 1:00 AM"), /home after a jump\./);
  assert.match(js, /parts\.push\(runCard\(st, df, res\), shareRow\(st, ev\)\)/, "the button shows under the finished run card");
  assert.match(js, /box\.replaceChildren\(\.\.\.parts\.filter\(Boolean\)\)/, "no 'null' text while there is nothing to share");
  assert.match(js, /"Copy my race"/);
  for (const w of ["bet", "wager", "odds", "jackpot", "pot"]) assert.doesNotMatch(js.slice(js.indexOf("function shareRow")), new RegExp(`\\b${w}\\b`, "i"));
});

test("DoD-4 standard page (1 Dec): Your run under the title, reference parts folded and closed", () => {
  const i = (s) => html.indexOf(s);
  assert.ok(i('id="event-box"') < i('id="me-box"') && i('id="me-box"') < i('id="arena"'), "Your run sits between the title and the arena");
  assert.match(html, /<details class="ln-panel ln-fold kg-more" id="field-box">/, "the Scouting report is a fold-out, closed");
  assert.match(html, /<details class="ln-panel explain ln-fold kg-more" id="how"[^>]*>/, "How it works is a fold-out, closed");
  assert.doesNotMatch(html, /<details[^>]*\bopen\b[^>]*id="(field-box|how)"/);
  assert.match(html, /<details class="ln-fold-note kg-more"><summary>How points and the two boards work<\/summary>/);
  assert.doesNotMatch(html, /ln-grid2/);
  for (const id of ["field-rows", "field-sub", "me", "me-who", "track", "ln-board", "board-box", "lastnode-stake"]) assert.ok(html.includes(`id="${id}"`), id);
});

test("DoD-4 arena: more than 7 nodes shows the leader, your node, the node at risk and the 4 nearest the cut", () => {
  const a = js.indexOf("  let lanesAll = false;"), b = js.indexOf("  function moreLanes(");
  const make = (all) => new Function(`${js.slice(a, b).replace("let lanesAll = false;", `let lanesAll = ${all};`)}\nreturn shortLanes;`)();
  const list = Array.from({ length: 12 }, (_, k) => ({ a: "n" + k }));
  const short = make(false)(list, ["n5", null]);
  assert.deepEqual(short.shown.map((x) => x.a), ["n0", "n5", "n8", "n9", "n10", "n11"]);
  assert.equal(short.hidden, 6);
  assert.equal(make(false)(list, [null, undefined]).shown.length, 5);
  assert.equal(make(true)(list, []).shown.length, 12, "Show all");
  assert.equal(make(false)(list.slice(0, 7), []).shown.length, 7, "7 or fewer: all shown");
  assert.match(js, /`Show all \$\{SL\.total\} nodes \(\$\{SL\.hidden\} more\)`/);
  assert.equal((js.match(/moreLanes\(track, SL\);/g) || []).length, 2, "both arena paths");
});

test("Last Node doc: week-7 rule, free-prize switch, hold gap and runbook", () => {
  const doc = fs.readFileSync(new URL("../../docs/games/LastNodeStanding.md", import.meta.url), "utf8");
  assert.match(doc, /FINAL_LUCK_FROM_WEEK = 7/);
  assert.match(doc, /off through week 6 and on from week 7/);
  assert.match(doc, /a held Last Node week rolls over/);
  assert.match(doc, /## If something goes wrong \(runbook\)/);
  assert.match(doc, /npm run prizes -- on 13 --send --from <week>/);
  assert.doesNotMatch(doc, /Paused \(D-113\)/);
});

test("follow-up to #269 (UI Hub, RL6): kit folds, short waiting line, no 'ruler' above the folds", () => {
  assert.equal((html.match(/<details class="[^"]*\bkg-more\b[^"]*"/g) || []).length, 4, "the four folds (with Last race, hour by hour) use the kit's More row");
  assert.doesNotMatch(css, /content: "Show"|content: "Hide"/, "the kit's › replaces Show / Hide");
  assert.match(html, /id="picks-soon">Picks open soon\. Watch the race meanwhile\.</);
  assert.doesNotMatch(js, /VHP ruler's field card/);
  assert.match(js, /nodes, from the field list \(VHP as of/);
});

test("owner F3 (2 Dec): a wallet with a nickname shows the nickname alone; others a short address (3 named + 2 unnamed)", () => {
  const a = js.indexOf("  const shortAddr = "), b = js.indexOf("\n", js.indexOf("  const nameOf = ", a)) + 1;
  const isAddr = (x) => typeof x === "string" && /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(x);
  const NAMES = { "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr": "KnodeGames pool" };
  const nicks = { "1MbsVfNw6yzQqA8499d8KQj8qdLyRs8CzW": "@jgapool", "15NZhQoewzsbVUcSVsZ8BEBEKgaBNPLLgZ": "Armana", "1DAHmrA2Sg5PRCm6vuHYnDiJdcH3cobBrd": "@bawcejawn" };
  const KNames = { name: (x) => nicks[x] || "", short: (x) => x.slice(0, 6) + "…" + x.slice(-4), of: () => { throw new Error("KNames.of must not be used"); } };
  const make = (w) => new Function("window", "isAddr", "NAMES", `${js.slice(a, b)}\nreturn nameOf;`)(w, isAddr, NAMES);
  const nameOf = make({ KNames });
  assert.equal(nameOf("1MbsVfNw6yzQqA8499d8KQj8qdLyRs8CzW"), "@jgapool");
  assert.equal(nameOf("15NZhQoewzsbVUcSVsZ8BEBEKgaBNPLLgZ"), "Armana");
  assert.equal(nameOf("1DAHmrA2Sg5PRCm6vuHYnDiJdcH3cobBrd"), "@bawcejawn");
  assert.equal(nameOf("1J5njvXdSUYhZ8c9sQ3pLmKx7aT4qRrMuE"), "1J5njv…rMuE", "unnamed: short address");
  assert.equal(nameOf("12QQJvA8kLm3NpQr7sTuVwXyZ2b4c6aj9i"), "12QQJv…aj9i", "unnamed: short address");
  assert.equal(nameOf("1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr"), "KnodeGames pool", "built-in name when names.js has none");
  assert.equal(nameOf("not an address"), "–");
  assert.equal(make({})("1J5njvXdSUYhZ8c9sQ3pLmKx7aT4qRrMuE"), "1J5njv…rMuE", "names.js not loaded yet");
  for (const v of ["1MbsVfNw6yzQqA8499d8KQj8qdLyRs8CzW", "15NZhQoewzsbVUcSVsZ8BEBEKgaBNPLLgZ"]) assert.doesNotMatch(nameOf(v), / · /, "never 'nickname · address'");
  assert.doesNotMatch(js, /KNames\.of\(/);
  assert.match(js, /name: nameOf, link:/, "the leaderboard uses the same names");
});

test("IDEAS 2 (2 Dec): 'Your node right now' line on the arena's luck order", async () => {
  const { pathToFileURL } = await import("node:url");
  await import(pathToFileURL(new URL("../../web/lastnode-math.js", import.meta.url).pathname).href);
  const L = globalThis.KLastNode, name = (a) => ({ k: "Knode", b: "@pool", z: "Armana" })[a] || a;
  const order = ["a", "k", "c", "d", "b", "z"]; // best luck first; "z" is out if the cut were now
  assert.equal(L.whereNow(order, "k", name, { measured: true, wouldGo: "z" }), "Knode is 2nd of 6 standing: 4 places above the cut.");
  assert.equal(L.whereNow(order, "d", name, { measured: true, wouldGo: "z" }), "d is 4th of 6 standing: 2 places above the cut.");
  assert.equal(L.whereNow(order, "b", name, { measured: true, wouldGo: "z" }), "@pool is 5th of 6 standing: 1 place above the cut.");
  assert.equal(L.whereNow(order, "z", name, { measured: true, wouldGo: "z", backup: "k" }), "Armana is in the danger spot: out if the cut were now. If Armana is cut, your backup Knode takes over.");
  assert.equal(L.whereNow(order, "z", name, { measured: true, wouldGo: "z", backup: "k", jumped: true }), "Armana is in the danger spot: out if the cut were now.", "no second jump");
  assert.equal(L.whereNow(order, "z", name, { measured: true, wouldGo: null }), "Armana is last of 6 on luck so far.", "between hours: no 'out if the cut were now'");
  assert.equal(L.whereNow(["k"], "k", name, { measured: true }), "Knode is the last node standing.");
  assert.equal(L.whereNow(order, "k", name, { measured: false }), "", "no luck measured yet: say nothing");
  assert.equal(L.whereNow(order, "x", name, { measured: true }), "", "not standing: say nothing");
  assert.equal(L.whereNow(Array.from({ length: 12 }, (_, i) => "n" + i), "n10", name, { measured: true }), "n10 is 11th of 12 standing: 1 place above the cut.");
  assert.match(js, /L\.whereNow\(V\.standing\.map\(\(x\) => x\.a\), st\.node, nameOf, \{ wouldGo: V\.wouldGo, backup: st\.backup, jumped: st\.jumped, measured: V\.luck\.size > 0 \}\)/);
  for (const w of ["bet", "odds", "wager", "pot"]) assert.doesNotMatch(L.whereNow.toString(), new RegExp(`\\b${w}\\b`));
});

test("IDEAS 3 (2 Dec): last race recap from the published board only", async () => {
  const { pathToFileURL } = await import("node:url");
  await import(pathToFileURL(new URL("../../web/lastnode-math.js", import.meta.url).pathname).href);
  const L = globalThis.KLastNode;
  const b = { today: { day: "2026-12-02", rows: [{ a: "x", place: 1, pts: 10 }, { a: "me", place: 2, pts: 1 }, { a: "y", place: 3, pts: 0 }] },
    week: { week: 6, rows: [{ a: "me", place: 4, pts: 18 }] } };
  assert.equal(L.recapLine(b, "me", "Wed 2 Dec"), "Last race (Wed 2 Dec): 1 point, 2nd of 3 players. This week: 4th on the Free play board with 18 points.");
  assert.equal(L.recapLine(b, "x", "Wed 2 Dec"), "Last race (Wed 2 Dec): 10 points, 1st of 3 players.", "no week row: the day part only");
  assert.equal(L.recapLine(b, "nobody", "Wed 2 Dec"), "", "not in that race: say nothing");
  assert.equal(L.recapLine(null, "me", "x"), "");
  assert.equal(L.recapLine({ today: { rows: [{ a: "me", place: 0, pts: 3 }] } }, "me", "x"), "", "a bad row says nothing");
  for (const w of ["bet", "odds", "wager", "pot", "prize", "VHP"]) assert.doesNotMatch(L.recapLine.toString(), new RegExp(`\\b${w}\\b`));
  assert.match(js, /bt\.day !== ev\.day/, "shown only once the page has moved on to another day's race");
  assert.match(js, /L\.recapLine\(board, who, dayLabel\(bt\.day\)\)/);
});

test("IDEAS A2 (3 Dec): last race, hour by hour, from its own cuts", async () => {
  const { pathToFileURL } = await import("node:url");
  await import(pathToFileURL(new URL("../../web/lastnode-math.js", import.meta.url).pathname).href);
  const L = globalThis.KLastNode, name = (a) => ({ a: "@pool", b: "Armana", c: "Knode", w: "JGA#3" })[a] || a;
  const when = (at) => `${9 + at}:00 AM`;
  const cuts = [{ at: 1, a: "a", why: "no entry" }, { at: 1, a: "b", why: "luck" }, { at: 2, a: "c", why: "void" }];
  assert.deepEqual(L.raceStory(cuts, "w", name, when), [
    "Hour 1 (10:00 AM): @pool (no entry) and Armana (worst luck) out.",
    "Hour 2 (11:00 AM): Knode (VHP left the band) out.",
    "JGA#3 was the last node standing.",
  ]);
  assert.deepEqual(L.raceStory([], "w", name, when), [], "no cuts: nothing");
  assert.equal(L.raceStory(cuts, null, name, null).at(-1), "No winner: no node finished the race.");
  assert.match(L.raceStory(cuts, "w", name, null)[0], /^Hour 1: /, "no clock: just the hour");
  for (const w of ["bet", "odds", "wager", "pot", "prize"]) assert.doesNotMatch(L.raceStory.toString(), new RegExp(`\\b${w}\\b`));
  assert.match(html, /id="story-box" hidden/, "folded and hidden until a finished race is loaded");
  assert.match(js, /L\.raceStory\(r\.cuts, r\.winner, nameOf, \(at\) => etClock\(/, "story times in ET (RL6)");
  assert.match(js, /const etClock = \(t\) => `\$\{new Date\(t\)\.toLocaleTimeString\("en-US", \{ hour: "numeric", minute: "2-digit", timeZone: ET \}\)\} ET`/);
});

test("IDEAS A3 (3 Dec): helpful picker: the same three counts for every node (RL3 + Vault words)", async () => {
  const { pathToFileURL } = await import("node:url");
  await import(pathToFileURL(new URL("../../web/lastnode-math.js", import.meta.url).pathname).href);
  const L = globalThis.KLastNode;
  const nodes = ["a", "b", "c", "d", "e"];
  const races = [
    { nodes, cuts: [{ a: "e" }, { a: "d" }, { a: "c" }, { a: "b" }], winner: "a" }, // c cut with 3 standing
    { nodes, cuts: [{ a: "a" }, { a: "e" }, { a: "d" }, { a: "c" }], winner: "b" },
    { nodes: ["a", "b", "c"], cuts: [{ a: "c" }, { a: "a" }], winner: "b" },
  ];
  assert.deepEqual(L.nodeRecord(races, "a"), { in: 3, last3: 2, won: 1 });
  assert.deepEqual(L.nodeRecord(races, "b"), { in: 3, last3: 3, won: 2 });
  assert.deepEqual(L.nodeRecord(races, "c"), { in: 3, last3: 3, won: 0 }, "a 3-node race: everyone was in the last 3");
  assert.deepEqual(L.nodeRecord(races, "e"), { in: 2, last3: 0, won: 0 });
  assert.equal(L.recordLine(L.nodeRecord(races, "a")), "Last 7 races: in 3 · lasted to the last 3: 2 · won: 1");
  assert.equal(L.recordLine(L.nodeRecord(races, "e")), "Last 7 races: in 2 · lasted to the last 3: 0 · won: 0", "zeros shown, same template");
  assert.equal(L.recordLine(L.nodeRecord(races, "z")), "New in the field");
  assert.equal(L.HISTORY_NOTE, "History only. Luck is new every hour: the past doesn't predict the next race.");
  for (const w of ["odds", "chance", "likely", "best", "safe", "favourite", "bet", "prize", "VHP", "out early"])
    assert.doesNotMatch(L.recordLine.toString() + L.nodeRecord.toString() + L.HISTORY_NOTE, new RegExp(`\\b${w}\\b`, "i"));
  assert.match(js, /history \? el\("small", \{ class: "ln-hist", text: L\.recordLine\(L\.nodeRecord\(history, a\)\) \}\) : null/);
  assert.match(js, /history = races\.length >= 3 \? races : null/, "only with 3 or more finished races");
  assert.match(js, /if \(!historyAsked\) loadHistory\(nx\.start\)/, "read only when the pick list is shown");
  assert.doesNotMatch(js, /sort\([^)]*nodeRecord/, "the list is never sorted by the history");
  assert.match(js, /badge\(a, "sm"\), el\("b", \{ text: nameOf\(a\) \}\)/, "pick cards: nicknames alone");
});

test("IDEAS A4 (3 Dec): the tab title follows a live race (RL6 words)", async () => {
  const { pathToFileURL } = await import("node:url");
  await import(pathToFileURL(new URL("../../web/lastnode-math.js", import.meta.url).pathname).href);
  const L = globalThis.KLastNode;
  assert.equal(L.tabTitle({ live: true, minsLeft: 11.2, standing: 6, node: "Knode", place: 2 }), "Cut in 12 min · Knode 2nd of 6 · Last Node");
  assert.equal(L.tabTitle({ live: true, minsLeft: 11.2, standing: 6, node: "Knode", place: 6, danger: true }), "Cut in 12 min · Knode out if cut now · Last Node");
  assert.equal(L.tabTitle({ live: true, waiting: true, minsLeft: -3, standing: 6, node: "Knode", place: 2 }), "Next cut soon · Knode 2nd of 6 · Last Node");
  assert.equal(L.tabTitle({ live: true, minsLeft: 0.2, standing: 9, node: "" }), "Cut in 1 min · 9 standing · Last Node");
  assert.equal(L.tabTitle({ live: false, standing: 1 }), "", "no race live: the page's own title");
  for (const w of ["bet", "odds", "prize", "VHP", "win big"]) assert.doesNotMatch(L.tabTitle.toString(), new RegExp(`\\b${w}\\b`, "i"));
  assert.match(js, /setTitle\(L\.tabTitle\(\{ live: !res\.done && now >= ev\.start, waiting,/);
  assert.match(js, /const PAGE_TITLE = typeof document === "undefined" \? "" : document\.title;/);
  assert.doesNotMatch(js, /Notification\.requestPermission/, "no notification permission");
});
