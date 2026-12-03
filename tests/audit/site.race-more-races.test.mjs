// Owner, 2 Dec ("only 2 picks could be submitted on 1 card"): a race-length card offered only its next 3 races, one pick
// each. The 1-hour card now pages through its next 9 races and the 2-hour card its next 6, 3 at a time, so one card can
// fill the 10-pick basket. Daily and weekly keep their one next race (no pager). Page only.
// Needs race-dom-harness.mjs next to it. Run: TZ=UTC node --import tsx --test --test-concurrency=1 <this file>
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import * as H from "./race-dom-harness.mjs";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const { A, Bp, C } = H;
async function page(type) {
  const now = Date.parse("2026-11-23T10:20:00Z"), ws = Date.parse("2026-11-23T00:00:00Z");
  const hours = []; for (let t = ws; t < Date.parse("2026-11-23T10:00:00Z"); t += 3600000) hours.push({ t, n: { [A]: 12, [Bp]: 6, [C]: 2 }, l: { [A]: t + 1000, [Bp]: t + 2000, [C]: t + 3000 }, c: [1, 1, 1, 1] });
  const blocks = (T) => { const ts = [], sig = []; for (let t = T - 7 * 3600000, i = 0; t <= T; t += 20000, i++) { ts.push(t); sig.push(i % 10 < 6 ? 0 : i % 10 < 9 ? 1 : 2); } return { ts, sig, signers: [A, Bp, C], from: 1, top: ts.length }; };
  const files = { "W005.json": { v: 1, week: 5, races: [] }, "T005.json": { v: 1, week: 5, races: [], hours }, "R004.json": H.rulerFile(4, "on", 4, []), "R005.json": H.rulerFile(5, "on", 4, []) };
  const p = await H.boot({ app: APP, now, files, vhp: { [A]: 100, [Bp]: 300, [C]: 200 }, blocks, type });
  await p.tick(6000);
  return p;
}
const cols = (p) => [...p.doc.querySelectorAll("#rt-track .rt-head .rt-pc b")].map((b) => b.textContent);
const btn = (p, label) => [...p.doc.querySelectorAll("#rt-pager button")].find((b) => b.textContent === label);

test("the 1-hour card pages through its next 9 races, 3 at a time", async () => {
  const p = await page(1);
  const pager = p.doc.getElementById("rt-pager");
  assert.ok(pager, "the pager shows on the 1-hour card");
  assert.match(pager.textContent, /Races 1–3 of the next 9/);
  const first = cols(p);
  assert.equal(first.length, 3, "3 race columns at a time");
  assert.ok(btn(p, "← Earlier").disabled, "no earlier page on the first page");
  btn(p, "Later races →").click(); await p.settle();
  assert.match(p.doc.getElementById("rt-pager").textContent, /Races 4–6 of the next 9/);
  const second = cols(p);
  assert.equal(second.length, 3);
  assert.notDeepEqual(second, first, "the next 3 races");
  btn(p, "Later races →").click(); await p.settle();
  assert.match(p.doc.getElementById("rt-pager").textContent, /Races 7–9 of the next 9/);
  assert.ok(btn(p, "Later races →").disabled, "no later page on the last page");
  btn(p, "← Earlier").click(); await p.settle();
  assert.match(p.doc.getElementById("rt-pager").textContent, /Races 4–6 of the next 9/);
  assert.deepEqual(p.errors, []);
});

test("the 2-hour card pages through 6; daily and weekly show one race and no pager", async () => {
  const p2 = await page(2);
  assert.match(p2.doc.getElementById("rt-pager").textContent, /Races 1–3 of the next 6/);
  for (const t of [3, 4]) {
    const p = await page(t);
    assert.equal(p.doc.getElementById("rt-pager"), null, `type ${t}: no pager`);
    assert.equal(cols(p).length, 1, `type ${t}: its one next race`);
  }
});

test("source: a new card starts on its first page; the pager buttons are at least 36 px tall", () => {
  const js = fs.readFileSync(new URL("../../web/race.js", import.meta.url), "utf8"), html = fs.readFileSync(new URL("../../web/race.html", import.meta.url), "utf8");
  assert.match(js, /if \(t !== rtype\) rtPage = 0;/);
  assert.match(js, /n = simpleOn\(\) \? 1 : type === 1 \? 9 : type === 2 \? 6 : 1/);   // Simple Race mode: the next race only
  assert.match(html, /\.rt-pager button \{ min-height: 36px; \}/);
});
