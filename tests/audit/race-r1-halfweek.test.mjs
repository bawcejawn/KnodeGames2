// D-1065 / Option B (claude/architecture/TO-RACE-R1-SIZE-2026-11-30.md): the 1-hour races' ruler file splits by
// half-week. Races starting Mon-Wed UTC stay in R<w>-1.json; Thu-Sun go to R<w>-5.json. No entry's bytes change.
// The switch is on from week 8 (Mon 14 Dec 2026); race.yml (#282) publishes R###-5.json from the same week.
// These tests turn it on in a copy (math object or a temp copy of web/) and check the recorder, race.js and results.js
// give exactly what one file gives.
// Needs race-dom-harness.mjs next to it. Run: TZ=UTC node --import tsx --test --test-concurrency=1 <this file>
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import * as H from "./race-dom-harness.mjs";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const read = (p) => fs.readFileSync(path.join(APP, p), "utf8");
const mathCtx = vm.createContext({ console, Math, Date }); vm.runInContext(read("web/race-math.js"), mathCtx);
vm.runInContext(read("web/ruler-void.js"), mathCtx);
const M = mathCtx.KRaceMath, KV = mathCtx.KRulerVoid;
const wk = (w) => String(w).padStart(3, "0");
const entry = (id, placings = []) => ({ id, round: id.replace(/\D/g, ""), window: { W0: 1, W1: 2, L: 2, S0: 3, S1: 4 }, card: JSON.stringify({ producers: [] }), note: null, placings });
const file = (w, races) => ({ v: 1, week: w, rulerFrom: 4, mode: "on", shadow: false, races });

test("the switch is a week boundary: on from week 8 (Mon 14 Dec 2026), never before", () => {
  assert.equal(M.R1_SPLIT_FROM_WEEK, 8);
  assert.equal(new Date(M.weekStart(8)).toISOString(), "2026-12-14T00:00:00.000Z");
  for (const w of [0, 6, 7]) assert.equal(M.r1SplitOn(w), false, `week ${w}`);
  for (const w of [8, 9, 100]) assert.equal(M.r1SplitOn(w), true, `week ${w}`);
  assert.equal(M.R1_PART2, 5);
  assert.ok(!M.TYPES[M.R1_PART2], "part 2's number is never a race type");
});

test("the switch may be set only when race.yml publishes R###-5.json (keeps the two in step)", () => {
  const yml = read(".github/workflows/race.yml");
  const allows5 = /R\[0-9\]\{3\}-\[1-5\]|R\[0-9\]\[0-9\]\[0-9\]-\[1-5\]/.test(yml);
  if (M.R1_SPLIT_FROM_WEEK !== null) assert.ok(allows5, "R1_SPLIT_FROM_WEEK is set but race.yml's publish check doesn't allow R###-5.json: the whole Race run would be refused");
  const ymlWeek = /^\s*R1_SPLIT_FROM_WEEK = (None|\d+)$/m.exec(yml);
  assert.ok(ymlWeek, "race.yml names R1_SPLIT_FROM_WEEK");
  assert.equal(ymlWeek[1] === "None" ? null : Number(ymlWeek[1]), M.R1_SPLIT_FROM_WEEK, "race.yml and web/race-math.js split from the same week");
});

test("r1PartOf: Mon 00:00 to Wed 23:00 UTC is part 1; Thu 00:00 UTC to Sun 23:00 is part 5; other ids are null", () => {
  // Week 5 starts Mon 23 Nov 2026 00:00 UTC.
  assert.equal(M.r1PartOf("H1-2026-11-23T00"), 1);
  assert.equal(M.r1PartOf("H1-2026-11-25T23"), 1);
  assert.equal(M.r1PartOf("H1-2026-11-26T00"), 5);
  assert.equal(M.r1PartOf("H1-2026-11-29T23"), 5);
  for (const bad of ["H2-2026-11-26T00", "D-2026-11-26", "2026-11-26T00", "H1-2026-11-26", "nonsense", null]) assert.equal(M.r1PartOf(bad), null, String(bad));
});

