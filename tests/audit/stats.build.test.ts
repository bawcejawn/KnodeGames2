// bot/stats.ts: the hourly public summary behind the live stats panel (owner, 5 Nov). Pure parts only: no chain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStats, checkStats, top3, questionPoints, blocksBy, poolFigures, countedFor, VAULT, type Inputs } from "../../bot/stats.ts";

const W = 7 * 86400000, START = 1793577600000;                          // Mon 2 Nov 2026 00:00 UTC
const A = "1Nti1ZmdisnJ8J9FJsmTSt1nMKPyzWZxdz", B = "1LRshrZHPmft4SuaniExEsyzFecCPctMBV", C = "1Fdg4H1bGyooDhUZgHNw8WUNxvyP1sGdvF";
const D = "1MVRxwjaDxjqtYEKsV2rsc69wo3YLYHceM", E = "14ZefZYvDHPXfALKoktwCkbdY8Ku1AiDxZ";
const UNIT = 100000000n;
const NOW = START + 3 * 86400000 + 5 * 3600000, FRESH = new Date(NOW - 40 * 60000).toISOString();
const board = (week: any[], last: any[], all: any[] = []) => ({ v: 1, updated: FRESH, week: { start: START, rows: week }, lastWeek: { start: START - W, rows: last }, allTime: { rows: all } });
function inputs(over: Partial<Inputs> = {}): Inputs {
  const now = NOW;
  return {
    now, week: { start: START, end: START + W, n: 6 },
    totalStake: 48250n * UNIT + 12345678n, seedVhp: 170000n * UNIT, rewardsSoFar: 1234n * UNIT + 56000000n,
    games: [{ id: 1, name: "Daily Questions", staked: true, stake: 40000n * UNIT, week: 6, weekStake: 39000n * UNIT, nextStake: 0n, nextWeek: 0, fromWeek: 0, lastWeekPlusOne: 0, rolled: 0n }, { id: 2, name: "Producer Race", staked: false, stake: 0n, week: 6, weekStake: 0n, nextStake: 0n, nextWeek: 0, fromWeek: 0, lastWeekPlusOne: 0, rolled: 0n }, { id: 3, name: "Block Golf", staked: true, stake: 8250n * UNIT, week: 6, weekStake: 8250n * UNIT, nextStake: 0n, nextWeek: 0, fromWeek: 0, lastWeekPlusOne: 0, rolled: 0n }],
    qWeek: [{ address: A, answers: [{ question_id: 40, option: 1 }, { question_id: 41, option: 0 }] }, { address: B, answers: [] }, { address: C, answers: [{ question_id: 41, option: 1 }] }],
    qLastWeek: [{ address: A, answers: [{ question_id: 30, option: 1 }, { question_id: 31, option: 0 }] }, { address: D, answers: [{ question_id: 30, option: 1 }, { question_id: 31, option: 2 }] }, { address: E, answers: [{ question_id: 32, option: 0 }] }],
    qAll: [A, B, C, D, E],
    outcomes: new Map([[30, 2], [31, 1], [32, 1000]]),
    open: [{ id: 41, lockTime: now + 3600000 }, { id: 42, lockTime: now + 7200000 }, { id: 40, lockTime: now - 1 }],
    raceBoard: board([{ a: A, pts: 3, picks: 4 }, { a: D, pts: 0, picks: 2 }], [{ a: C, pts: 4, picks: 8 }, { a: D, pts: 1, picks: 5 }], [{ a: C, pts: 9 }]),
    blockxBoard: board([{ a: E, pts: 0, picks: 3 }], []),
    recentBlocks: { v: 1, made: FRESH, signers: ["1UG4UUn7Da9JqE4PKbYUWgjbNwE5F9531", VAULT], sig: [1, 0, 0, 1, 0, 1], dts: [0, 3000, 3000, 3000, 3000, 3000] },
    ...over,
  };
}

