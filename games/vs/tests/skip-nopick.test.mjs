// D-1122 / D-1125: in Knode Games VS, skipping a matchup is "no pick" (no point, no loss), never a call for Knode Games.
// New rosters are version 2 (two bits a matchup); a week whose roster is version 1 keeps scoring exactly as before.
import test from "node:test";
import assert from "node:assert/strict";
import * as V from "../math.js";

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const A = (i) => "1" + B58[Math.floor(i / 58)] + B58[i % 58] + "x".repeat(27);
const POOL = "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr";
const DAY = Date.UTC(2026, 11, 14);
const mk = (n, v) => V.makeRoster({ week: 8, day: DAY, pool: POOL, producers: Array.from({ length: n }, (_, i) => A(i)), madeAt: DAY - 3 * V.DAY, ...(v ? { v } : {}) });
const R2 = mk(4), R1 = mk(4, 1);
// row 0 beats the node, row 1 loses to it, row 2 ties, row 3 has no measure
const res = { node: 50, rows: { [R2.rows[0]]: 60, [R2.rows[1]]: 40, [R2.rows[2]]: 50, [R2.rows[3]]: null } };

test("new rosters are version 2; version 1 still reads (week 7 and earlier are never re-read a second way)", () => {
  assert.equal(R2.v, 2);
  assert.ok(V.checkRoster(R2).ok);
  assert.ok(V.checkRoster(R1).ok);
  assert.equal(V.checkRoster({ ...R2, v: 3 }).ok, false);
});

test("v2 pick: two bits a matchup (01 producer, 10 node, 00 no pick); round-trips at 32 rows", () => {
  const r = mk(32);
  const calls = new Map([[r.rows[0], "producer"], [r.rows[5], "node"], [r.rows[31], "node"]]);
  const n = V.encodeCalls(r, calls);
  assert.equal(n, 1n | (2n << 10n) | (2n << 62n));
  assert.deepEqual([...V.decodeCalls(r, n)].sort(), [...calls].sort());
  assert.equal(V.decodeCalls(r, 0n).size, 0, "0 = no picks at all");
  assert.equal(V.decodeCalls(r, V.nodeBeatsAllOf(r)).size, 32);
  assert.ok([...V.decodeCalls(r, V.nodeBeatsAllOf(r)).values()].every((c) => c === "node"));
});

test("v2: an invalid number scores nothing (11 in a row, a bit beyond the roster, not a number)", () => {
  assert.equal(V.decodeCalls(R2, 3n), null);
  assert.equal(V.decodeCalls(R2, 1n << 8n), null);
  assert.equal(V.decodeCalls(R2, "abc"), null);
  assert.equal(V.scorePick(R2, 3n, res), 0);
  assert.throws(() => V.encodeCalls(R2, new Map([[A(40), "node"]])));
  assert.throws(() => V.encodeCalls(R2, new Map([[R2.rows[0], "skip"]])));
});

test("D-1122: a skipped matchup is no point and no loss; it is NOT a call for Knode Games", () => {
  const onlyRow0 = V.encodeCalls(R2, new Map([[R2.rows[0], "producer"]]));
  assert.equal(V.scorePick(R2, onlyRow0, res), 1, "row 0 right; row 1 (node won) skipped: no point for the node");
  assert.equal(V.scorePick(R2, 0n, res), 0, "no picks at all = 0, never Knode Games' calls");
  const both = V.encodeCalls(R2, new Map([[R2.rows[0], "producer"], [R2.rows[1], "node"]]));
  assert.equal(V.scorePick(R2, both, res), 2);
  const wrong = V.encodeCalls(R2, new Map([[R2.rows[0], "node"], [R2.rows[2], "producer"], [R2.rows[3], "node"]]));
  assert.equal(V.scorePick(R2, wrong, res), 0, "a wrong call, a tie and a no-measure matchup all score nothing, never below 0");
  assert.deepEqual(V.baselines(R2, res), { nodeBeatsAll: 1, producersBeatNode: 1 });
});

test("v1 weeks score exactly as before: an unticked matchup is the node's call", () => {
  const tick0 = V.encodePick(R1, [R1.rows[0]]);
  assert.equal(V.scorePick(R1, tick0, res), 2, "row 0 ticked and right, row 1 unticked and the node won");
  assert.equal(V.scorePick(R1, V.KNODE_VS_ALL, res), 1);
  assert.equal(V.encodeCalls(R1, new Map([[R1.rows[0], "producer"]])), tick0, "encodeCalls on a v1 roster = the old number");
  assert.equal(V.decodeCalls(R1, tick0).get(R1.rows[1]), "node");
  assert.throws(() => V.encodePick(R2, []), /version-1/);
});

test("v2 allows up to 32 matchups; 33 is a loud stop, nothing is cut (v1 keeps 64)", () => {
  assert.equal(mk(32).rows.length, 32);
  assert.throws(() => mk(33), /limit is 32/);
  assert.equal(mk(64, 1).rows.length, 64);
  assert.equal(V.checkRoster({ ...mk(32), rows: Array.from({ length: 33 }, (_, i) => A(i)) }).ok, false);
});

test("the Knode Games career record still counts every matchup, picks or no picks", () => {
  const t = V.addDay(V.emptyTables(), R2, res);
  assert.deepEqual(t.alltime, { w: 1, l: 1, t: 1 }, "row 0 a loss, row 1 a win, row 2 a tie, row 3 no measure");
});

test("D-1126: the page says Skip changes on Mon 14 Dec until week 8 starts, and hides it if week 8's roster is still v1", async () => {
  const fs = await import("node:fs");
  const js = fs.readFileSync(new URL("../../../web/vs.js", import.meta.url), "utf8");
  assert.match(js, /"From Mon 14 Dec, Skip means no pick: no point, no loss\."/);
  assert.match(js, /const SKIP_FROM = Date\.UTC\(2026, 11, 14\);/);
  assert.match(js, /if \(d >= SKIP_FROM && r\.v === 1\) return null;/);
  assert.equal(Date.UTC(2026, 11, 14), Date.UTC(2026, 11, 14) - (Date.UTC(2026, 11, 14) % V.DAY), "a whole UTC day");
  assert.equal(new Date(Date.UTC(2026, 11, 14)).getUTCDay(), 1, "a Monday (week 8 starts)");
});

test("Review checklist 2: on a v1 roster the new scorePick equals main 0f24eb19's rule for 2,000 numbers (incl. invalid ones)", () => {
  const r = mk(17, 1);   // week 7's list has 17 producers
  const old = (number) => {                          // main 0f24eb19's scorePick, verbatim logic
    const ticked = V.decodePick(r, number); if (ticked === null) return 0;
    let pts = 0; for (const m of V.matchups(r, rr)) { if (m.who === "tie" || m.who === "skip") continue; if ((m.who === "producer") === ticked.has(m.addr)) pts++; }
    return pts;
  };
  const rr = { node: 50, rows: Object.fromEntries(r.rows.map((a, i) => [a, i % 5 === 4 ? null : 40 + ((i * 7) % 21)])) };
  let s = 12345n;
  for (let k = 0; k < 2000; k++) {
    s = (s * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n);
    const n = k % 10 === 0 ? s : s >> 47n;            // mostly in range (17 bits), sometimes far out of range
    assert.equal(V.scorePick(r, n, rr), old(n), `number ${n}`);
  }
});
