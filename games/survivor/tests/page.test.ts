// Survivor's page (survivor.js) reads the files the kit's real recorder wrote: a season week recorded hour by hour on
// fake nodes and the ruler's test chain, published as KG parts v1 folders through the kit's publish check, then decoded
// and read by the page's own code (the functions survivor.js exports, the same ones its screen uses). Every player's
// lives, days, score, place and day-by-day log must equal math.js playing the same season from the same cards.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { R, timeline, FROM, N, T_FIRST } from "../../../tests/audit/race-ruler.fixture.mjs";
import { kitConfig, loadManifest } from "../../../kit/recorder/manifest.ts";
import { Replay } from "../../../kit/testing/replay.ts";
import { fakeNode, world, type World } from "../../../kit/testing/fake-nodes.ts";
import { at, HOUR } from "../../../kit/testing/fake-clock.ts";
import { makeGame, settingsFor } from "../recorder.ts";
import * as S from "../math.js";
// @ts-ignore: the page is plain JavaScript (an ES module; its screen code runs only with a document)
import { page } from "./load-page.mjs";
const { decodePart, weekFromParts, weekFromFile, seasonView, placesOf } = page;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const WEEK = 2;
const W = ["a", "b", "c", "d", "e", "f"].map((c) => "1" + c.repeat(33));
const [PA, PB, PC, PD, PE] = ["A", "B", "C", "D", "E"].map((c) => "1" + c.repeat(33));
const blockAt = async (ms: number) => FROM + Math.ceil((ms - T_FIRST) / 3000);
const stake = (vhp: number) => ({ week_stake: String(vhp * 1e8), peak_stake: String(vhp * 1e8) });

function seasonWorld(picks: Record<string, (string | null)[]>, staked: string[]): World {
  const wd = world(at(WEEK + 1, 0, 3), { gamePlayers: Object.fromEntries(staked.map((a) => [a, stake(2)])) });
  wd.config.v6_rule_week_plus_one = "1";
  wd.lib = FROM + N - 1;
  wd.blockT0 = T_FIRST - FROM * 3000;
  wd.picks = {};
  for (const [a, xs] of Object.entries(picks)) xs.forEach((p, i) => {
    if (!p) return;
    const day = S.weekStart(WEEK) + i * S.DAY;
    (wd.picks![`3:${day / S.DAY}`] ??= []).push({ player: a, pick: { producers: [p], time: String(day - S.DAY) } });
  });
  return wd;
}
const nodes = (wd: World): [any, any] => [fakeNode("a", () => wd), fakeNode("b", () => wd)];
const readFolder = (dir: string) => {
  const m = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  return m.parts.map((p: any) => decodePart(fs.readFileSync(path.join(dir, p.name), "utf8")));
};