test("players, plays, stake, today and last week's top 3 from the published sources and the vault", () => {
  const s = buildStats(inputs({ recentBlocks: null }));
  assert.equal(checkStats(s), null);
  assert.deepEqual(s.players, { week: 4, lastWeek: 4, allTime: 5, today: 2 }, "this week: A, C (answers; B has none), D (race), E (Block X)");
  assert.deepEqual(s.plays, { answers: 3, racePicks: 6, blockxPicks: 3, total: 12 });
  assert.equal(s.staked.total, 48250.12);
  assert.deepEqual(s.staked.games, [{ id: 1, name: "Daily Questions", vhp: 40000, counted: { week: 6, vhp: 39000 }, rolled: 0 }, { id: 3, name: "Block Golf", vhp: 8250, counted: { week: 6, vhp: 8250 }, rolled: 0 }], "free games are left out; #85: the stake counted this week beside the stake now");
  assert.deepEqual(s.today, { open: 2, closes: inputs().now + 3600000, answers: 2 }, "only questions still open count");
  assert.deepEqual(s.prizes.free, [2, 1]);
  assert.equal(s.blocks.vault24h, null, "no block snapshot: unknown, not zero");
  assert.deepEqual(s.top.questions, [{ a: A, pts: 2, place: 1 }, { a: D, pts: 1, place: 2 }], "a void question scores nobody; E has 0 points so isn't listed");
  assert.deepEqual(s.top.race, [{ a: C, pts: 4, place: 1 }, { a: D, pts: 1, place: 2 }]);
  assert.deepEqual(s.top.blockx, []);
});

test("players today: today's board rows and open-question answers, only for today's UTC date, no double counting", () => {
  const day = new Date(NOW).toISOString().slice(0, 10), old = new Date(NOW - 86400000).toISOString().slice(0, 10);
  const withToday = (b: any, d: string, rows: any[]) => ({ ...b, today: { day: d, rows } });
  const s = buildStats(inputs({
    raceBoard: withToday(board([], []), day, [{ a: D, picks: 2 }, { a: C, picks: 0 }, { a: "not-an-address", picks: 1 }]),
    blockxBoard: withToday(board([], []), day, [{ a: D, picks: 1 }, { a: E, picks: 3 }]),
  }));
  assert.equal(checkStats(s), null);
  assert.equal(s.players.today, 4, "D (race + Block X, once), E, and A + C who answered open question 41; C's 0-pick race row adds nothing new");
  const stale = buildStats(inputs({ raceBoard: withToday(board([], []), old, [{ a: D, picks: 2 }]), blockxBoard: null, qWeek: [] }));
  assert.equal(stale.players.today, 0, "a board whose day is not today's date counts nobody");
  assert.ok(checkStats({ ...s, players: { ...s.players, today: -1 } }));
  assert.ok(checkStats({ ...s, players: { ...s.players, today: "<img>" } }));
  assert.match(fs.readFileSync(".github/workflows/stats.yml", "utf8"), /\{"week", "lastWeek", "allTime", "today"\}/, "the publish job allows the new field");
});

test("a board that hasn't rolled over to this week isn't counted as this week", () => {
  const stale = { v: 1, updated: FRESH, week: { start: START - W, rows: [{ a: E, pts: 5, picks: 9 }] }, lastWeek: { start: START - 2 * W, rows: [] } };
  const s = buildStats(inputs({ raceBoard: stale, blockxBoard: null }));
  assert.equal(s.plays.racePicks, 0); assert.equal(s.players.week, 2);
  assert.equal(s.players.allTime, 5, "its players still count all-time");
});

test("top 3: ties share a place, never more than 5 rows, only players with points", () => {
  const rows = [C, A, B, D, E].map((a, i) => ({ a, pts: [5, 5, 4, 3, 3][i] }));
  assert.deepEqual(top3(rows).map((r) => r.place), [1, 1, 3]);
  assert.deepEqual(top3([{ a: A, pts: 2 }, { a: B, pts: 1 }, { a: C, pts: 1 }, { a: D, pts: 1 }, { a: E, pts: 1 }]).map((r) => r.place), [1, 2, 2, 2, 2]);
  assert.deepEqual(top3([{ a: A, pts: 0 }, { a: "not an address", pts: 9 }]), []);
});