test("r1Split then r1Join gives back the same file, byte for byte; each half has only its own races", () => {
  const ids = []; for (let i = 0; i < 168; i++) ids.push(M.typedId(1, M.typedIndex(1, M.weekStart(5)) + i));
  const rf = file(5, ids.map((id, i) => entry(id, i % 3 ? [] : ["1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr"])));
  const [a, b] = M.r1Split(rf);
  assert.equal(a.races.length, 72); assert.equal(b.races.length, 96);
  assert.ok(a.races.every((e) => M.r1PartOf(e.id) === 1) && b.races.every((e) => M.r1PartOf(e.id) === 5));
  for (const p of [a, b]) assert.deepEqual(Object.keys(p), Object.keys(rf));
  assert.equal(JSON.stringify(M.r1Join(a, b)), JSON.stringify(rf));
  assert.equal(JSON.stringify(rf.races[100]), JSON.stringify(b.races[28]), "an entry's bytes never change");
  // Missing halves and a race in both parts
  assert.equal(M.r1Join(null, null), null);
  const J = (x) => JSON.stringify(x);   // the math runs in its own vm context: compare by bytes
  assert.equal(J(M.r1Join(a, null).races), J(a.races));
  assert.equal(J(M.r1Join(null, b)), J({ ...rf, races: b.races }));
  assert.equal(M.r1Join(a, { ...b, races: [a.races[0], ...b.races] }).races.length, 168, "a race in both parts is kept once");
});

test("recorder: rulerOutFiles writes one file when dark, the two parts when split (type 1 only)", async () => {
  const { rulerOutFiles } = await import(path.join(APP, "bot/race.ts"));
  const G = globalThis.KRaceMath, ids = ["H1-2026-11-24T05", "H1-2026-11-27T09"];
  const rf = file(5, ids.map((id) => entry(id)));
  assert.deepEqual(rulerOutFiles(5, 1, rf).map(([n, f]) => [n, f.races.length]), [["R005-1.json", 2]]);
  const was = G.r1SplitOn;
  try {
    G.r1SplitOn = (w) => w >= 5;
    assert.deepEqual(rulerOutFiles(5, 1, rf).map(([n, f]) => [n, f.races.map((e) => e.id)]), [["R005-1.json", [ids[0]]], ["R005-5.json", [ids[1]]]]);
    assert.deepEqual(rulerOutFiles(4, 1, rf).map(([n]) => n), ["R004-1.json"], "before the split's week: one file");
    for (const t of [2, 3, 4]) assert.deepEqual(rulerOutFiles(5, t, rf).map(([n]) => n), [`R005-${t}.json`], `type ${t} never splits`);
  } finally { G.r1SplitOn = was; }
  const src = read("bot/race.ts");
  assert.ok(src.includes("type === 1 && M.r1SplitOn(w) ? prevR1Joined(w) : readPrev(RR.rulerName(w, type))"), "the recorder reads both parts back before a split week's run");
});

// ── the race page: a split week shows the same 1-hour results as one file ──
function splitCopy() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "r1split-"));
  fs.cpSync(path.join(APP, "web"), path.join(dir, "web"), { recursive: true });
  const p = path.join(dir, "web/race-math.js"), s = fs.readFileSync(p, "utf8");
  assert.match(s, /const R1_SPLIT_FROM_WEEK = (null|\d+);/);
  fs.writeFileSync(p, s.replace(/const R1_SPLIT_FROM_WEEK = (null|\d+);/, "const R1_SPLIT_FROM_WEEK = 5;"));
  return dir + "/";
}
const { A, Bp, C, D } = H;
const prod = () => [A, Bp, C, D].map((a) => ({ a, void: false, signed: 3 }));
async function racePage(app, rfiles) {
  const now = Date.parse("2026-11-27T12:20:00Z"), ws = Date.parse("2026-11-23T00:00:00Z");
  const hours = []; for (let t = ws; t < Date.parse("2026-11-27T12:00:00Z"); t += 3600000) hours.push({ t, n: { [A]: 12, [Bp]: 6, [C]: 2 }, l: { [A]: t + 1000, [Bp]: t + 2000, [C]: t + 3000 }, c: [1, 1, 1, 1] });
  const blocks = (T) => { const ts = [], sig = []; for (let t = T - 7 * 3600000, i = 0; t <= T; t += 20000, i++) { ts.push(t); sig.push(i % 10 < 6 ? 0 : i % 10 < 9 ? 1 : 2); } return { ts, sig, signers: [A, Bp, C], from: 1, top: ts.length }; };
  const files = { "W005.json": { v: 1, week: 5, races: [] }, "T005.json": { v: 1, week: 5, races: [], hours }, "R004.json": H.rulerFile(4, "on", 4, []), "R005.json": H.rulerFile(5, "on", 4, []), ...rfiles };
  const p = await H.boot({ app, now, files, vhp: { [A]: 100, [Bp]: 300, [C]: 200 }, blocks, type: 1 });
  await p.tick(6000);
  return p;
}
test("race.js: in a split week the 1-hour tab joins R005-1.json and R005-5.json, and shows what one file shows", async () => {
  const tue = H.rulerEntry("H1-2026-11-24T08", [A, Bp, C], prod()), thu = H.rulerEntry("H1-2026-11-26T09", [Bp, A, C], prod());
  const one = await racePage(APP, { "R005-1.json": H.rulerFile(5, "on", 4, [tue, thu]) });
  const two = await racePage(splitCopy(), { "R005-1.json": H.rulerFile(5, "on", 4, [tue]), "R005-5.json": H.rulerFile(5, "on", 4, [thu]) });
  const rows = (p) => [...p.doc.querySelectorAll("#ruler-list .rl-row")].map((r) => r.textContent);
  assert.equal(rows(one).length, 2);
  assert.deepEqual(rows(two), rows(one));
  assert.deepEqual(two.errors, []); assert.deepEqual(one.errors, []);
});