test("page: reads the kit's parts folders and shows exactly the season math.js plays", async () => {
  const picks: Record<string, (string | null)[]> = {
    [W[0]]: [PA, PB, PC, PD, PE, PA],          // PA again on day 6: already used
    [W[1]]: [PE, PD, PC, PB, PA, PE],
    [W[2]]: [PB, PB, PC, PD, PE, PA],          // PB twice
    [W[3]]: [PC, null, PA, PB, PD, PE],        // a missed day
    [W[4]]: [null, PA, PB, PC, PD, PE],        // no day-1 pick: not in the season
    [W[5]]: [PD, PC, PB, PA, PE, null],
  };
  const stakedList = [W[0], W[1]];
  const wd = seasonWorld(picks, stakedList), L = R.ledger(timeline());
  // The test chain is in early November: the season starts on the test's own week (game.json says week 6 on mainnet).
  const cfg = { ...kitConfig(loadManifest("survivor", ROOT)), firstWeek: WEEK };
  assert.equal(cfg.parts, "d", "Survivor's week files are KG parts v1 folders (CAPACITY_STANDARD rule 4)");
  const rp = new Replay(makeGame(WEEK) as any, cfg);
  let h: any;
  for (let i = 0; i < 4; i++) { h = await rp.hour(nodes(wd), wd.time + 5 * 60000, { vhpLedger: L }); wd.time += HOUR; }
  assert.equal(h.error, undefined, h.error);
  assert.equal(h.result?.state, "final", JSON.stringify(h.result?.alerts));
  const dir = path.join(rp.pub, "W002");
  assert.ok(fs.existsSync(path.join(dir, "manifest.json")), "the week is a parts folder");
  const wk = weekFromParts(readFolder(dir));
  assert.equal(wk.week, WEEK);
  assert.equal(wk.state, "final");
  assert.equal(wk.rounds.length, 6);

  // The same week as the kit's own reader rebuilds it, in the one-file form: the page reads it the same way.
  const one = weekFromFile(rp.read("W002.json"));
  assert.deepEqual(one.rounds, wk.rounds, "parts and one-file forms give the page the same rounds");

  // The display column: each player's pick that day, from the chain.
  for (let n = 1; n <= 6; n++) {
    const id = wk.rounds[n - 1][0];
    for (const [a, xs] of Object.entries(picks)) if (wk.pk.get(id)?.has(a)) assert.equal(wk.pk.get(id).get(a), xs[n - 1] ?? null, `${a} day ${n}`);
  }

  // math.js on the same cards.
  const days: any[] = [];
  for (let n = 1; n <= 6; n++) {
    const day = S.weekStart(WEEK) + (n - 1) * S.DAY, s = await settingsFor(day, blockAt);
    days.push(S.dayFromCard(JSON.parse(R.cardJson(R.scoreCard(L, R.makeCard(L, { ...s, c: BigInt(s.c) })))), n));
  }
  const want = S.playSeason(days, new Map(Object.entries(picks).map(([a, xs]) => [a, xs.map((p, i) => [i + 1, p] as [number, string | null]).filter((x) => x[1]) as [number, string][]])), new Set(stakedList)).players;
  const v = seasonView([wk]);
  assert.equal(v.decided, 6);
  assert.deepEqual(v.players.map((x: any) => x.a).sort(), [...want.keys()].sort(), "the season's players: a day-1 pick joins");
  for (const x of v.players) {
    const y = want.get(x.a)!;
    assert.equal(x.board, y.board, `${x.a} board`);
    assert.equal(x.lives, Math.max(0, y.lives), `${x.a} lives`);
    assert.equal(x.days, y.days, `${x.a} days`);
    assert.equal(x.total, y.total, `${x.a} total`);
    assert.equal(x.outN, y.outN, `${x.a} out day`);
    assert.equal(x.standing, y.standing, `${x.a} standing`);
    // The page's day log, from the published points: a lost life where math.js's code costs one.
    const lost = [...y.log].map((c: string) => (c === "s" || c === "v" || c === "x" ? "safe" : c === "-" ? "skip" : "life"));
    assert.deepEqual(x.log.map((l: any) => l.what), lost, `${x.a} log (${y.log})`);
  }
  for (const board of ["staked", "free"]) {
    const mine = placesOf(v.players, board).map((x: any) => [x.a, x.place]);
    const ref = S.rank([...want.values()].filter((x: any) => x.board === board).map((x: any, i: number) => ({ ...x, a: [...want.keys()].find((k) => want.get(k) === x) })) as any).map((x: any) => [x.a, x.place]);
    assert.deepEqual(mine, ref, `${board} places`);
  }

  // The live copy of the season's second week (K4): open, its days pending, read alongside the first.
  const live = path.join(rp.pub, "W003");
  if (fs.existsSync(path.join(live, "manifest.json"))) {
    const w3 = weekFromParts(readFolder(live));
    assert.equal(w3.state, "open");
    const v2 = seasonView([wk, w3]);
    assert.equal(v2.decided, 6, "nothing guessed for days without results");
    assert.ok(v2.days.slice(6).every((d: any) => d.status === "p"));
  }
});

