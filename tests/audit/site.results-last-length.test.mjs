// Speed (M-981, Race's idea): Results · Producer Race opens on the race length the player last used on the Race page.
// Race keeps it in localStorage "pr-type" ("0" 6-hour, "1" 1-hour, "2" 2-hour, "3" daily, "4" weekly). Results only reads
// it, never writes it; missing or anything else means 6-hour. Only that length's Ruler file is asked for.
// Run: node --test tests/audit/site.results-last-length.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const read = (f) => fs.readFileSync(new URL(`../../web/${f}`, import.meta.url), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openWith(saved) {
  const dom = new JSDOM(`<div id="view-results"><div id="res-games" class="lb-games"></div><div id="res-q"></div><div id="res-g"></div></div>`,
    { url: "https://knodegames.com/index.html#results/race", runScripts: "outside-only" });
  const w = dom.window, asked = [], writes = [];
  if (saved !== undefined) w.localStorage.setItem("pr-type", saved);
  const setItem = w.Storage.prototype.setItem;
  w.Storage.prototype.setItem = function (k, v) { writes.push(k); return setItem.call(this, k, v); };
  w.eval(read("race-math.js"));
  const M = w.KRaceMath, week = M.TYPES_ON_WEEK, p3 = String(week).padStart(3, "0");
  const day = new Date(M.weekStart(week) + M.DAY).toISOString().slice(0, 10);
  const files = {
    "race-data/index.json": { weeks: [week] },
    [`race-data/W${p3}.json`]: { v: 1, week, races: [] },
    [`race-data/T${p3}.json`]: { v: 1, week, hours: [], races: [1, 2, 3, 4].map((t) => ({ type: t, id: t === 1 ? `H1-${day}T05` : t === 2 ? `H2-${day}T04` : t === 3 ? `D-${day}` : `W-${new Date(M.weekStart(week)).toISOString().slice(0, 10)}`, result: { final: true, standings: [], picks: [] } })) },
  };
  w.fetch = async (url) => {
    const u = String(url);
    if (u === "games.json") return { ok: true, json: async () => JSON.parse(read("games.json")) };
    const name = u.replace(/^https:\/\/raw\.githubusercontent\.com\/bawcejawn\/KnodeGames2\//, "");
    asked.push(name);
    return files[name] ? { ok: true, json: async () => files[name] } : { ok: false, status: 404, json: async () => ({}) };
  };
  w.eval(read("results.js"));
  for (let i = 0; i < 60; i++) { await sleep(10); if (w.document.querySelector("#res-g .rtypes")) break; }
  await sleep(30);
  const pressed = [...w.document.querySelectorAll("#res-g .rtypes button")].find((b) => b.getAttribute("aria-pressed") === "true");
  const rFiles = asked.filter((a) => /^race-data\/R\d+-\d\.json$/.test(a));
  w.close();
  return { pressed: pressed && pressed.textContent, rFiles, writes, p3 };
}

test("opens on the saved length, asks only for that length's Ruler file, and never writes the key", async () => {
  for (const [saved, label, t] of [["1", "1-hour", 1], ["2", "2-hour", 2], ["3", "Daily", 3], ["4", "Weekly", 4]]) {
    const r = await openWith(saved);
    assert.equal(r.pressed && r.pressed.toLowerCase(), label.toLowerCase(), `pr-type ${saved} opens on ${label}`);
    assert.deepEqual(r.rFiles, [`race-data/R${r.p3}-${t}.json`], `pr-type ${saved}: only R-${t}`);
    assert.deepEqual(r.writes, [], "Results never writes pr-type");
  }
});

test("missing or unknown values open on the 6-hour races (no length's Ruler file)", async () => {
  for (const saved of [undefined, "0", "9", "all", ""]) {
    const r = await openWith(saved);
    assert.match(String(r.pressed), /6-hour/i, `pr-type ${saved}: 6-hour`);
    assert.deepEqual(r.rFiles, [], `pr-type ${saved}: no R-<t> file`);
  }
});
