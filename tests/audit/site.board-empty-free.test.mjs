// UI Hub (M-889 item 7): an empty Staked board opens on Free play, never an empty table, until the player picks a tab.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const { JSDOM } = createRequire(import.meta.url)("jsdom");
const board = fs.readFileSync(new URL("../../web/board.js", import.meta.url), "utf8");
const A = "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr", B = "1LmgqBGctL9F2YkyjTXgieTXwnYHh8Y6Pm";

function make(free = { show: 6, prize: "" }) {
  const dom = new JSDOM(`<div id="b"></div>`, { runScripts: "outside-only" });
  dom.window.eval(board);
  const host = dom.window.document.getElementById("b");
  const lb = dom.window.KBoard.create(host, { columns: [{ key: "pts", label: "Points" }], scored: (r) => r.pts > 0, name: (a) => a.slice(0, 5), free });
  const tabs = () => [...host.querySelectorAll(".kb-kinds button")];
  const on = () => tabs().find((b) => b.getAttribute("aria-pressed") === "true").textContent;
  const week = (rows) => ({ week: { week: 6, start: Date.UTC(2026, 10, 30), rows }, lastWeek: null, allTime: null });
  return { host, lb, tabs, on, week };
}

test("nobody staked yet: the board opens on Free play and lists the free players", () => {
  const t = make();
  t.lb.set(t.week([{ a: A, pts: 4, ranked: false }, { a: B, pts: 2, ranked: false }]));
  assert.equal(t.on(), "Free play");
  assert.match(t.host.textContent, /1Mpmf/);
  assert.doesNotMatch(t.host.textContent, /No ranked players yet/);
});

test("staked players appear later: back to Staked, unless the player picked a tab", () => {
  const t = make();
  t.lb.set(t.week([{ a: A, pts: 4, ranked: false }]));
  assert.equal(t.on(), "Free play");
  t.lb.set(t.week([{ a: A, pts: 4, ranked: false }, { a: B, pts: 7, ranked: true }]));
  assert.equal(t.on(), "Staked");
  const u = make();
  u.lb.set(u.week([{ a: A, pts: 4, ranked: false }]));
  u.tabs()[0].click();   // the player asks for Staked
  assert.equal(u.on(), "Staked");
  u.lb.set(u.week([{ a: A, pts: 5, ranked: false }]));
  assert.equal(u.on(), "Staked", "the player's choice stays");
  assert.match(u.host.textContent, /No ranked players yet/);
});

test("a board with staked players opens on Staked, as before; a game with no Free play board is unchanged", () => {
  const t = make();
  t.lb.set(t.week([{ a: B, pts: 7, ranked: true }]));
  assert.equal(t.on(), "Staked");
  const n = make(null);
  n.lb.set(n.week([]));
  assert.equal(n.tabs().length, 0);
  assert.match(n.host.textContent, /No ranked players yet/);
});