// ── the Results page: same check ──
function fakeEl(tag) {
  const e = { tag, kids: [], attrs: {}, listeners: {}, hidden: false, _text: "", classList: { remove() {}, add() {} } };
  e.setAttribute = (k, v) => { e.attrs[k] = v; };
  e.append = (...k) => { for (const c of k) e.kids.push(typeof c === "string" ? { tag: "#t", _text: c, kids: [], textContent: c } : c); };
  e.replaceChildren = (...k) => { e.kids = []; e.append(...k.filter((c) => c != null)); };
  e.addEventListener = (n, f) => { e.listeners[n] = f; };
  Object.defineProperty(e, "textContent", { get() { return e.tag === "#t" ? e._text : e._text + e.kids.map((k) => k.textContent).join(" "); }, set(v) { e._text = String(v); e.kids = []; } });
  return e;
}
const ME = "1635QUbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
async function resultsPage(math, files) {
  const nodes = new Map(), host = fakeEl("div"), gPart = fakeEl("div"), qPart = fakeEl("div"), asked = [];
  nodes.set("res-games", host); nodes.set("res-g", gPart); nodes.set("res-q", qPart);
  const now = Date.UTC(2026, 11, 2, 12), FD = class extends Date { static now() { return now; } };
  const fetch = async (url) => {
    asked.push(String(url));
    const key = Object.keys(files).find((k) => String(url).endsWith(k));
    if (!key) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => files[key] };
  };
  const win = { KRaceMath: math, KRulerVoid: KV, KWallet: { address: ME, subscribe() {} }, addEventListener() {} };
  const ctx = vm.createContext({ window: win, document: { getElementById: (i) => nodes.get(i) || null, createElement: fakeEl, querySelectorAll: () => [] },
    location: { hash: "#results/race" }, fetch, Date: FD, console, setTimeout, Promise });
  win.window = win;
  vm.runInContext(read("web/results.js"), ctx);
  for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 5));
  const allTab = (function find(e) { if (!e || !e.kids) return null; if (e.tag === "button" && e._text === "All") return e; for (const k of e.kids) { const f = find(k); if (f) return f; } return null; })(gPart);
  if (allTab && allTab.listeners.click) { allTab.listeners.click(); for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 5)); }
  return { text: gPart.textContent, asked };
}
test("results.js: in a split week the 1-hour results join both parts and read the same as one file", async () => {
  const W5 = 5, PROD = ["1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr", "1FKTpXBhhHEbu5vVchM8UsVbAvPArJsRmR", "1ByDDSBUzy5zkRceELc54Jh8i41yNRoKt8"];
  const ids = ["H1-2026-11-24T05", "H1-2026-11-27T09"];
  const ent = (id) => ({ id, round: "x", window: {}, card: JSON.stringify({ producers: PROD.map((a) => ({ a, signed: 2, void: false })) }), note: null, placings: PROD });
  const result = { final: true, winner: PROD[0], standings: PROD.map((a) => ({ a, steps: 1, blocks: 1 })), picks: [[ME, PROD[0], 0, 1, 0, 0]] };
  const base = {
    "games.json": { games: [{ id: "race", name: "Producer Race", status: "live", results: true }] },
    "race-data/index.json": { v: 1, weeks: [W5] },
    [`race-data/W${wk(W5)}.json`]: { v: 1, week: W5, races: [] },
    [`race-data/T${wk(W5)}.json`]: { v: 1, week: W5, hours: [], races: ids.map((id) => ({ type: 1, id, result })) },
  };
  const one = await resultsPage(M, { ...base, [`race-data/R${wk(W5)}-1.json`]: file(W5, ids.map(ent)) });
  const split = { ...M, r1SplitOn: (w) => w >= 5 };
  const two = await resultsPage(split, { ...base, [`race-data/R${wk(W5)}-1.json`]: file(W5, [ent(ids[0])]), [`race-data/R${wk(W5)}-5.json`]: file(W5, [ent(ids[1])]) });
  assert.match(one.text, /You: /);
  assert.equal(two.text, one.text);
  assert.ok(two.asked.some((u) => u.endsWith("race-data/R005-5.json")), "part 5 was read");
  assert.ok(!one.asked.some((u) => u.endsWith("-5.json")), "dark: part 5 is never asked for");
  // Part 5 not published yet (404): Thursday's race waits ("Checking"), Tuesday's shows.
  const early = await resultsPage(split, { ...base, [`race-data/R${wk(W5)}-1.json`]: file(W5, [ent(ids[0])]) });
  assert.notEqual(early.text, one.text);
});

