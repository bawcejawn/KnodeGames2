// The pick basket (D-1094 / D-1095): web/js/lib/pick-basket.js. Run: node --test tests/audit/pick-basket.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as B from "../../web/js/lib/pick-basket.js";
import { hasBannedWords } from "../../web/js/lib/daily-card-math.js";

const NOW = Date.UTC(2026, 11, 2, 5, 0);
const pick = (n, choice = "1", lockMin = 60, game = 16) => ({ key: `${game}:${n}`, game, round: String(n), choice, locksAt: NOW + lockMin * 60000, label: `Game ${n}`, shown: choice === "1" ? "More" : "Fewer" });
const A = "1KVazyq4LZmX3N9wHbyyq4ES4qHU7HgqVp", B2 = "1LMV8EcRFLFGRMFSC7rKw3eQ3PSzLRRFmd";

test("choose adds, flips and removes; one pick per round; never more than 10", () => {
  let r = B.choose([], pick(1));
  assert.equal(r.did, "added");
  r = B.choose(r.picks, pick(1, "2"));
  assert.equal(r.did, "flipped");
  assert.equal(r.picks[0].choice, "2");
  r = B.choose(r.picks, pick(1, "2"));
  assert.equal(r.did, "removed");
  assert.equal(r.picks.length, 0);
  let list = [];
  for (let i = 0; i < 10; i++) list = B.choose(list, pick(i)).picks;
  assert.equal(list.length, 10);
  assert.ok(B.isFull(list));
  const over = B.choose(list, pick(99));
  assert.equal(over.did, "full");
  assert.equal(over.picks.length, 10);
  assert.equal(B.choose(list, pick(3, "2")).did, "flipped", "a full basket can still flip a pick");
});

test("a locked pick is dropped before a send, with a note; it is never sent", () => {
  const list = [pick(1, "1", 30), pick(2, "1", 0.5), pick(3, "2", -5)];
  const { picks, dropped } = B.dropLocked(list, NOW);
  assert.deepEqual(picks.map((p) => p.key), ["16:1"]);
  assert.deepEqual(dropped.map((p) => p.key), ["16:2", "16:3"]);
  const fmt = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET";
  assert.equal(B.lockedLine(dropped[1], fmt), "Game 3: locked at 11:55 PM ET, not sent.");
});

test("one send takes up to 10 picks, sponsored or not (Vault 2 Dec: no 7-per-send limit); nothing is lost if a send fails", () => {
  let list = [];
  for (let i = 0; i < 10; i++) list = B.choose(list, pick(i)).picks;
  assert.equal(B.MAX_SPONSORED, 10);
  assert.deepEqual(B.batches(list, true).map((b) => b.length), [10]);
  assert.deepEqual(B.batches(list, false).map((b) => b.length), [10]);
  const first = list.slice(0, 7).map((p) => p.key);
  const left = B.afterSend(list, first);              // only 7 confirmed: the other 3 stay
  assert.equal(left.length, 3);
  assert.equal(B.splitLine([7, 3]), "This goes as 2 sends (7 + 3 picks). Each one says what went in.");
  assert.equal(B.splitLine([4]), "");
});

test("saved per wallet: a broken or foreign entry reads as empty; two wallets never share a basket", () => {
  assert.notEqual(B.basketKey(A), B.basketKey(B2));
  assert.equal(B.basketKey("nope"), null);
  for (const x of ["", "{", "null", '{"v":2,"picks":[]}', '{"v":1,"picks":"x"}']) assert.deepEqual(B.parse(x), [], x);
  const junk = { v: 1, picks: [pick(1), { key: "x" }, pick(1, "2"), { ...pick(2), game: -1 }, pick(3)] };
  assert.deepEqual(B.parse(junk).map((p) => p.key), ["16:1", "16:3"], "bad rows dropped, the first of a duplicate kept");
  const many = { v: 1, picks: Array.from({ length: 14 }, (_, i) => pick(i)) };
  assert.equal(B.parse(many).length, 10);
  assert.deepEqual(B.parse(B.serialize([pick(1), pick(2)])).map((p) => p.key), ["16:1", "16:2"]);
});