test("page: refuses anything that isn't a kgparts v1 part", () => {
  assert.throws(() => decodePart("{}"), /kgparts/);
  assert.throws(() => decodePart(JSON.stringify({ kgparts: 1, cols: [["player", "a"]], a: ["<script>"], rows: [] })), /address/);
  assert.throws(() => decodePart(JSON.stringify({ kgparts: 1, cols: [["player", "a"]], a: [], rows: [[5]] })), /address index/);
  assert.throws(() => decodePart(JSON.stringify({ kgparts: 1, cols: [["__proto__", "i"]], a: [], rows: [[1]] })), /column/);
  assert.throws(() => decodePart(JSON.stringify({ kgparts: 1, cols: [["player", "a"]], a: [], rows: [["length"]] })), /address index/);
  assert.throws(() => weekFromParts([]), /no wk part/);
});

test("page: a day that didn't count (a fallback round) shows as skipped and changes no player", () => {
  const A1 = W[0], st0 = S.standingOf({ days: 0, lives: 2, total: 0 }), st1 = S.standingOf({ days: 1, lives: 2, total: 700 });
  const wk = {
    week: 7, start: 0, state: "open", min: "100000000", players: [[A1, "0", "0", 0]],
    rounds: [["d1", 0, 0, "s", [[A1, st0]]], ["d2", S.DAY, 0, "s", [[A1, st1 - st0]]], ["d3", 2 * S.DAY, 0, "p", []]],
    pk: new Map([["d1", new Map([[A1, PA]])], ["d2", new Map([[A1, PA]])]]), next: [], fallbacks: ["d1"],
  };
  const v = seasonView([wk]);
  const x = v.players[0];
  assert.deepEqual(x.log.map((l: any) => l.what), ["skip", "safe", "pending"]);
  assert.equal(x.lives, 2); assert.equal(x.days, 1); assert.equal(x.total, 700);
  assert.equal(v.days[0].skip, true);
});

test("staking shows only when the vault takes stakes in Survivor (Vault, M-773)", () => {
  const js = fs.readFileSync(path.join(ROOT, "web/survivor.js"), "utf8"), html = fs.readFileSync(path.join(ROOT, "web/survivor.html"), "utf8");
  assert.ok(/id="board-tabs" hidden/.test(html) && /id="stake-link" hidden/.test(html) && /<div id="stake-panel" hidden><\/div>/.test(html), "Staked tab, Stake link and panel start hidden");
  assert.ok(html.includes('<p class="note" id="stake-closed">Staking in Survivor opens when Survivor joins the vault. Until then everyone plays on the Free play board.</p>'));
  assert.ok(!/weekly bucket|staked board\./i.test(html), "no promise of a staked bucket while Survivor isn't a vault game");
  assert.ok(/<script src="stake-panel\.js"><\/script>\s*<script src="lib-check\.js"><\/script>\s*<script src="countdown\.js"><\/script>\s*<script type="module" src="survivor\.js">/.test(html), "stake-panel.js loads before survivor.js");
  assert.ok(/ids\.includes\(S\.GAME_ID\)/.test(js) && /K\.stakeable\(\)/.test(js), "the same check as the Stake page: KStake.stakeable() lists game 3");
  assert.ok(/const pays = \(n\) => Number\.isInteger\(n\) && S\.freePrizeOn\(switches, n\) && stakeOpen;/.test(js), "prize text needs the switch on AND game 3 in the vault (M-790)");
  assert.ok(/id="prize-on" hidden/.test(html) && !/first paid season/.test(html) && html.includes("Season 2 starts Mon 14 Dec."), "no paid-season promise");
});