test("question points: one per answer matching the outcome; open (0) and void (1000) score nothing", () => {
  const p = questionPoints([{ address: A, answers: [{ question_id: 1, option: 0 }, { question_id: 2, option: 3 }, { question_id: 3, option: 0 }, { question_id: 4, option: 0 }] }], new Map([[1, 1], [2, 4], [3, 0], [4, 1000]]));
  assert.deepEqual(p, [{ a: A, pts: 2 }]);
});

test("vault blocks in the last 24 hours, counted back from the newest block; null if the snapshot is shorter", () => {
  const n = 30000, sig = Array.from({ length: n }, (_, i) => (i % 600 === 0 ? 1 : 0)), dts = Array(n).fill(3000);
  const rb = { v: 1, signers: ["1UG4UUn7Da9JqE4PKbYUWgjbNwE5F9531", VAULT], sig, dts };
  assert.equal(blocksBy(rb, VAULT, 24), 48, "28,800 blocks of 3 s = 24 h; one in 600 is the vault's");
  assert.equal(blocksBy({ ...rb, sig: sig.slice(0, 100), dts: dts.slice(0, 100) }, VAULT, 24), null);
  assert.equal(blocksBy({ v: 2 }, VAULT, 24), null);
});

test("checkStats refuses a bad file: text where a number belongs, a non-address, an oversized list", () => {
  const good = buildStats(inputs());
  assert.equal(checkStats(good), null);
  const bad = (f: (s: any) => void) => { const s = JSON.parse(JSON.stringify(good)); f(s); return checkStats(s); };
  assert.ok(bad((s) => { s.players.week = "<img src=x>"; }));
  assert.ok(bad((s) => { s.top.race = [{ a: "<b>evil</b>", pts: 1, place: 1 }]; }));
  assert.ok(bad((s) => { s.staked.games = Array(21).fill(s.staked.games[0]); }));
  assert.ok(bad((s) => { s.staked.total = -1; }));
  assert.ok(bad((s) => { delete s.staked.games[0].counted; }), "#85: counted is required");
  assert.ok(bad((s) => { s.staked.games[0].counted = { vhp: 1, week: 6 }; }), "#85: counted keys in order");
  assert.ok(bad((s) => { s.staked.games[0].counted.week = 5; }), "#85: counted is always this vault week");
  assert.ok(bad((s) => { delete s.staked.week; }));
  assert.ok(bad((s) => { s.staked.games[0].counted.vhp = -1; }));
  assert.ok(bad((s) => { s.v = 2; }));
});

