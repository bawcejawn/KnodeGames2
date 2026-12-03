// IDEAS A1 (Race IDEAS v2, D-1093): a "Your picks today" strip at the top of the race card: each of today's picks of
// this race length with its time and a mark (won / placed / missed / checking / running Nth), and one summary line
// "Today: N picks, W wins, R running". Display only. Page only.
// Needs race-dom-harness.mjs next to it. Run: TZ=UTC node --import tsx --test --test-concurrency=1 <this file>
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import * as H from "./race-dom-harness.mjs";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const { A, Bp, C, D } = H;
const W = H.addr("W");
const prod = () => [A, Bp, C, D].map((a) => ({ a, void: false, signed: 3 }));
const NOW = Date.parse("2026-11-23T10:20:00Z"), WS = Date.parse("2026-11-23T00:00:00Z");
const at = (h) => Date.parse(`2026-11-23T${String(h).padStart(2, "0")}:00:00Z`);

async function page({ livePick = null, picks = true, wallet = true } = {}) {
  const hours = []; for (let t = WS; t < at(10); t += 3600000) hours.push({ t, n: { [A]: 12, [Bp]: 6, [C]: 2 }, l: { [A]: t + 1000, [Bp]: t + 2000, [C]: t + 3000 }, c: [1, 1, 1, 1] });
  const blocks = (T) => { const ts = [], sig = []; for (let t = T - 7 * 3600000, i = 0; t <= T; t += 20000, i++) { ts.push(t); sig.push(i % 10 < 6 ? 0 : i % 10 < 9 ? 1 : 2); } return { ts, sig, signers: [A, Bp, C], from: 1, top: ts.length }; };
  const typed = (h, result) => ({ type: 1, id: `H1-2026-11-23T${String(h).padStart(2, "0")}`, start: at(h), end: at(h + 1), result });
  const races = picks ? [
    typed(7, { final: false, picks: [[W, Bp]] }),                                   // not final yet: checking
    typed(8, { final: true, winner: A, standings: [], picks: [[W, A]] }),           // the Ruler's 1st is A: won
    typed(9, { final: true, winner: Bp, standings: [], picks: [[W, D]] }),          // D not placed: missed
  ] : [];
  const files = {
    "W005.json": { v: 1, week: 5, races: [] }, "T005.json": { v: 1, week: 5, races, hours },
    "R004.json": H.rulerFile(4, "on", 4, []), "R005.json": H.rulerFile(5, "on", 4, []),
    "R005-1.json": H.rulerFile(5, "on", 4, [H.rulerEntry("H1-2026-11-23T08", [A, Bp, C], prod()), H.rulerEntry("H1-2026-11-23T09", [Bp, A, C], prod())]),
  };
  // The live race (10:00) pick comes from the Race contract: number = 1 * 2^48 + its 1-hour index.
  const race = wallet ? { wallet: W, picks: livePick ? { [String(2 ** 48 + Math.floor(at(10) / 3600000) - offset())]: { horse: livePick, changes: 0 } } : {} } : null;
  const p = await H.boot({ app: APP, now: NOW, files, vhp: { [A]: 100, [Bp]: 300, [C]: 200 }, blocks, type: 1, race });
  await p.tick(6000);
  return p;
}
// typedIndex(1, t) may count from an epoch other than 0: read it from the page's own math once.
let OFF = null;
function offset() { return OFF ?? 0; }
async function calibrate() {
  if (OFF != null) return;
  const p = await H.boot({ app: APP, now: NOW, files: { "W005.json": { v: 1, week: 5, races: [] } }, type: 1 });
  const M = p.win.KRaceMath;
  OFF = Math.floor(at(10) / 3600000) - M.typedIndex(1, at(10));
}
const strip = (p) => p.doc.getElementById("rt-today");

test("today's picks: won, missed, checking and the live race running Nth, with one summary line", async () => {
  await calibrate();
  const p = await page({ livePick: A });
  const box = strip(p);
  assert.equal(box.hidden, false, "the strip shows");
  assert.equal(box.querySelector(".rt-tsum").textContent, "Today: 4 picks, 1 win, 1 running");
  const chips = [...box.querySelectorAll(".rt-tchip")].map((c) => c.textContent);
  assert.equal(chips.length, 4);
  assert.match(chips[0], /· checking$/, "the 7:00 race is not final yet");
  assert.match(chips[1], /· won$/, "the 8:00 race: A was the Ruler's 1st");
  assert.match(chips[2], /· missed$/, "the 9:00 race: D did not place");
  assert.match(chips[3], /· running (1st|2nd|3rd|\d+th)$/, "the live race shows its place now");
  assert.deepEqual(p.errors, []);
});

test("no picks today, or no wallet: no strip", async () => {
  await calibrate();
  const p1 = await page({ picks: false });
  assert.equal(strip(p1).hidden, true);
  const p2 = await page({ wallet: false });
  assert.equal(strip(p2).hidden, true);
});