test("page source: built with textContent (no HTML strings), the rules come from games/survivor/math.js, no old files", () => {
  const js = fs.readFileSync(path.join(ROOT, "web/survivor.js"), "utf8"), html = fs.readFileSync(path.join(ROOT, "web/survivor.html"), "utf8");
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(js), "no HTML strings");
  assert.ok(/import \* as S from "\.\/games\/survivor\/math\.js"/.test(js), "the page loads ./games/survivor/math.js (the site build copies only ./games/ imports, Repo Lens L7c-1)");
  assert.ok(!/survivor-math\.js/.test(html) && /<script type="module" src="survivor\.js"><\/script>/.test(html));
  assert.ok(!/fields\.json|S0\d\d\.json/.test(js), "no reads of the old recorder's files");
  assert.ok(/https:\/\/raw\.githubusercontent\.com\/bawcejawn\/KnodeGames2\/games-data\//.test(html), "the CSP allows the games-data branch");
  assert.ok(/<details class="fold kg-more" id="curious" hidden>/.test(html) && /c\.hidden = \$\("mine-box"\)\.hidden;/.test(js), "an empty For the curious row stays hidden (Repo Lens #R3-30)");
  assert.ok(/<section class="kg-card sv-field" id="field" hidden>/.test(html) && /f\.hidden = \$\("standings-box"\)\.hidden/.test(js) && /class="kg-rows sv-field-rows"/.test(html), "F4: the field is its own card, shown once there are standings");
});

test("D-1081 clarity: one plain sentence, a top box with one button, later days folded under \"Pick ahead\"", () => {
  const html = fs.readFileSync(path.join(ROOT, "web/survivor.html"), "utf8"), js = fs.readFileSync(path.join(ROOT, "web/survivor.js"), "utf8");
  assert.ok(html.includes("Pick one block producer each day. If yours is one of the day's unluckiest, you lose a life. Lose both lives and you're out. The last players still in top the season."), "the game in one sentence, no prize promise");
  assert.ok(!/players standing win/.test(html) && html.includes("Play days are Monday to Saturday. Results show the morning after."), "Vault and RL6 words");
  assert.ok(/id="now-box"/.test(html) && /<button class="btn btn-primary sv-now-btn" type="button" id="now-btn" hidden>/.test(html), "the top box and its one button");
  assert.ok(/<details class="fold sv-ahead" id="ahead" hidden>/.test(html), "later days fold");
  assert.ok(/function renderNow\(\)/.test(js) && /list\.replaceChildren\(rows\[0\]\)/.test(js), "the next day stays open, the rest fold");
  assert.ok(!/out-zone\?/.test(js), "no jargon in the picker");
  assert.ok(js.includes('document.querySelectorAll("#days [data-lock], #days-ahead [data-lock]")'), "lock countdowns tick in the folded days too (RL7)");
});

test("D-211 / D-1095 basket: open days only, in day order, no draft equal to the pick on chain, a producer twice is refused", () => {
  const { basketPlan, BASKET_MAX } = page;
  const d = (i: number) => S.weekStart(WEEK) + i * S.DAY;
  const drafts = new Map<number, string>([[d(3), PC], [d(1), PA], [d(2), PB], [d(5), PE]]);
  const mine = new Map([[d(2), { producers: [PB] }], [d(3), { producers: [PD] }]]);
  const p = basketPlan(drafts, mine, [d(1), d(2), d(3), d(4)]);
  assert.deepEqual(p.items.map((x: any) => [x.d, x.producer, x.existing]), [[d(1), PA, null], [d(3), PC, PD]], "d(2) equals the chain, d(5) isn't open");
  assert.deepEqual(p.doubled, []);
  const twice = basketPlan(new Map([[d(1), PA], [d(2), PA], [d(3), PB]]), new Map(), [d(1), d(2), d(3)]);
  assert.deepEqual(twice.doubled, [PA]);
  assert.deepEqual(twice.items.map((x: any) => x.producer), [PB], "a doubled producer is held back until the player fixes it");
  assert.equal(BASKET_MAX, 10, "the sponsor takes 1 to 10 operations a send (Vault, 2 Dec); Survivor has at most 6 days open");
});

