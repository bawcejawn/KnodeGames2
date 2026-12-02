// Last Node guest copy and the "stall" (M-892, D-957/D-958, 29 Nov 2026): one clear message for a player who knows no
// crypto. A guest is never told it "can't win"; whether free play pays the 2 + 1 VHP prize follows the owner's switch
// (prize-settings, game 13), so the page is never wrong either way; one big Play free button; "node" is explained in
// one line; no gambling words; the clock no longer sits at 0:00 while the hour's data is on its way.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const js = read("web/lastnode.js"), html = read("web/lastnode.html"), box = JSON.parse(read("tools/page-box.json"));

test("a guest is never told it can't win", () => {
  assert.doesNotMatch(js, /can't win|cannot win|this is a staked game/);
  assert.match(js, /\(playing free as a guest\)/);
});

test("the free-prize line follows game 13's switch (true when on, true when off, silent when unknown)", () => {
  const a = js.indexOf("  const PRIZE_URL"), b = js.indexOf("  function prizeLine(");
  const c = js.indexOf("\n  }", b) + 4;
  const make = (rows) => new Function("fetchJson", `${js.slice(a, c)}; prizeRows = ${JSON.stringify(rows)}; return { prizeLine, freePrizeOn };`)(async () => ({}));
  assert.match(js.slice(a, b), /prize-settings\/free-prizes\.json/);
  const off = make([{ from: 3, on: false }]);
  assert.match(off.prizeLine(6), /This week it pays no VHP prize/);
  const on = make([{ from: 3, on: false }, { from: 7, on: true }]);
  assert.match(on.prizeLine(6), /pays no VHP prize/);
  assert.match(on.prizeLine(7), /the two best free players this week win 2 VHP and 1 VHP\. Guests can win too\./);
  assert.equal(make(null).prizeLine(7), "");
  assert.equal(on.freePrizeOn(undefined), null);
});

test("no wallet: one big Play free button, and 'node' explained in plain words", () => {
  assert.match(js, /"Play free: pick a node"/);
  assert.match(js, /"A node is a computer that runs Koinos\. Free, no crypto needed\."/, "short words (owner, 1 Dec D-1081)");
  assert.doesNotMatch(js, /Tap the button, then/);
  assert.doesNotMatch(js, /Connect a wallet to pick \(Kondor, KOIN Vault or a guest wallet\)/);
  assert.match(box["lastnode.html"][1], /^Pick a node \(one of the computers that run Koinos\); each hour the unluckiest node is knocked out\. Free to play\.$/);
  // The switch file: the data mirror first, GitHub as the fallback, so the CSP allows prize-settings/ (M-987).
  assert.match(html, /connect-src [^;]*https:\/\/raw\.githubusercontent\.com\/bawcejawn\/KnodeGames2\/prize-settings\//);
});

test("the clock never sits at 0:00 waiting for the hour's data", () => {
  assert.match(js, /waiting \? "Next cut soon"/);
  assert.match(js, /its cut comes when the hour's data is in/);
});

test("no gambling words on the page or in its script", () => {
  for (const [name, t] of [["lastnode.html", html], ["lastnode.js", js]]) assert.doesNotMatch(t, /\b(bet|bets|betting|wager|odds|jackpot|gamble|gambling|parlay|casino)\b/i, name);
});

// Repo Lens 3 R3-53 (M-922): run the real code, not just match its text.
test("bug A: tick() keeps \"Next cut soon\" once the hour has ended (it used to put 0:00 back every second)", () => {
  const a = js.indexOf("  function tick() {"), b = js.indexOf("\n  }\n", a) + 4;
  const H = 3600000, start = Date.UTC(2026, 10, 29, 14), els = {};
  const $ = (id) => (els[id] ||= { textContent: "", className: "", classList: { on: false, toggle(c, v) { this.on = v; } } });
  const s0 = js.indexOf("  function setClock(text) {"), s1 = js.indexOf("\n  }\n", s0) + 4;
  const make = (now, hoursIn) => new Function("$", "nowT", "shownEvent", "result", "L", "RULER", "H", "timer", "render", "liveHours", `let lastStale = 0;\n${js.slice(s0, s1)}\n${js.slice(a, b)}\nreturn tick;`)(
    $, () => now, () => ({ ev: { start }, df: { start, field: { nodes: [] }, hours: new Array(hoursIn).fill({}) } }),
    () => ({ done: false, cuts: [] }), {}, true, H, (ms) => `T${Math.round(ms / 1000)}`, () => {}, () => ({ hours: [] }));
  els["ev-tag"] = { textContent: "Live" };
  make(start + 6 * H + 20 * 60000, 5)();   // hour 6 ended 20 minutes ago, its data not in yet
  assert.equal($("ev-clock").textContent, "Next cut soon");
  assert.equal($("ev-clock").classList.on, true, "words get the smaller clock size");
  assert.doesNotMatch($("ev-clockbox").className, /hot/);
  make(start + 5 * H + 30 * 60000, 5)();   // mid-hour: the countdown
  assert.equal($("ev-clock").textContent, "T1800");
  assert.equal($("ev-clock").classList.on, true, "the test timer() returns 'T…', a word");
});

test("bug B: the prize line reads the week from the real board.json shape (week is { week, start, rows })", () => {
  const a = js.indexOf("  const PRIZE_URL"), b = js.indexOf("  function prizeLine(");
  const c = js.indexOf("\n  }", b) + 4;
  const make = (rows) => new Function("fetchJson", `${js.slice(a, c)}; prizeRows = ${JSON.stringify(rows)}; return { prizeLine, boardWeek };`)(async () => ({}));
  const board = { v: 1, updated: "2026-11-29T21:00:00Z", today: null, week: { week: 6, start: "2026-11-30T00:00:00Z", rows: [] }, lastWeek: { week: 5, rows: [] }, allTime: [] };
  const off = make([{ from: 3, on: false }]), on7 = make([{ from: 3, on: false }, { from: 7, on: true }]);
  assert.equal(off.boardWeek(board), 6);
  assert.equal(off.boardWeek({ week: 6 }), null, "a bare number is not the board's shape");
  assert.match(off.prizeLine(off.boardWeek(board)), /This week it pays no VHP prize/);
  assert.match(on7.prizeLine(on7.boardWeek({ ...board, week: { ...board.week, week: 7 } })), /Guests can win too/);
  assert.equal((js.match(/prizeLine\(boardWeek\(board\)\)/g) || []).length, 2, "both calls use boardWeek");
  assert.doesNotMatch(js, /prizeLine\(board && board\.week\)/);
});

test("names fit at every width without breaking letter by letter (30 Nov live check, owner 1 Dec D-1081); clock words get a smaller size", () => {
  const css = read("web/lastnode.css");
  const one = ".ln .hist td.who a { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }";
  const at = css.indexOf(one);
  assert.ok(at > 0 && !/@media[^{]*\{[^}]*$/.test(css.slice(0, at)), "one line with an ellipsis, at every width");
  assert.doesNotMatch(css, /\.hist td\.who[^{]*\{[^}]*overflow-wrap: anywhere/, "never a letter-by-letter break");
  assert.match(css, /\.ln table\.hist \{ table-layout: fixed; \}/, "the table stays inside its card");
  assert.ok(css.indexOf(".ln .hist td.who > span.ln-whobox { display: flex; min-width: 0; }") > css.lastIndexOf("span.ln-whobox { display: inline-flex"), "flex after inline-flex");
  assert.match(css, /\.ln-clock b\.ln-clock-word \{ font-size: clamp\(28px, 7vw, 44px\); line-height: 1\.05; \}/);
  assert.equal((js.match(/\$\("ev-clock"\)\.textContent = /g) || []).length, 0, "every clock write goes through setClock");
  assert.ok((js.match(/setClock\(/g) || []).length >= 6, "setClock is defined and used");
  assert.match(js, /b\.classList\.toggle\("ln-clock-word", !\/\^\[0-9\]\/\.test\(String\(text\)\)\)/);
});

test("DoD-4 (RL3, 30 Nov): no × sign in the lane words, the title red passes 4.5:1, the free-play note is not dated", () => {
  assert.doesNotMatch(js, /`×\$\{fmt\(nd\.h, 2\)\} a block`|`×\$\{fmt\(info\.h, 2\)\}`/);
  assert.match(js, /`\$\{fmt\(nd\.h, 2\)\} steps a block`/);
  assert.match(read("web/lastnode.css"), /--ln-accent: #CF2C44;/);
  assert.doesNotMatch(html, /pays no VHP prize for now/);
});
