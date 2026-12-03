// KPicked (D-742): window.KPicked.state(gameId). Rules: claude/hub/PICK-STATUS-RULES.md v3. Read only; a guest, a game
// without a row or a failed read gives null, never a guessed "open".
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const SRC = fs.readFileSync(`${process.env.APP || "."}/web/pick-status.js`, "utf8");
const ME = "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr";
const T = (s) => Date.parse(s);

function load({ wallet = { address: ME, kind: "kondor" }, picks = () => ({ result: {} }), race = () => ({ result: {} }), files = {}, picksFails = false, height = "61000" } = {}) {
  const calls = [];
  const win = { location: { href: "https://knodegames.com/games.html" }, KWallet: wallet, URL, console };
  win.fetch = async (u) => {
    const s = String(u), k = Object.keys(files).find((f) => s.endsWith(f));
    if (s.endsWith("picks-data/deployment.json") || s.endsWith("race-data/deployment.json")) return { ok: true, json: async () => ({ contract: ME }) };
    if (s.endsWith(".koilib.json")) return { ok: true, json: async () => ({}) };
    return k ? { ok: true, json: async () => files[k] } : { ok: false, status: 404, json: async () => null };
  };
  win.koilib = {
    Provider: class { async getHeadInfo() { return { head_topology: { height } }; } },
    Contract: class { constructor({ abi }) { this.abi = abi; this.functions = { get_pick: async (a) => { calls.push(a); if (picksFails) throw new Error("rpc"); return "race" in a ? race(a) : picks(a); } }; } },
  };
  vm.createContext(win); vm.runInContext(SRC, win);
  return { K: win.KPicked, calls, win };
}

test("clock rules: the soonest round that has not locked", () => {
  const { K } = load();
  const P = K._plan;
  // VS: a call a UTC day, locks 5 min before the day.
  assert.equal(P.vs(T("2026-12-03T23:54:00Z")).reads[0].round, Math.floor(T("2026-12-04T00:00:00Z") / 86400000));
  assert.equal(P.vs(T("2026-12-03T23:56:00Z")).reads[0].round, Math.floor(T("2026-12-05T00:00:00Z") / 86400000));
  assert.equal(P.vs(T("2026-12-03T23:54:00Z")).next, T("2026-12-03T23:55:00Z"));
  // Race: the next 6-hour race to start.
  assert.equal(P.race(T("2026-12-03T05:59:00Z")).reads[0].round, T("2026-12-03T06:00:00Z") / 21600000);
  assert.equal(P.race(T("2026-12-03T06:00:00Z")).reads[0].round, T("2026-12-03T12:00:00Z") / 21600000);
  // Last Node: lock 13:50 UTC; closed 13:50 to 13:55; the round is its day's 13:55 event.
  const ln = P.lastnode(T("2026-12-03T13:49:00Z"));
  assert.equal(ln.reads[0].round, Math.floor((T("2026-12-03T13:55:00Z") - 50100000) / 86400000));
  assert.equal(ln.next, T("2026-12-03T13:50:00Z"));
  const closed = P.lastnode(T("2026-12-03T13:52:00Z"));
  assert.equal(closed.closed, true); assert.equal(closed.nextOpen, T("2026-12-03T13:55:00Z"));
  const after = P.lastnode(T("2026-12-03T13:56:00Z"));
  assert.equal(after.reads[0].round, ln.reads[0].round + 1);
  // Bracket (week 0 starts Mon 19 Oct): picks open Sun 02:00 UTC, lock Mon 23:55 UTC.
  const lockW5 = T("2026-11-23T23:55:00Z");   // week 5 starts Mon 23 Nov
  const base = Math.floor((T("2026-10-19T00:00:00Z") + 86400000) / 604800000);
  assert.equal(P.bracket(lockW5 - 60000).reads[0].round, base + 5);
  const gap = P.bracket(lockW5 + 60000);   // Tue 24 Nov: next week's picks open Sun 29 Nov 02:00 UTC
  assert.equal(gap.closed, true); assert.equal(gap.nextOpen, T("2026-11-29T02:00:00Z"));
  assert.equal(P.bracket(T("2026-11-29T02:00:00Z")).reads[0].round, base + 6);
  // Combo: three slots in today's UTC day; flips at 00:00 UTC.
  const c = P.combo(T("2026-12-03T10:00:00Z"));
  assert.deepEqual([...c.reads.map((r) => r.round)], [0, 1, 2].map((k) => Math.floor(T("2026-12-03T00:00:00Z") / 86400000) * 3 + k));
  assert.equal(c.any, true); assert.equal(c.next, T("2026-12-04T00:00:00Z"));
});