test("words: Send button count, full screen, waiting line, Mana line; no betting words", () => {
  assert.equal(B.sendButton(0), "Send my picks");
  assert.equal(B.sendButton(3), "Send my picks (3 of 10)");
  assert.equal(B.fullScreen(), "Your 10 picks are ready. Send them before you pick more.");
  assert.equal(B.waitingLine(1), "1 pick is waiting to send.");
  assert.equal(B.waitingLine(4), "4 picks are waiting to send.");
  assert.equal(B.manaLine(390000000n, 28n, 40n), "This send: about 3.9 Mana · Knode's Mana sponsor pays · 28 of 40 free Mana left");
  assert.equal(B.manaLine(440000000n, null, null, "own", "31"), "This send: about 4.4 Mana · your own Mana pays (you have about 31)");
  assert.equal(B.manaLine(440000000n, 28n, 40n, "vault"), "This send: about 4.4 Mana · KOIN Vault decides how the Mana is paid (Knode's Mana sponsor isn't used)");
  assert.equal(B.manaLine(null, null, null), "Knode's Mana sponsor pays");
  for (const t of [B.fullScreen(), B.waitingLine(2), B.splitLine([7, 3]), B.manaLine(390000000n, 1n, 40n)]) assert.equal(hasBannedWords(t), false);
});

test("rule 16: who pays, as web/wallet.js decides (vault decides; Kondor with selfPayMin or more pays its own; else the sponsor while free Mana lasts)", () => {
  const MIN = 2500000000n;
  assert.equal(B.payerOf({ kind: "vault", ownRc: 0n, selfPayMin: MIN, freeLeft: 10n }), "vault");
  assert.equal(B.payerOf({ kind: "kondor", ownRc: MIN, selfPayMin: MIN, freeLeft: 10n }), "own");
  assert.equal(B.payerOf({ kind: "kondor", ownRc: MIN - 1n, selfPayMin: MIN, freeLeft: 10n }), "sponsor");
  assert.equal(B.payerOf({ kind: "kondor", ownRc: 5n, selfPayMin: MIN, freeLeft: 0n }), "own");
  assert.equal(B.payerOf({ kind: "kondor", ownRc: null, selfPayMin: MIN, freeLeft: null }), "sponsor");
  assert.equal(B.payerOf({ kind: "guest", ownRc: MIN * 9n, selfPayMin: MIN, freeLeft: 0n }), "sponsor");   // a guest only ever names the sponsor
  assert.deepEqual(B.batches(Array.from({ length: 10 }, (_, i) => ({ key: `16:${i}`, game: 16, round: String(i), choice: "1", locksAt: 9e15 })), false).map((g) => g.length), [10]);
});

test("PR C: the old basket moves once into card-flow's kg-basket:daily-card:<wallet>, nothing lost, no duplicates, at most 10", async () => {
  const fs = await import("node:fs"), vm = await import("node:vm");
  const box = { window: undefined, module: { exports: {} } };
  vm.runInNewContext(fs.readFileSync("web/card-flow.js", "utf8"), box);   // card-flow.js is a classic script with module.exports
  const CF = box.module.exports;
  let old = [];
  for (let i = 0; i < 3; i++) old = B.choose(old, pick(i)).picks;
  assert.equal(B.flowKey("1Abc"), "kg-basket:daily-card:1Abc");
  const moved = B.toFlow(old, [{ id: old[0].key, value: "2", label: "x", at: 5 }, { id: "other", value: "1", label: "y", at: 6 }]);
  assert.deepEqual(moved.map((p) => p.id), [...old.map((p) => p.key), "other"]);
  assert.equal(moved[0].value, old[0].choice);
  assert.equal(moved[0].card.round, old[0].round);
  assert.deepEqual(JSON.parse(JSON.stringify(CF.readBasket(JSON.stringify(moved), 10).map((p) => p.id))), moved.map((p) => p.id), "card-flow reads the moved basket as is");
  let ten = [];
  for (let i = 0; i < 10; i++) ten = B.choose(ten, pick(i)).picks;
  assert.equal(B.toFlow(ten, [{ id: "extra", value: "1", label: "z", at: 1 }]).length, 10);
  assert.deepEqual(B.toFlow("not json"), []);
});