import fs from "node:fs";
test("stats.yml: every 2 hours, off until STATS_ENABLED, no secrets; the check is read-only; publish runs no repo code and pushes only stats-data", () => {
  const y = fs.readFileSync(".github/workflows/stats.yml", "utf8");
  assert.match(y, /cron:\s*"17 \*\/2 \* \* \*"/); assert.match(y, /workflow_dispatch/); assert.doesNotMatch(y, /pull_request/); assert.doesNotMatch(y, /\$\{\{\s*secrets\./);
  assert.match(y, /vars\.STATS_ENABLED == 'true' && github\.ref == 'refs\/heads\/main'/);
  const check = y.slice(y.indexOf("  check:"), y.indexOf("  publish:")), publish = y.slice(y.indexOf("  publish:"));
  assert.match(check, /permissions:\s*\n\s*contents: read/); assert.doesNotMatch(check, /contents:\s*write/);
  assert.match(check, /persist-credentials: false/); assert.match(check, /npm run stats -- run/);
  assert.match(publish, /contents: write/);
  for (const bad of [/actions\/checkout/, /npm /, /npx /, /node /, /tsx/]) assert.doesNotMatch(publish, bad, `publish must not run repo code (${bad})`);
  assert.match(publish, /refs\/heads\/stats-data/); assert.doesNotMatch(publish, /refs\/heads\/(main|names-data|race-data|games-data|blocks-data)/);
  assert.match(publish, /force-with-lease="refs\/heads\/stats-data:\$\{BASE\}"/, "replaces the branch only if it is still what the check saw");
  assert.match(publish, /-gt 65536/); assert.match(publish, /addr\.fullmatch\(r\["a"\]\)/);
});

import { gather, pagePlayers } from "../../bot/stats.ts";
test("gather: the week from genesis_time and week_length at chain time, every player page, last week's outcomes", async () => {
  const G = 1792368000000, WL = 7 * 86400000, T = G + 2 * WL + 3 * 86400000;     // week 2, Thursday
  const addrs = Array.from({ length: 120 }, (_, i) => "1" + "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMN".slice(0, 26) + String(100000 + i).replace(/0/g, "z"));
  const seen: any[] = [];
  const list = async (args: any) => {
    seen.push(args);
    const from = args.start ? addrs.indexOf(args.start) + 1 : 0;
    return { rows: addrs.slice(from, from + 50).map((a, i) => ({ address: a, entry: from + i < 3 ? { answers: [{ question_id: args.week === "1" ? 30 + from + i : 50, option: 0 }] } : undefined })) };
  };
  const reader = {
    state: async () => ({ time: String(T), config: { genesis_time: String(G), week_length: String(WL) }, totals: { total_stake: "4825012345678" } }),
    games: async () => ({ games: [{ id: 1, name: "Daily Questions", staked: true, stake: "4000000000000", week: "1", week_stake: "3900000000000", next_stake: "100000000000", next_week: "2", from_week: "0", last_week_plus_one: "0", rolled: "4120000000" }] }),
    question: async (id: number) => ({ question: { outcome: id === 30 ? 1 : 0 } }),
    players: (week: string) => pagePlayers(list, week),
  };
  const x = await gather(T, reader, "/nonexistent", []);
  assert.deepEqual(x.week, { start: G + 2 * WL, end: G + 3 * WL, n: 2 });
  assert.equal(x.qAll.length, 120, "every page read");
  assert.deepEqual([...new Set(seen.map((a) => a.week))], ["2", "1"], "this week and last week only");
  assert.equal(x.qWeek.filter((r) => r.answers.length).length, 3);
  assert.deepEqual([...x.outcomes], [[30, 1], [31, 0], [32, 0]]);
  assert.equal(x.totalStake, 4825012345678n);
  const s = buildStats(x);
  assert.equal(checkStats(s), null); assert.equal(s.staked.total, 48250.12); assert.equal(s.top.questions.length, 1);
  assert.deepEqual(s.staked.games[0].counted, { week: 2, vhp: 40000 }, "#85: a game last touched in week 1 rolls its waiting stake into week 2");
  assert.equal(s.staked.week, 2);
  assert.equal(s.staked.games[0].rolled, 41.2, "#85: rolled from list_games, for \"carried from earlier weeks\"");
});

// ── Repo Lens #C-9 ──
import { fresh, boardWeeks, BAD_NAME, MAX_PAGES } from "../../bot/stats.ts";
import { spawnSync } from "node:child_process";
test("C9-1: the job exits once stats.json is written, and the reader stops asking a node that failed", () => {
  const src = fs.readFileSync("bot/stats.ts", "utf8");
  assert.match(src, /main\(process\.argv\.slice\(2\)\)\.then\(\(\) => process\.exit\(0\), \(e\) => \{[^}]*process\.exit\(1\); \}\)/);
  assert.match(src, /const slow = fns\.map\(\(\) => false\);[\s\S]*if \(TIMED_OUT\.test\(.*\)\) \{ slow\[i\] = true; break; \}/);
  // The real reader against a node that never answers and one that refuses: every call after the first skips the silent one.
  const probe = `
    import http from "node:http";
    import { vaultReader } from "${process.cwd()}/bot/stats.ts";
    const silent = http.createServer(() => {}).listen(0);
    const ok = http.createServer((q, r) => { let b = ""; q.on("data", (c) => b += c); q.on("end", () => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(b).id, result: { result: "" } })); }); }).listen(0);
    const v = vaultReader(["http://127.0.0.1:" + silent.address().port, "http://127.0.0.1:" + ok.address().port]);
    const t0 = Date.now(); for (let i = 0; i < 4; i++) await v.games();
    console.log("ELAPSED", Date.now() - t0); process.exit(0);`;
  const r = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", probe], { encoding: "utf8", timeout: 40000 });
  const ms = Number((r.stdout.match(/ELAPSED (\d+)/) || [])[1]);
  assert.ok(ms >= 7000 && ms < 14000, `4 reads took ${ms} ms (one 8 s wait, then the working node): ${r.stderr.slice(0, 300)}`);
});
test("C9-2: just after Monday 00:00 a board that hasn't rolled over still gives last week; stale sources aren't used", () => {
  const b = { v: 1, updated: FRESH, week: { start: START - W, rows: [{ a: C, pts: 4, picks: 8 }] }, lastWeek: { start: START - 2 * W, rows: [{ a: D, pts: 9, picks: 1 }] } };
  assert.deepEqual(boardWeeks(b, START), { week: [], last: [{ a: C, pts: 4, picks: 8 }] });
  const s = buildStats(inputs({ raceBoard: b, blockxBoard: null }));
  assert.deepEqual(s.top.race, [{ a: C, pts: 4, place: 1 }]);
  const old = new Date(NOW - 4 * 3600000).toISOString();
  assert.equal(fresh({ updated: old }, NOW), null); assert.equal(fresh({ made: old }, NOW), null); assert.equal(fresh({}, NOW), null);
  assert.ok(fresh({ updated: FRESH }, NOW));
  const st = buildStats(inputs({ raceBoard: { ...board([{ a: D, pts: 1, picks: 7 }], [{ a: C, pts: 4 }]), updated: old }, recentBlocks: { ...inputs().recentBlocks, made: old } }));
  assert.equal(st.plays.racePicks, 0); assert.deepEqual(st.top.race, []); assert.equal(st.blocks.vault24h, null);
  assert.equal(st.players.allTime, 5, "a stale board's players still count all time");
});
test("C9-4: past the page cap the count is flagged as a lower bound", async () => {
  const warns: string[] = [];
  const list = async (args: any) => ({ rows: Array.from({ length: 50 }, (_, i) => ({ address: (args.start || "1A") + "x" + i })) });
  const rows = await pagePlayers(list, "2", (m) => warns.push(m));
  assert.equal(rows.length, MAX_PAGES * 50); assert.ok(MAX_PAGES >= 200);
  assert.match(warns.join(" "), /lower bound/);
});
test("C9-5 / C9-7: one name rule everywhere; a malformed board row is dropped, not the whole file", () => {
  for (const ch of ["<", ">", "\u0000", "؜", "​", "‮", " ", " ", "⁠", "⁤", "⁦", "﻿", "ㅤ"]) assert.ok(BAD_NAME.test("Game" + ch), JSON.stringify(ch));
  assert.ok(!BAD_NAME.test("Daily Questions"));
  const s = buildStats(inputs({ games: [{ id: 4, name: "Golf⁠", staked: true, stake: 5n * UNIT, week: 6, weekStake: 5n * UNIT, nextStake: 0n, nextWeek: 0, fromWeek: 0, lastWeekPlusOne: 0, rolled: 0n }] }));
  assert.deepEqual(s.staked.games, [{ id: 4, name: "Game 4", vhp: 5, counted: { week: 6, vhp: 5 }, rolled: 0 }]); assert.equal(checkStats(s), null);
  const bad = buildStats(inputs({ raceBoard: board([{ a: A, pts: 3.5, picks: 2 }, { a: D, pts: 1, picks: 1e9 }, { a: B, pts: 2, picks: 3 }], []) }));
  assert.equal(checkStats(bad), null); assert.equal(bad.plays.racePicks, 3);
  const pub = fs.readFileSync(".github/workflows/stats.yml", "utf8"), page = fs.readFileSync("web/stats.js", "utf8");
  for (const cls of ["\\u061c", "\\u2028-\\u202e", "\\u2060-\\u2069", "\\ufeff", "\\u3164"]) { assert.ok(pub.includes(cls), "publish job: " + cls); assert.ok(page.includes(cls), "stats.js: " + cls); }
});
test("C9-3 / C9-8: the publish job refuses a stale or future file and a non-integer version", () => {
  const pub = fs.readFileSync(".github/workflows/stats.yml", "utf8");
  assert.match(pub, /type\(s\["v"\]\) is int and s\["v"\] == 1/);
  assert.match(pub, /abs\(time\.time\(\) - age\) <= 2 \* 3600/);
});

test("C9-1 fix-check: one error from the working node is retried on that node, never sent back to a silent one", () => {
  const probe = `
    import http from "node:http";
    import { vaultReader } from "${process.cwd()}/bot/stats.ts";
    let silentHits = 0, okCalls = 0;
    const silent = http.createServer(() => { silentHits++; }).listen(0);
    const ok = http.createServer((q, r) => { let b = ""; q.on("data", (c) => b += c); q.on("end", () => {
      okCalls++;
      if (okCalls === 3) { r.statusCode = 500; r.end("busy"); return; }
      r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(b).id, result: { result: "" } })); }); }).listen(0);
    const v = vaultReader(["http://127.0.0.1:" + silent.address().port, "http://127.0.0.1:" + ok.address().port]);
    const t0 = Date.now(); const done = [];
    for (let i = 0; i < 6; i++) { await v.games(); done.push(Date.now() - t0); }
    console.log("RESULT", JSON.stringify({ silentHits, done })); process.exit(0);`;
  const r = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", probe], { encoding: "utf8", timeout: 40000 });
  const m = r.stdout.match(/RESULT (.*)/);
  assert.ok(m, r.stderr.slice(0, 300));
  const { silentHits, done } = JSON.parse(m[1]);
  assert.equal(silentHits, 1, "the silent node is asked once in the whole run");
  assert.ok(done[5] - done[0] < 3000, `after the first 8 s wait, the rest (including the 500) take no more waits: ${done}`);
});

test("fix-check finding 2: BAD_NAME also refuses the soft hyphen, combining and filler marks, look-alike spaces and FFF9-FFFB", () => {
  for (const code of [0x00a0, 0x00ad, 0x034f, 0x115f, 0x1160, 0x180e, 0x3000, 0xfff9, 0xfffa, 0xfffb]) assert.ok(BAD_NAME.test("Golf" + String.fromCharCode(code)), code.toString(16));
  assert.ok(!BAD_NAME.test("Daily Questions"), "an ordinary space is fine");
  const pub = fs.readFileSync(".github/workflows/stats.yml", "utf8");
  const BS = String.fromCharCode(92);
  for (const c of ["00a0", "00ad", "034f", "115f", "1160", "180e", "3000", "fff9"]) {
    assert.ok(pub.includes(BS + "u" + c), "publish job " + c);
    assert.ok(fs.readFileSync("web/stats.js", "utf8").includes(BS + "u" + c), "stats.js " + c);
  }
});

// Pool card (Hub, 12 Nov): the seed VHP and this week's block rewards so far, after the 5% fee. null means unknown, never 0.
test("seed and rewards: published as numbers, null when unknown, and checked", () => {
  const s = buildStats(inputs());
  assert.deepEqual(s.seed, { vhp: 170000 }); assert.deepEqual(s.rewards, { soFar: 1234.56 });
  assert.equal(checkStats(s), null);
  const u = buildStats(inputs({ seedVhp: null, rewardsSoFar: null }));
  assert.deepEqual(u.seed, { vhp: null }); assert.deepEqual(u.rewards, { soFar: null }); assert.equal(checkStats(u), null);
  for (const bad of [{ seed: { vhp: "9" } }, { seed: { vhp: -1 } }, { seed: { vhp: 1, x: 2 } }, { rewards: { soFar: 1e13 } }, { rewards: { soFar: "1" } }, { rewards: { soFar: 1, y: 1 } }, { seed: undefined }, { rewards: undefined }])
    assert.notEqual(checkStats({ ...s, ...bad }), null, JSON.stringify(bad));
});
test("poolFigures: the same sums as `bot status`; the 5% fee comes off; carried weeks and a short balance never go negative", () => {
  const V = 100000000n, t = (o: any = {}) => ({ total_stake: String(39n * V), seed_vhp: String(170000n * V), seed_koin: "0", owner_share: "0", creator_fee: "0", pots_outstanding: "0", fee_vhp: "0", games_rolled: "0", rolled_over: "0", ...o });
  const owed = 39n * V + 170000n * V;
  assert.deepEqual(poolFigures({ totals: t(), vhp_balance: String(owed + 100n * V), koin_balance: "0" }), { seedVhp: 170000n * V, rewardsSoFar: 95n * V }, "100 earned, 5% fee off");
  assert.equal(poolFigures({ totals: t({ rolled_over: String(40n * V) }), vhp_balance: String(owed + 100n * V), koin_balance: "0" }).rewardsSoFar, 57n * V, "40 carried over aren't this week's: 60 less 5%");
  assert.equal(poolFigures({ totals: t({ fee_vhp: String(10n * V) }), vhp_balance: String(owed + 100n * V), koin_balance: "0" }).rewardsSoFar, 855n * V / 10n, "the fee already owed is not earnings");
  assert.equal(poolFigures({ totals: t(), vhp_balance: String(owed - 5n * V), koin_balance: "0" }).rewardsSoFar, 0n, "holdings below what is owed: 0, not negative");
  assert.deepEqual(poolFigures({ totals: t() }), { seedVhp: 170000n * V, rewardsSoFar: null }, "balances unreadable: unknown");
  assert.deepEqual(poolFigures({}), { seedVhp: null, rewardsSoFar: null });
});
test("stats.yml: the publish check knows seed and rewards", () => {
  const y = fs.readFileSync(".github/workflows/stats.yml", "utf8");
  assert.match(y, /"staked", "seed", "rewards", "prizes"/);
  assert.match(y, /set\(s\["seed"\]\) == \{"vhp"\}/); assert.match(y, /set\(s\["rewards"\]\) == \{"soFar"\}/);
});

test("M-894: players per game (byGame) from each game's own board; a stale week or a missing board is 0; the check pins its shape", () => {
  const stale = { v: 1, updated: FRESH, week: { start: START - 2 * W, rows: [{ a: A }] }, lastWeek: { start: START - 3 * W, rows: [{ a: B }] } };
  const s = buildStats(inputs({ boards: { bracket: board([{ a: A }, { a: B }, { a: B }], [{ a: C }]), fantasy: { v: 1, updated: FRESH, lastWeek: { start: START - W, rows: [{ a: D }, { a: "not an address" }] } }, golf: stale } }));
  assert.equal(checkStats(s), null);
  assert.deepEqual(Object.keys(s.byGame), ["questions", "race", "blockx", "bracket", "combo", "fantasy", "golf", "lastnode", "overunder", "survivor", "vs"]);
  assert.deepEqual(s.byGame.questions, { week: 2, lastWeek: 3 }, "answers only: A and C this week (B has none); A, D and E last week");
  assert.deepEqual(s.byGame.race, { week: 2, lastWeek: 2 });
  assert.deepEqual(s.byGame.blockx, { week: 1, lastWeek: 0 });
  assert.deepEqual(s.byGame.bracket, { week: 2, lastWeek: 1 }, "a wallet counts once");
  assert.deepEqual(s.byGame.fantasy, { week: 0, lastWeek: 1 }, "no week section yet; a bad address isn't counted");
  assert.deepEqual(s.byGame.golf, { week: 0, lastWeek: 0 }, "a board for older weeks counts nothing");
  assert.deepEqual(s.byGame.vs, { week: 0, lastWeek: 0 }, "no board: 0");
  assert.equal(checkStats({ ...s, byGame: { ...s.byGame, extra: { week: 1, lastWeek: 1 } } }), "byGame");
  assert.equal(checkStats({ ...s, byGame: { ...s.byGame, vs: { week: -1, lastWeek: 0 } } }), "byGame vs");
});

test("#85 R-391-1: the stake counted this week follows the vault's lazy roll (Kpred.ts gameRoll)", () => {
  const U = 100000000n;
  // (a) quiet game: last touched in week 5 with 100 counted and 20 waiting from week 6; now week 6 → 120
  assert.equal(countedFor({ week: 5, weekStake: 100n * U, nextStake: 20n * U, nextWeek: 6, fromWeek: 0, lastWeekPlusOne: 0, rolled: 0n }, 6), 120n * U);
  // (b) the same, but the 20 waits for week 7 → still 100 in week 6
  assert.equal(countedFor({ week: 5, weekStake: 100n * U, nextStake: 20n * U, nextWeek: 7, fromWeek: 0, lastWeekPlusOne: 0 }, 6), 100n * U);
  // (c) touched this week: week_stake as is (anything waiting is for a later week)
  assert.equal(countedFor({ week: 6, weekStake: 100n * U, nextStake: 20n * U, nextWeek: 7, fromWeek: 0, lastWeekPlusOne: 0 }, 6), 100n * U);
  // end to end: the published row uses this week's number for a quiet game
  const s = buildStats(inputs({ games: [{ id: 7, name: "Producer Race", staked: true, stake: 120n * U, week: 5, weekStake: 100n * U, nextStake: 20n * U, nextWeek: 6, fromWeek: 0, lastWeekPlusOne: 0, rolled: 0n }] }));
  assert.deepEqual(s.staked.games[0].counted, { week: 6, vhp: 120 });
  assert.equal(checkStats(s), null);
});

test("#85 Vault R-391-V1: a game that doesn't earn this week counts 0; the others' shares sum to 100%", () => {
  const U = 100000000n, base = { staked: true, week: 6, nextStake: 0n, nextWeek: 0, rolled: 0n };
  const games = [
    { ...base, id: 2, name: "Block X", stake: 60n * U, weekStake: 60n * U, fromWeek: 0, lastWeekPlusOne: 0 },
    { ...base, id: 7, name: "Producer Race", stake: 40n * U, weekStake: 40n * U, fromWeek: 0, lastWeekPlusOne: 0 },
    { ...base, id: 6, name: "Block Golf", stake: 30n * U, weekStake: 30n * U, fromWeek: 0, lastWeekPlusOne: 6 },   // stopped: last week was 5
    { ...base, id: 3, name: "Survivor", stake: 10n * U, weekStake: 10n * U, fromWeek: 8, lastWeekPlusOne: 0 },      // starts in week 8
  ];
  const s = buildStats(inputs({ games }));
  const c = Object.fromEntries(s.staked.games.map((g: any) => [g.id, g.counted.vhp]));
  assert.deepEqual(c, { 2: 60, 7: 40, 6: 0, 3: 0 });
  const sum = s.staked.games.reduce((a: number, g: any) => a + g.counted.vhp, 0);
  assert.equal(s.staked.games.reduce((a: number, g: any) => a + (sum ? g.counted.vhp / sum : 0), 0), 1);
  assert.equal(countedFor({ week: 6, weekStake: 5n, nextStake: 0n, nextWeek: 0, fromWeek: 0, lastWeekPlusOne: 7 }, 6), 5n, "last week 6 still earns in week 6");
  assert.equal(checkStats(s), null);
});
