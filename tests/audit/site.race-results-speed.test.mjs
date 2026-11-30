// Speed (PR 3 + M-906): Results · Producer Race is light on a phone. It opens on the 6-hour races: W and R are asked
// for at once, then T (the typed races, shared by every length) after the first draw. A length's Ruler file
// (R<www>-<t>.json; R-1 can be 1.7 MB) is asked for only when the player opens that length; "All" asks for the rest.
// Each file once. Real results.js and race-math.js in jsdom; every file request is held until the test lets it go.
// Run: node --test tests/audit/site.race-results-speed.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const read = (f) => fs.readFileSync(new URL(`../../web/${f}`, import.meta.url), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function page() {
  const dom = new JSDOM(`<div id="view-results"><div id="res-games" class="lb-games"></div><div id="res-q"></div><div id="res-g"></div></div>`,
    { url: "https://knodegames.com/index.html#results/race", runScripts: "outside-only" });
  const w = dom.window, asked = [], held = new Map();
  w.fetch = (url) => {
    const u = String(url);
    const name = u.replace(/^https:\/\/raw\.githubusercontent\.com\/bawcejawn\/KnodeGames2\//, "");
    asked.push(name);
    if (u === "games.json") return Promise.resolve({ ok: true, json: async () => JSON.parse(read("games.json")) });
    return new Promise((resolve) => held.set(name, resolve));
  };
  w.eval(read("race-math.js"));
  w.eval(read("results.js"));
  const M = w.KRaceMath, week = M.TYPES_ON_WEEK, p3 = String(week).padStart(3, "0");
  const ok = (body) => ({ ok: true, json: async () => body });
  const missing = { ok: false, status: 404, json: async () => ({}) };
  const waitFor = async (name) => { for (let i = 0; i < 100 && !held.has(name); i++) await sleep(5); return held.has(name); };
  const answer = async (name, res) => { assert.ok(await waitFor(name), `${name} asked for`); held.get(name)(res); held.delete(name); await sleep(20); };
  const band = () => w.document.querySelector("#res-g .rband");
  const tab = (label) => [...w.document.querySelectorAll("#res-g .rtypes button")].find((b) => b.textContent === label);
  const rFiles = () => asked.filter((a) => /^race-data\/R\d+-\d\.json$/.test(a));
  return { w, M, week, p3, asked, held, ok, missing, waitFor, answer, band, tab, rFiles };
}

test("opens on the 6-hour races: W and R together, T after the first draw, no length's Ruler file until its tab is opened", async () => {
  const { w, M, week, p3, asked, held, ok, missing, waitFor, answer, band, tab, rFiles } = page();
  try {
    assert.ok(Number.isInteger(week), "the types are on");
    await answer("race-data/index.json", ok({ weeks: [week] }));
    assert.ok(await waitFor(`race-data/R${p3}.json`) && held.has(`race-data/W${p3}.json`), "W and R asked for together");
    assert.ok(!asked.some((a) => /race-data\/T\d+\.json/.test(a)) && !rFiles().length, "nothing else before the first draw");
    await answer(`race-data/W${p3}.json`, ok({ v: 1, week, races: [] }));
    await answer(`race-data/R${p3}.json`, missing);
    assert.ok(band(), "drawn after W and R");
    // T next (small, shared): it tells the page which lengths this week has. Still no R-<t> file.
    const day = new Date(M.weekStart(week) + M.DAY).toISOString().slice(0, 10);
    await answer(`race-data/T${p3}.json`, ok({ v: 1, week, hours: [], races: [
      { type: 1, id: `H1-${day}T05`, result: { final: true, standings: [], picks: [] } },
      { type: 3, id: `D-${day}`, result: { final: true, standings: [], picks: [] } },
    ] }));
    assert.equal(rFiles().length, 0, "no Ruler file for a length nobody opened");
    assert.ok(tab("1-hour") && tab("All"), "length tabs shown once T says there are typed races");
    // Open "1-hour": only R-1 is asked for; the band says it's loading until it's in.
    tab("1-hour").click(); await sleep(10);
    assert.deepEqual(rFiles(), [`race-data/R${p3}-1.json`]);
    assert.match(band().textContent, /Loading the 1-hour races…/);
    await answer(`race-data/R${p3}-1.json`, missing);
    assert.doesNotMatch(band().textContent, /Loading the/);
    // Open "All": the other three, each once; T and R-1 are not asked for again.
    tab("All").click(); await sleep(10);
    assert.match(band().textContent, /Loading every race length…/);
    for (const t of [2, 3, 4]) await answer(`race-data/R${p3}-${t}.json`, missing);
    assert.doesNotMatch(band().textContent, /Loading every/);
    const counts = asked.reduce((m, a) => m.set(a, (m.get(a) || 0) + 1), new Map());
    assert.ok([...counts.values()].every((n) => n === 1), "no file asked for twice");
    assert.equal(held.size, 0);
  } finally { w.close(); }
});
