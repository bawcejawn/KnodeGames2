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
  assert.match(js, /A node is one of the computers that run the Koinos network\. Pick the one you think lasts longest\. It's free: no crypto needed\./);
  assert.doesNotMatch(js, /Connect a wallet to pick \(Kondor, KOIN Vault or a guest wallet\)/);
  assert.match(box["lastnode.html"][1], /^Pick a node \(one of the computers that run Koinos\); each hour the unluckiest node is knocked out\. Free to play\.$/);
  // The switch file is read through the site's data mirror (data.knodegames.com, already allowed); the CSP is unchanged.
  assert.doesNotMatch(html, /KnodeGames2\/prize-settings\//);
});

test("the clock never sits at 0:00 waiting for the hour's data", () => {
  assert.match(js, /waiting \? "Next cut soon"/);
  assert.match(js, /its cut comes when the hour's data is in/);
});

test("no gambling words on the page or in its script", () => {
  for (const [name, t] of [["lastnode.html", html], ["lastnode.js", js]]) assert.doesNotMatch(t, /\b(bet|bets|betting|wager|odds|jackpot|gamble|gambling|parlay|casino)\b/i, name);
});
