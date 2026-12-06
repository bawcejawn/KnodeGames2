// #79 (D-1115): now.json for the live bars, built from the Ruler's public hour files only (bot/live-now.ts).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildNow, checkNow, HOURS } from "../../bot/live-now.ts";

const A = "1UG4UUn7Da9JqE4PKbYUWgjbNwE5F9531", B = "1MbsVfg8BBgcMPDQAKsrhkbnBPVq4GVEgg", C = "15NZhQX4xmQDd2GkpBUmA5r7S3fQZsJBXd";
const hour = (n: number, sig: number[], addrs = [A, B, C]) => ({ n, from: n * 1200, to: n * 1200 + 1199, addrs, sig: [...sig, ...new Array(1200 - sig.length).fill(0)] });
const prod = (asOfBlock: number) => ({ asOfBlock, producers: [{ a: A, share: "500000" }, { a: B, share: "300000" }, { a: C, share: "200000" }] });

test("counts each producer's blocks per hour, oldest hour first; shares come from producers.json", () => {
  const j = buildNow(prod(11 * 1200 - 1), [hour(10, [1, 1, 2]), hour(9, [2])], Date.UTC(2026, 11, 5, 16));
  assert.equal(checkNow(j), "");
  assert.deepEqual(j.hours.map((h) => h.n), [9, 10]);
  const by = Object.fromEntries(j.producers.map((p) => [p.a, p]));
  assert.deepEqual(by[B].blocks, [0, 2]); assert.deepEqual(by[C].blocks, [1, 1]); assert.deepEqual(by[A].blocks, [1199, 1197]);
  assert.equal(by[A].share, 500000);
  assert.equal(j.producers[0].a, A, "most blocks first");
});

test("keeps only the last 24 ended hours; never an hour past asOfBlock; a bad hour file is skipped", () => {
  const hs = Array.from({ length: 30 }, (_, k) => hour(100 + k, []));
  const j = buildNow(prod(125 * 1200 - 1), [...hs, { n: 7, from: 1, to: 2, addrs: [], sig: [] } as any], 0);
  assert.equal(j.hours.length, HOURS);
  assert.equal(j.hours.at(-1)!.n, 124, "hour 125+ hasn't ended at asOfBlock");
  assert.equal(j.hours[0].n, 101);
  assert.equal(checkNow(j), "");
});

test("a signer not in producers.json still counts, with share 0; bad signer indexes are ignored", () => {
  const D = "1JrsQXm8fkJ45tP64BHk6wgDJV46qkHH6E";
  const j = buildNow(prod(1199), [hour(0, [3, 3, 9], [A, B, C, D])], 0);
  const d = j.producers.find((p) => p.a === D)!;
  assert.deepEqual(d, { a: D, share: 0, blocks: [2] });
  assert.equal(j.producers.reduce((s, p) => s + p.blocks[0], 0), 1199, "index 9 has no address: not counted");
});

test("checkNow refuses wrong shapes", () => {
  const ok = buildNow(prod(2399), [hour(0, []), hour(1, [])], 0);
  const bad = (f: (j: any) => void) => { const j = JSON.parse(JSON.stringify(ok)); f(j); return checkNow(j); };
  assert.equal(checkNow(ok), "");
  assert.notEqual(bad((j) => { j.v = 2; }), "");
  assert.notEqual(bad((j) => { j.hours[1].n = 0; j.hours[1].from = 0; j.hours[1].to = 1199; }), "");
  assert.notEqual(bad((j) => { j.producers[0].blocks.pop(); }), "");
  assert.notEqual(bad((j) => { j.producers[0].share = 2e6; }), "");
  assert.notEqual(bad((j) => { j.producers[1].blocks[0] = 5; }), "", "an hour can't hold more than 1,200 blocks");
  assert.notEqual(bad((j) => { j.producers.push({ ...j.producers[0] }); }), "", "no producer twice");
  assert.throws(() => buildNow({ producers: [] }, [], 0), /asOfBlock/);
});

test("the workflow publishes now.json alone to live-data, read-only check job, after the Ruler's run", () => {
  const y = fs.readFileSync(".github/workflows/live-now.yml", "utf8");
  assert.match(y, /cron: "25 \* \* \* \*"/);
  assert.match(y, /vars\.LIVE_NOW_ENABLED == 'true'/);
  assert.match(y, /refs\/heads\/live-data:\$\{BASE\}/);
  assert.doesNotMatch(y, /secrets\./, "no secrets");
  assert.match(y, /contents: write {9}# push the live-data branch/);
});