test("D-1095 basket on the page: one Send always in view, saved across closing the tab, plain words for a Mana shortfall", () => {
  const html = fs.readFileSync(path.join(ROOT, "web/survivor.html"), "utf8"), js = fs.readFileSync(path.join(ROOT, "web/survivor.js"), "utf8");
  assert.ok(/id="basket"[^>]*hidden/.test(html) && /id="basket-send"/.test(html) && /id="basket-clear"/.test(html), "the basket bar");
  assert.ok(html.includes("@media (max-width: 760px) { .sv-basket { position: fixed; left: 0; right: 0; bottom: calc(66px + env(safe-area-inset-bottom, 0px)); z-index: 35;"), "fixed above the 66 px bottom menu on a phone (UI Hub, RL3's #276 rule)");
  assert.ok(html.includes('"Send my picks" sends them together with one signature, up to 10 at a time.'), "the rules say how the basket works");
  assert.ok(/localStorage\.setItem\(basketKey\(basketWho\)/.test(js) && /kg\.survivor\.basket\.v1\./.test(js), "kept per wallet across closing the tab");
  assert.ok(/SP\.send\(W, p, \{ label, stillOpen/.test(js) && !/function sendPick\(/.test(js), "every send goes through the shared card, as one basket");
  assert.ok(/insufficient rc/.test(js) && js.includes("your picks are still in your basket"), "no raw \"insufficient rc\" for players");
  assert.ok(!/onclick: \(\) => sendPick/.test(js), "no per-day Send buttons left");
});

test("F1 / D-1095: the Mana estimate before Send comes from the live batch numbers (6 picks ≈ 2.9 Mana); unmeasured shows none", () => {
  const { batchMana } = page;
  const P = "1LmgqBGctL9F2YkyjTXgieTXwnYHh8Y6Pm";
  const sp = { batch: { fixed: "90000000", margin: "50000000", perOp: { [`${P}:8ce33c6c`]: "25000000" } } };
  assert.equal(Number(batchMana(sp, P, 6).toFixed(2)), 2.9);
  assert.equal(Number(batchMana(sp, P, 2).toFixed(2)), 1.9);
  assert.equal(batchMana(sp, "1Other111111111111111111111111111", 6), null, "no row for this contract: no number");
  assert.equal(batchMana(null, P, 6), null);
  assert.equal(batchMana({ batch: { fixed: "9e7", margin: "1", perOp: {} } }, P, 3), null, "bad numbers: no number");
});

test("RL6 #296: times players read are in ET, never UTC, in the basket and its messages", () => {
  const js = fs.readFileSync(path.join(ROOT, "web/survivor.js"), "utf8");
  const basket = js.slice(js.indexOf("function renderBasket("), js.indexOf("// \"For the curious\""));
  assert.ok(basket.length > 1000);
  assert.ok(!/\bUTC\b/.test(basket.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "")), "no UTC in player text");
  assert.ok(/timeZone: "America\/New_York"/.test(js) && /etTime\(nextReset\(\)\)/.test(basket) && /etTime\(S\.lockTime\(/.test(basket));
  const html = fs.readFileSync(path.join(ROOT, "web/survivor.html"), "utf8");
  assert.ok(html.includes("A day locks at 6:55 PM ET the evening before (7:55 PM ET in summer)") && !html.includes("locks at 23:55 UTC"), "the rules say the lock in ET (UI Hub)");
});

test("F4 last night: the last decided day, how many lost a life or went out, and what happened to me", () => {
  const { lastNight } = page;
  assert.equal(lastNight(null, W[0]), null);
  assert.equal(lastNight({ decided: 0, days: [], players: [] }, W[0]), null);
  const view = {
    decided: 2,
    days: [{ n: 1, day: 100, skip: false }, { n: 2, day: 200, skip: false }],
    players: [
      { a: W[0], outN: null, log: [{ n: 1, what: "safe" }, { n: 2, what: "safe" }] },
      { a: W[1], outN: null, log: [{ n: 1, what: "safe" }, { n: 2, what: "life" }] },
      { a: W[2], outN: 2, log: [{ n: 1, what: "life" }, { n: 2, what: "life" }] },
      { a: W[3], outN: 1, log: [{ n: 1, what: "life" }] },
    ],
  };
  assert.deepEqual(lastNight(view, W[0]), { n: 2, day: 200, skip: false, lost: 2, out: 1, mine: "safe" });
  assert.equal(lastNight(view, W[1]).mine, "life");
  assert.equal(lastNight(view, W[2]).mine, "out");
  assert.equal(lastNight(view, W[3]).mine, null, "out before: not in that day");
  assert.equal(lastNight(view, W[5]).mine, null);
  const skipped = { ...view, days: [view.days[0], { n: 2, day: 200, skip: true }] };
  assert.deepEqual(lastNight(skipped, W[0]), { n: 2, day: 200, skip: true, lost: 0, out: 0, mine: null });
});

test("F4 look (UI Hub plan): hero with three big numbers, last-night line, producers as kit cards with a meter", () => {
  const html = fs.readFileSync(path.join(ROOT, "web/survivor.html"), "utf8"), js = fs.readFileSync(path.join(ROOT, "web/survivor.js"), "utf8");
  assert.ok(/class="kg-card sv-now sv-hero" id="now-box"/.test(html) && /id="stat-lives"/.test(html) && /id="stat-alive"/.test(html) && /id="stat-lock"/.test(html));
  assert.ok(/id="night-line" hidden/.test(html));
  assert.ok(/class: "kg-grid sv-grid", role: "radiogroup"/.test(js) && /type: "radio", name: `sv-pick-\$\{d\}`/.test(js) && /class: "kg-meter"/.test(js));
  assert.ok(!/el\("select"/.test(js), "no dropdown left");
  assert.ok(/\$\("stat-lock"\)\.textContent = d0 \? etTime\(/.test(js) && /ET, next lock/.test(js), "the next lock in ET");
});

test("Owner bot review: a newcomer sees when to join the next season (day 1 opens 7 days ahead, locks 23:55 UTC the night before)", () => {
  const { joinWindow } = page;
  const w = joinWindow(2);
  assert.equal(new Date(w.day1).toISOString(), "2026-12-14T00:00:00.000Z", "Season 2 day 1 is Mon 14 Dec (UTC)");
  assert.equal(new Date(w.opens).toISOString(), "2026-12-07T00:00:00.000Z", "picks open Sun 6 Dec 7 PM ET");
  assert.equal(new Date(w.locks).toISOString(), "2026-12-13T23:55:00.000Z", "and close Sun 13 Dec 6:55 PM ET");
  assert.equal(joinWindow(0), null);
  const html = fs.readFileSync(path.join(ROOT, "web/survivor.html"), "utf8"), js = fs.readFileSync(path.join(ROOT, "web/survivor.js"), "utf8");
  assert.ok(/id="join-card" hidden/.test(html) && /id="join-btn" hidden/.test(html) && /function renderJoin\(/.test(js));
  assert.ok(!/win|prize|paid/i.test(html.slice(html.indexOf('id="join-card"'), html.indexOf("</div>", html.indexOf('id="join-card"')))), "no prize promise in the join card");
});

test("RL6 #329: every time a player reads is in ET (no device-time helper left), one capital-S 'Season', and no 'Season is on' while picks aren't open", () => {
  const js = fs.readFileSync(path.join(ROOT, "web/survivor.js"), "utf8");
  assert.ok(!/localTime\(/.test(js), "no device-time helper");
  // A5 (one countdown): the "· in …" part now comes from lockLeft (KCountdown); the day and time stay in ET.
  assert.ok(/`locks \$\{etWhen\(S\.lockTime\(d\)\)\}\$\{lockLeft\(/.test(js) && /`locks \$\{etWhen\(t\)\}\$\{lockLeft\(t\)\}`/.test(js), "day rows and their ticking countdown in ET");
  assert.ok(!/Join season/.test(js), "Season with a capital S");
  assert.ok(js.includes(`is on\${!picksContract || gameChanged ? ", but picks aren't open yet" : ""}.`));
});

// IDEAS A1 part 2 (Thu 3 Dec): "Copy my run": one plain line to paste to a friend. No wallet address, no stakes, no
// gambling words; only once a day is decided and you're in the season.
test("Copy my run: the line, its hidden cases, and the button in the hero card", () => {
  const { runLine } = page;
  assert.equal(runLine(1, 3, { lives: 2, outN: null }), "Knode Games Survivor · Season 1, day 3: still in ♥♥ · knodegames.com/survivor.html");
  assert.equal(runLine(1, 4, { lives: 1, outN: null }), "Knode Games Survivor · Season 1, day 4: still in ♥♡ · knodegames.com/survivor.html");
  assert.equal(runLine(2, 6, { lives: 0, outN: 5 }), "Knode Games Survivor · Season 2, day 6: out on day 5 · knodegames.com/survivor.html");
  assert.equal(runLine(1, 3, null), null, "not in the season: no button");
  assert.equal(runLine(1, 0, { lives: 2, outN: null }), null, "no day decided yet: no button");
  assert.equal(runLine(undefined, 3, { lives: 2, outN: null }), null);
  assert.doesNotMatch(runLine(1, 3, { lives: 2, outN: null }, ), /\b1[1-9A-HJ-NP-Za-km-z]{25,}\b|VHP|stake|bet|wager|odds|gambl|jackpot/i);
  const html = fs.readFileSync(path.join(ROOT, "web/survivor.html"), "utf8"), js = fs.readFileSync(path.join(ROOT, "web/survivor.js"), "utf8");
  assert.match(html, /id="night-line"[^>]*><\/p>\s*<p class="sv-copy"><button class="btn btn-ghost" type="button" id="copy-run" hidden>Copy my run<\/button><\/p>/);
  assert.match(js, /navigator\.clipboard\.writeText\(run\)/);
  assert.match(js, /catch \{ \$\("copy-run-text"\)\.textContent = run;/, "no clipboard: the line is shown to copy by hand");
});

// IDEAS A5 / owner bot review bug 2 (Thu 3 Dec): Survivor's lock lines use the site's one countdown (countdown.js), the
// same wording and rounding as every other game, on this page's chain clock.
test("one countdown: Survivor's lock lines come from KCountdown.text, on the page's clock", () => {
  const html = fs.readFileSync(path.join(ROOT, "web/survivor.html"), "utf8"), js = fs.readFileSync(path.join(ROOT, "web/survivor.js"), "utf8");
  assert.match(html, /<script src="countdown\.js"><\/script>\s*<script type="module" src="survivor\.js"><\/script>/, "countdown.js loads before the page");
  assert.match(js, /locks \$\{etWhen\(S\.lockTime\(d\)\)\}\$\{lockLeft\(S\.lockTime\(d\)\)\}/);
  assert.match(js, /n\.textContent = `locks \$\{etWhen\(t\)\}\$\{lockLeft\(t\)\}`/);
  assert.match(js, /window\.KCountdown\.setChainOffset\(Date\.now\(\) \+ skew, Date\.now\(\)\)/);
  const src = js.match(/const lockLeft = \(lockMs\) => \{[\s\S]*?\n  \};/)![0];
  const K = new Function("module", "window", fs.readFileSync(path.join(ROOT, "web/countdown.js"), "utf8") + "; return module.exports;")({ exports: {} }, undefined);
  const T = Date.parse("2026-12-03T20:00:00Z");
  const make = (KC: any) => new Function("window", "now", "dur", `${src}; return lockLeft;`)({ KCountdown: KC }, () => T, (ms: number) => `${Math.ceil(ms / 60000)} min`);
  const ll = make(K);
  assert.equal(ll(T + 28 * 60000 + 30000), " · in 28 min");
  assert.equal(ll(T + (3 * 60 + 40) * 60000), " · in 3 h 40 min");
  assert.equal(ll(T + 3 * 86400000), "", "more than a day away: the ET day and time in the row are enough");
  assert.equal(ll(T - 1000), " · locked");
  assert.equal(make(undefined)(T + 28 * 60000), " · in 28 min", "no countdown.js: the page's own wording");
});