test("decide: open, done (with nextOpen), closed, and combo's any-of-three", () => {
  const { K } = load();
  assert.deepEqual(JSON.parse(JSON.stringify(K._decide({ reads: [{}], next: 5 }, [false]))), { state: "open" });
  assert.deepEqual(JSON.parse(JSON.stringify(K._decide({ reads: [{}], next: 5 }, [true]))), { state: "done", nextOpen: 5 });
  assert.deepEqual(JSON.parse(JSON.stringify(K._decide({ reads: [{}, {}, {}], any: true, next: 9 }, [false, false, true]))), { state: "done", nextOpen: 9 });
  assert.deepEqual(JSON.parse(JSON.stringify(K._decide({ closed: true, nextOpen: 7 }, []))), { state: "closed", nextOpen: 7 });
});

test("state(): guest and no wallet get nothing; a game without a row gets nothing; nothing is sent", async () => {
  for (const wallet of [{ address: null }, { address: ME, kind: "guest" }]) {
    const { K, calls } = load({ wallet });
    assert.equal(await K.state("vs"), null);
    assert.equal(calls.length, 0, "a guest triggers no read");
  }
  const { K } = load();
  for (const id of ["golf", "survivor", "fantasy", "questions", "nope", "__proto__"]) assert.equal(await K.state(id), null, id);
});

test("state(): a pick on chain is done, none is open, a failed read is null (never open)", async () => {
  let has = false;
  const { K } = load({ picks: () => ({ result: { pick: has ? { producers: [ME], number: "0", time: "1" } : null } }) });
  assert.deepEqual(JSON.parse(JSON.stringify(await K.state("vs"))), { state: "open" });
  const bad = load({ picksFails: true });
  assert.equal(await bad.K.state("vs"), null);
  has = true;
  const k2 = load({ picks: () => ({ result: { pick: { producers: [ME], number: "0", time: "1" } } }) }).K;
  const s = await k2.state("vs");
  assert.equal(s.state, "done"); assert.ok(Number.isFinite(s.nextOpen));
});

test("state(): one read per game per minute (cached), Race reads the Race contract", async () => {
  const { K, calls } = load({ race: () => ({ result: { pick: { horse: ME } } }) });
  const a = await K.state("race"), b = await K.state("race");
  assert.equal(a.state, "done"); assert.equal(b.state, "done");
  assert.equal(calls.length, 1, "second call came from the cache");
  assert.ok("race" in calls[0] && calls[0].player === ME);
});

test("state(): More or Fewer skips rounds without a schedule file; none at all is closed", async () => {
  const none = load();
  const c = await none.K.state("overunder");
  assert.equal(c.state, "closed"); assert.ok(Number.isFinite(c.nextOpen));
  assert.equal(none.calls.length, 0, "no round with a file: nothing to read");
  const now = Date.now(), first = Math.ceil((now + 300001) / 1800000) * 1800000;
  const id2 = none.K._ouId(first + 1800000);
  const some = load({ files: { [`schedule/${id2}.json`]: { v: 1 } } });
  const s = await some.K.state("overunder");
  assert.equal(s.state, "open");
  assert.equal(some.calls[0].game, 16);
  assert.equal(some.calls[0].round, String((first + 1800000) / 1800000), "the soonest round that has a file");
});

test("Block X: the soonest target not yet locked (Picks 12, target every 1,200 blocks, lock 100 blocks before)", async () => {
  const { K, calls } = load({ height: "61000" });
  // h = 61000: target 51 = 61200 (lock 61100, still ahead); target 50 = 60000 locked long ago.
  const p = K._plan.blockx(1000000, 61000);
  assert.deepEqual(JSON.parse(JSON.stringify(p.reads)), [{ c: "picks", game: 12, round: 51 }]);
  assert.equal(p.next, 1000000 + 100 * 3000, "done turns back to open when block 61100 passes (about 3 s a block)");
  // h = 61100 exactly: round 51 locks now (height < lock is the rule), so round 52 counts.
  assert.equal(K._plan.blockx(0, 61100).reads[0].round, 52);
  assert.equal(K._plan.blockx(0, 61099).reads[0].round, 51);
  const s = await K.state("blockx");
  assert.deepEqual(JSON.parse(JSON.stringify(s)), { state: "open" });
  assert.equal(calls[0].game, 12); assert.equal(calls[0].round, "51");
  const done = load({ height: "61000", picks: () => ({ result: { pick: { producers: [ME] } } }) });
  const d = await done.K.state("blockx");
  assert.equal(d.state, "done"); assert.ok(d.nextOpen > Date.now());
  const noHead = load({ height: "x" });
  assert.equal(await noHead.K.state("blockx"), null, "no readable head: no state, never a guess");
});
