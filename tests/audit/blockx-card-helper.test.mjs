// Block X helper for Daily Card's "Tonight" card (task #21): cardRound / cardChoices / pickArgs in web/blockx-math.js.
// The card must agree with blockx.html: same round (pick-status.js PLAN.blockx), same producers and points words, same op.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const APP = path.resolve(process.env.APP || ".");
await import(path.join(APP, "bot/games/blockx.ts"));   // loads the shared math (globalThis.KBlockX)
const X = globalThis.KBlockX;
const A = "1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", B = "1BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB", C = "1CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC";
const T0 = Date.UTC(2026, 11, 7, 12);
// pick-status.js's rule, copied as the Hub tests read it: r = floor((h + 100) / 1200) + 1.
const planRound = (h) => Math.floor((h + 100) / 1200) + 1;

test("cardRound: the soonest open round, the same as pick-status.js PLAN.blockx away from the lock", () => {
  for (const h of [41605745, 1200 * 34671, 1200 * 34671 + 1, 1200 * 34671 + 1050]) {
    const c = X.cardRound(h, T0, T0);
    assert.equal(c.round, planRound(h), `h=${h}`);
    assert.equal(c.game, 12);
    assert.equal(c.target, c.round * 1200);
    assert.equal(c.lockHeight, c.target - 100);
    assert.equal(c.locksAtMs, T0 + (c.lockHeight - h) * 3000);
  }
});

test("cardRound: in the last minute before the lock it moves to the next round (the page's 20-block margin)", () => {
  const r = 34672, lock = r * 1200 - 100;
  assert.equal(X.cardRound(lock - 21, T0, T0).round, r);
  assert.equal(X.cardRound(lock - 20, T0, T0).round, r + 1);   // ≤ 1 minute left: never offer it
  // time since the head counts at ~3 s a block
  assert.equal(X.cardRound(lock - 41, T0, T0 + 21 * 3000).round, r + 1);
  assert.equal(X.cardRound(lock - 41, T0, T0 + 20 * 3000).round, r);
});

test("cardRound: kinds use games 18 / 19 with the same rounds once Within is open; bad input gives null or throws", () => {
  const h = 41605745, from = 1200 * 34000;   // a start block well before h: every offered round is open
  assert.equal(X.cardRound(h, T0, T0, 5, { withinFrom: from }).game, 18);
  assert.equal(X.cardRound(h, T0, T0, 10, { withinFrom: from }).game, 19);
  assert.equal(X.cardRound(h, T0, T0, 5, { withinFrom: from }).round, X.cardRound(h, T0, T0).round);
  assert.equal("shadow" in X.cardRound(h, T0, T0), false);   // exact rounds carry no shadow flag
  assert.throws(() => X.cardRound(h, T0, T0, 7));
  assert.equal(X.cardRound(0, T0, T0), null);
  assert.equal(X.cardRound(NaN, T0, T0), null);
  assert.equal(X.cardRound(h, NaN, T0), null);
});

test("R-386-1: Within rounds follow the page's withinOpen / withinShadow (blockx/index.json withinFrom / withinCount)", () => {
  const h = 41605745, first = X.cardRound(h, T0, T0).round;
  // not open yet (no withinFrom): nothing, as the page shows no Within tab
  for (const o of [undefined, {}, { withinFrom: null }, { withinFrom: 0 }, { withinFrom: "41700000" }]) assert.equal(X.cardRound(h, T0, T0, 5, o), null);
  // a start block after the soonest round: the soonest round at or after it
  const from = (first + 2) * 1200;
  assert.equal(X.cardRound(h, T0, T0, 5, { withinFrom: from }).round, first + 2);
  assert.equal(X.cardRound(h, T0, T0, 10, { withinFrom: from + 1 }).round, first + 3);
  // a start block beyond the 12-hour window: nothing yet
  assert.equal(X.cardRound(h, T0, T0, 5, { withinFrom: (first + 20) * 1200 }), null);
  // shadow: no count week = shadow; the round's week before it = shadow; at or after it = counted
  const r = X.cardRound(h, T0, T0, 5, { withinFrom: from });
  const wk = X.weekOf(T0 + (r.target - h) * 3000);
  assert.equal(r.shadow, true);
  assert.equal(X.cardRound(h, T0, T0, 5, { withinFrom: from, withinCount: wk + 1 }).shadow, true);
  assert.equal(X.cardRound(h, T0, T0, 5, { withinFrom: from, withinCount: wk }).shadow, false);
  // the page's own rules, pinned so the two can't drift apart
  const page = fs.readFileSync(path.join(APP, "web/blockx.js"), "utf8");
  assert.match(page, /const withinOpen = \(r\) => G\.GAME_ID === X\.MAINNET_HOURLY\.id && withinIdx\.from !== null && G\.target\(r\) >= withinIdx\.from;/);
  assert.match(page, /const withinShadow = \(r\) => withinIdx\.count === null \|\| M\.weekOf\(about\(G\.target\(r\)\)\) < withinIdx\.count;/);
});

test("cardChoices: biggest VHP first, top n, points words from multiplier (no '×')", () => {
  const card = { at: T0, field: [{ a: B, vhp: 100 }, { a: A, vhp: 400 }], paddock: [{ a: C, vhp: 50 }] };
  const names = { [A]: "Alpha", [B]: "Bravo", [C]: "Charlie" };
  const got = X.cardChoices(card, 6, { nameOf: (a) => names[a], t: T0 });
  assert.deepEqual(got.map((x) => x.value), [A, B, C]);
  assert.deepEqual(got.map((x) => x.text), ["Alpha · 1.00 points", "Bravo · 4.00 points", "Charlie · 5.00 points"]);
  for (const x of got) assert.equal(x.text.includes(`${X.multiplier(card, x.value, T0).toFixed(2)} points`), true);
  for (const x of got) assert.doesNotMatch(x.text, /×|multiplier/);
  assert.equal(X.cardChoices(card, 2, { nameOf: (a) => names[a] }).length, 2);
  assert.deepEqual(X.cardChoices(card, 6, { nameOf: (a) => names[a], kind: 5 }).map((x) => x.text), ["Alpha · within 5", "Bravo · within 5", "Charlie · within 5"]);
  assert.deepEqual(X.cardChoices(null), []);
  assert.deepEqual(X.cardChoices({ at: T0, field: [] }), []);
  assert.equal(X.cardChoices(card, 1)[0].text, "1AAAA…AAAA · 1.00 points");   // no names loaded: a short address
});

test("pickArgs: exactly the op blockx.js signs; refuses bad input", () => {
  assert.deepEqual(X.pickArgs(34672, A), { game: 12, round: "34672", producers: [A], number: "0" });
  assert.equal(X.pickArgs(34672, A, 10).game, 19);
  assert.throws(() => X.pickArgs(0, A));
  assert.throws(() => X.pickArgs(1.5, A));
  assert.throws(() => X.pickArgs(5, "not-an-address"));
  // blockx.js still signs the same shape (keys and number "0"), so the card and the page send the same op
  const page = fs.readFileSync(path.join(APP, "web/blockx.js"), "utf8");
  assert.match(page, /functions\.pick\(\{ player: who, game: pickGame\(\), round: String\(r\), producers: \[producer\], number: "0" \}/);
  assert.match(page, /const WITHIN_GAME = \{ 5: 18, 10: 19 \}/);
  const status = fs.readFileSync(path.join(APP, "web/pick-status.js"), "utf8");
  assert.match(status, /const r = Math\.floor\(\(h \+ 100\) \/ 1200\) \+ 1, lockH = r \* 1200 - 100;/);
});
