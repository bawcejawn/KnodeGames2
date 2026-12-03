// Simple Race mode (owner wish, Library GO 2 Dec, IDEAS A2). A new player opens on the next 1-hour race with one rule
// line and big Pick buttons; the other race lengths, the windows and the View / Sort bars sit under "All races". A
// player who already chose a tab keeps the full page. The choice is remembered. Page only.
// Needs race-dom-harness.mjs next to it. Run: TZ=UTC node --import tsx --test --test-concurrency=1 <this file>
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import * as H from "./race-dom-harness.mjs";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const { A, Bp, C } = H;
async function page(opts) {
  const now = Date.parse("2026-11-23T10:20:00Z"), ws = Date.parse("2026-11-23T00:00:00Z");
  const hours = []; for (let t = ws; t < Date.parse("2026-11-23T10:00:00Z"); t += 3600000) hours.push({ t, n: { [A]: 12, [Bp]: 6, [C]: 2 }, l: { [A]: t + 1000, [Bp]: t + 2000, [C]: t + 3000 }, c: [1, 1, 1, 1] });
  const blocks = (T) => { const ts = [], sig = []; for (let t = T - 7 * 3600000, i = 0; t <= T; t += 20000, i++) { ts.push(t); sig.push(i % 10 < 6 ? 0 : i % 10 < 9 ? 1 : 2); } return { ts, sig, signers: [A, Bp, C], from: 1, top: ts.length }; };
  const files = { "W005.json": { v: 1, week: 5, races: [] }, "T005.json": { v: 1, week: 5, races: [], hours }, "R004.json": H.rulerFile(4, "on", 4, []), "R005.json": H.rulerFile(5, "on", 4, []) };
  const p = await H.boot({ app: APP, now, files, vhp: { [A]: 100, [Bp]: 300, [C]: 200 }, blocks, ...opts });
  await p.tick(6000);
  return p;
}
const cols = (p) => p.doc.querySelectorAll("#rt-track .rt-head .rt-pc").length;
const modeBtn = (p, label) => [...p.doc.querySelectorAll("#rt-mode button")].find((b) => b.textContent === label);

test("a new player opens in Simple: the next 1-hour race only, one rule line, no tabs or extra bars", async () => {
  const p = await page({ simple: "unset" });
  assert.ok(p.doc.body.classList.contains("rt-simple"));
  assert.equal(p.doc.getElementById("typed").hidden, false, "the 1-hour card shows");
  assert.match(p.doc.getElementById("rt-title").textContent, /^1-hour race/i);
  assert.equal(p.doc.getElementById("race-types").hidden, true, "the race-length tabs sit under All races");
  assert.equal(cols(p), 1, "one race column");
  assert.equal(p.doc.getElementById("rt-pager"), null, "no pager");
  assert.match(p.doc.getElementById("rt-note").textContent, /^Pick the producer you think finishes 1st in the next 1-hour race\. A right pick scores \d+ points?\./);
  assert.equal(modeBtn(p, "Simple").getAttribute("aria-pressed"), "true");
  assert.equal(p.win.localStorage.getItem("pr-type"), "1");
  assert.deepEqual(p.errors, []);
});

test("RL3: a new player still opens in Simple after a reload (the choice is saved on visit 1)", async () => {
  const p1 = await page({ simple: "unset" });
  assert.equal(p1.win.localStorage.getItem("pr-simple"), "1", "visit 1 saves Simple");
  const kept = { type: p1.win.localStorage.getItem("pr-type"), simple: p1.win.localStorage.getItem("pr-simple") };
  // Visit 2: the same browser storage (pr-type = "1" from Simple's own tab, pr-simple = "1").
  const p2 = await page({ type: kept.type == null ? null : Number(kept.type), simple: kept.simple == null ? "unset" : kept.simple === "1" });
  assert.ok(p2.doc.body.classList.contains("rt-simple"), "still Simple on visit 2");
  assert.equal(p2.doc.getElementById("race-types").hidden, true);
  assert.deepEqual(p2.errors, []);
});

test("All races brings back every length and 9 races; the choice is remembered; Simple goes back", async () => {
  const p = await page({ simple: "unset" });
  modeBtn(p, "All races").click(); await p.settle();
  assert.equal(p.win.localStorage.getItem("pr-simple"), "0");
  assert.ok(!p.doc.body.classList.contains("rt-simple"));
  assert.equal(p.doc.getElementById("race-types").hidden, false, "tabs back");
  assert.match(p.doc.getElementById("rt-pager").textContent, /of the next 9/);
  modeBtn(p, "Simple").click(); await p.settle();
  assert.equal(p.win.localStorage.getItem("pr-simple"), "1");
  assert.equal(cols(p), 1);
  assert.deepEqual(p.errors, []);
});

test("a returning player (a tab already chosen, no Simple choice) keeps the full page", async () => {
  const p = await page({ simple: "unset", type: 2 });
  assert.ok(!p.doc.body.classList.contains("rt-simple"));
  assert.match(p.doc.getElementById("rt-title").textContent, /^2-hour race/i);
  assert.equal(p.doc.getElementById("race-types").hidden, false);
});

test("a player who chose Simple opens in Simple even on another tab", async () => {
  const p = await page({ simple: true, type: 3 });
  assert.ok(p.doc.body.classList.contains("rt-simple"));
  assert.match(p.doc.getElementById("rt-title").textContent, /^1-hour race/i);
});

test("source: big Pick buttons (48 px) and 36 px mode buttons in Simple", () => {
  const html = fs.readFileSync(new URL("../../web/race.html", import.meta.url), "utf8");
  assert.match(html, /body\.rt-simple #rt-track \.rt-pk \{ min-height: 48px; font-size: 16px; \}/);
  assert.match(html, /\.rt-mode button \{ min-height: 36px; \}/);
  assert.match(html, /id="rt-mode"/);
});