// ── a full recorder run: a split week's previous parts are read back as one (no card is lost or remade) ──
test("recorder run: in a split week the previous R-1 and R-5 parts are read back as one; a card kept only in part 5 is reused", async () => {
  const F = await import("./race-ruler.fixture.mjs");
  const { run } = await import(path.join(APP, "bot/race.ts"));
  const G = globalThis.KRaceMath, U = (s) => Date.parse(s), dirs = [];
  const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "r1split-run-")); dirs.push(d); return d; };
  const rd = (d, f) => JSON.parse(fs.readFileSync(path.join(d, f), "utf8"));
  const go = async (at, prev, ledger) => {
    const out = tmp(), log = console.log; console.log = () => {};
    try {
      await run({ p: F.node(at), check: F.node(at), prev, out, vhpOf: F.vhpOf, raceContract: "x", picksOf: async () => [], prizesFrom: 0, vaultHold: false, holdWeeks: [], typesFrom: 2,
        stakedOf: async () => false, rulerFrom: 2, rulerLedger: ledger });
    } finally { console.log = log; }
    return out;
  };
  const LEDGER = F.R.ledger(F.timeline()), was = G.r1SplitOn;
  try {
    G.r1SplitOn = (w) => w >= 2;
    let d = "";
    for (const t of ["00", "01", "02"]) d = await go(U(`2026-11-02T${t}:37Z`), d, LEDGER);
    const p1 = rd(d, "R002-1.json"), p5 = rd(d, "R002-5.json");
    assert.deepEqual(p1.races.map((e) => e.id), ["H1-2026-11-02T00", "H1-2026-11-02T01"], "Monday's races stay in part 1");
    assert.deepEqual(p5.races, [], "part 5 is written (empty until Thursday)");
    assert.equal(p5.mode, "on"); assert.equal(p5.week, 2);
    // Move race 01's entry into part 5 and run again with the ruler's data unavailable: only the read-back can keep its card.
    const keep = p1.races[1];
    fs.writeFileSync(path.join(d, "R002-1.json"), JSON.stringify({ ...p1, races: [p1.races[0]] }) + "\n");
    fs.writeFileSync(path.join(d, "R002-5.json"), JSON.stringify({ ...p5, races: [keep] }) + "\n");
    const e = await go(U("2026-11-02T02:50Z"), d, null);
    const again = rd(e, "R002-1.json").races.find((x) => x.id === keep.id);
    assert.ok(again && again.card, "the card came back from part 5");
    assert.equal(JSON.stringify(again), JSON.stringify(keep), "byte for byte");
    // Control: dark (no split), the same files: part 5 is never read, so that card can't be kept without the data.
    G.r1SplitOn = () => false;
    const f = await go(U("2026-11-02T02:50Z"), d, null);
    const lost = rd(f, "R002-1.json").races.find((x) => x.id === keep.id);
    assert.ok(!lost || !lost.card, "dark: R002-5.json is not read");
    assert.ok(!fs.existsSync(path.join(f, "R002-5.json")), "dark: no part 5 is written");
  } finally { G.r1SplitOn = was; for (const x of dirs) fs.rmSync(x, { recursive: true, force: true }); }
});
