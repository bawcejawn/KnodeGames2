// Owner bot review bug 2 (Wed 2 Dec): one countdown for every game: one clock, one rounding, one look.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const JS = fs.readFileSync("web/countdown.js", "utf8");
const load = () => { const w = new JSDOM("<!doctype html><p id=c></p><p id=d></p>", { runScripts: "outside-only" }).window; w.eval(JS); return w; };
const T = Date.UTC(2026, 11, 2, 22, 0, 0);   // Wed 2 Dec 5:00 PM ET

test("one rounding: under a minute, N min (rounded down), H h M min, then the ET day and time; past is empty", () => {
  const { text } = load().KCountdown;
  assert.equal(text(T + 30e3, T), "in under a minute");
  assert.equal(text(T + 6 * 60e3 + 59e3, T), "in 6 min");
  assert.equal(text(T + 28 * 60e3, T), "in 28 min");
  assert.equal(text(T + 65 * 60e3, T), "in 1 h 5 min");
  assert.equal(text(T + 120 * 60e3, T), "in 2 h");
  assert.equal(text(T + 26 * 3600e3, T), "on Thu 7:00 PM ET");
  assert.equal(text(T, T), "");
  assert.equal(text(T - 1, T), "");
});

test("the line names what locks, singular or plural", () => {
  const { line } = load().KCountdown;
  assert.equal(line("Picks", T + 28 * 60e3, T), "Picks lock in 28 min");
  assert.equal(line("Card", T + 6 * 60e3, T), "Card locks in 6 min");
  assert.equal(line("Picks", T - 1, T), "Picks are locked");
  assert.equal(line("Card", T - 1, T), "Card is locked");
});

test("mount: one clock for every countdown on the page (the chain's when given); amber under 10 min; onLock once", () => {
  const w = load(), K = w.KCountdown, d = w.document;
  const now = Date.now();
  K.setChainOffset(now + 120e3, now);   // the chain is 2 min ahead of this device
  let locked = 0;
  const lockAt = now + 9 * 60e3;
  K.mount(d.getElementById("c"), { lockAt: () => lockAt, noun: "Picks", onLock: () => locked++ });
  const two = K.mount(d.getElementById("d"), { lockAt: () => lockAt, noun: "Card" });
  assert.equal(d.getElementById("c").textContent, "Picks lock in 6 min", "the chain clock, not the device's 8-9 min");
  assert.equal(d.getElementById("d").textContent, "Card locks in 6 min", "same clock for both");
  assert.ok(d.getElementById("c").classList.contains("soon"));
  assert.equal(d.getElementById("c").getAttribute("aria-live"), "off");
  K.setChainOffset(now + 20 * 60e3, now);
  assert.equal(d.getElementById("c").textContent, "Picks are locked");
  assert.equal(locked, 1);
  two.refresh();
  assert.equal(locked, 1, "onLock fires once");
  w.close();   // stops the page's 15 s timer
});

test("no lock time: the countdown hides instead of guessing; safe by construction; site variables only", () => {
  const w = load(), d = w.document;
  w.KCountdown.mount(d.getElementById("c"), { lockAt: () => null });
  assert.equal(d.getElementById("c").hidden, true);
  w.close();
  assert.doesNotMatch(JS, /innerHTML|fetch\(|KWallet|localStorage/);
  const css = fs.readFileSync("web/hub-ui.css", "utf8"), block = css.slice(css.indexOf(".kg-countdown"), css.indexOf("/* ── Pick status"));
  assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  // RL3 #324: the amber "soon" text has enough contrast: a dark amber in light mode, the bright one in dark mode.
  assert.match(block, /\.kg-countdown\.soon \{ color: var\(--sun-ink, var\(--sun\)\); \}/);
  const site = fs.readFileSync("web/styles.css", "utf8");
  assert.match(site, /--sun-ink: #8A5A00;/);
  assert.equal(site.split("--sun-ink: #F2B33D;").length - 1, 2, "both dark-mode blocks");
});
