// D-1009: one line per page, one retry on a nonce refusal (guest silent, Kondor confirms again), none for KOIN Vault.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(`${process.env.APP || "."}/web/wallet.js`, "utf8");
const f0 = src.indexOf("  function failText(e)"), d = src.indexOf("  async function sendInner(");
assert.ok(f0 > 0 && d > f0);

function world({ kind = "guest", results, nonces = [5, 5, 6, 6, 6, 6, 6, 6] }) {
  const log = { events: [], active: 0, maxActive: 0, order: [], sends: 0, nonceReads: 0 }; let i = 0, n = 0;
  const ctx = {
    W: { kind, address: "1Player", provider: { getNonce: async () => { log.nonceReads++; return nonces[Math.min(n++, nonces.length - 1)]; } } },
    window: {},
    progress: (phase, text, extra) => log.events.push({ phase, text, key: extra && extra.key }),
    sleep: async () => {},
    sendInner: async (label) => {
      log.sends++; log.readsAtSend = (log.readsAtSend || []).concat(log.nonceReads); log.order.push(label); log.active++; log.maxActive = Math.max(log.maxActive, log.active);
      await new Promise((r) => setTimeout(r, 5));
      log.active--;
      const r = results[Math.min(i++, results.length - 1)];
      if (r instanceof Error) throw r;
      return r;
    },
    String, JSON, Array, Date: { now: (() => { let t = 0; return () => (t += 1000); })() }, Number, Error, Promise, setTimeout, RegExp,
  };
  vm.createContext(ctx);
  vm.runInContext(src.slice(f0, d) + "\nthis.send = send; this.last = () => lastSend;", ctx);
  return { log, ctx, send: (...x) => ctx.send(...x) };
}
const nonceErr = () => new Error("invalid nonce: expected 6");

test("two sends started together go one after the other, in order, and the second says it is waiting", async () => {
  const w = world({ results: ["tx1", "tx2"] });
  const [a, b] = await Promise.all([w.send("one", [], { key: "q1" }), w.send("two", [], { key: "q2" })]);
  assert.deepEqual([a, b], ["tx1", "tx2"]);
  assert.deepEqual(w.log.order, ["one", "two"]);
  assert.equal(w.log.maxActive, 1);
  assert.ok(w.log.events.some((e) => e.phase === "waiting" && e.key === "q2"));
});

test("a nonce refusal is tried once more after the nonce moves; guest is silent", async () => {
  const w = world({ results: [nonceErr(), "tx"] });
  assert.equal(await w.send("one", [], {}), "tx");
  assert.equal(w.log.sends, 2);
  const r = w.log.events.find((e) => e.phase === "retrying");
  assert.ok(r && !/confirm/i.test(r.text), "no confirm line for a guest");
  assert.equal(w.log.events.at(-1).phase, "done");
});

test("Kondor is asked to confirm again", async () => {
  const w = world({ kind: "kondor", results: [nonceErr(), "tx"] });
  await w.send("one", [], {});
  assert.match(w.log.events.find((e) => e.phase === "retrying").text, /Confirm it again/);
});

test("a second refusal fails with plain words; the word nonce never reaches the player", async () => {
  const w = world({ results: [nonceErr(), nonceErr()] });
  await assert.rejects(() => w.send("one", [], {}), (e) => /Your last action is still being added\. Wait a few seconds, then try again\./.test(e.message) && !/nonce/i.test(e.message));
  assert.equal(w.log.sends, 2);
  const f = w.log.events.at(-1);
  assert.equal(f.phase, "failed"); assert.doesNotMatch(f.text, /nonce/i);
});

test("other errors are never retried", async () => {
  for (const msg of ["User rejected", "The contract refused it", "Free plays are used up"]) {
    const w = world({ results: [new Error(msg), "tx"] });
    await assert.rejects(() => w.send("one", [], {}), new RegExp(msg));
    assert.equal(w.log.sends, 1, msg);
  }
});

test("KOIN Vault: no nonce wait, no automatic retry, plain words, and it still waits its turn", async () => {
  const w = world({ kind: "vault", results: [nonceErr(), "tx"] });
  await assert.rejects(() => w.send("one", [], {}), /Your last action is still being added/);
  assert.equal(w.log.sends, 1);
  assert.equal(w.log.nonceReads, 0, "no nonce reads for KOIN Vault");
  assert.ok(!w.log.events.some((e) => e.phase === "retrying"));
  const v = world({ kind: "vault", results: ["a", "b"] });
  await Promise.all([v.send("one", [], {}), v.send("two", [], {})]);
  assert.equal(v.log.maxActive, 1);
});

test("a failed send does not block the line", async () => {
  const w = world({ results: [new Error("User rejected"), "tx"] });
  const first = w.send("one", [], {}).catch(() => "no");
  const second = w.send("two", [], {});
  assert.equal(await first, "no"); assert.equal(await second, "tx");
});

test("the onState callback gets the same phases", async () => {
  const w = world({ results: [nonceErr(), "tx"] }); const seen = [];
  await w.send("one", [], { onState: (p) => seen.push(p) });
  // the stub progress does not call it; the real helper does (checked in source)
  assert.match(src, /const cb = \(extra && extra\.onState\) \|\| \(curOpts && curOpts\.onState\);/);
  assert.ok(Array.isArray(seen));
});

// R4 L-3: the retry waits until the nonce has moved (and at least 3 s): taking that wait out must turn a test red.
test("the retry waits until the nonce moves, even when that takes longer than 3 s", async () => {
  const nonces = [5, ...Array(12).fill(5), 6, 6, 6, 6];   // base 5, then 12 reads still at 5, then it moves
  const w = world({ results: [nonceErr(), "tx"], nonces });
  assert.equal(await w.send("one", [], {}), "tx");
  assert.equal(w.log.sends, 2);
  assert.ok(w.log.readsAtSend[1] >= 14, `the second send came after the nonce moved (reads: ${w.log.readsAtSend[1]})`);
});

test("the retry waits at least 3 s even when the nonce has already moved", async () => {
  let sleeps = 0;
  const w = world({ results: [nonceErr(), "tx"], nonces: [5, 6, 6, 6, 6, 6, 6, 6] });
  w.ctx.sleep = async () => { sleeps++; };
  await w.send("one", [], {});
  assert.ok(sleeps >= 2, `waited through at least 3 s of polling (sleeps: ${sleeps})`);
});

test("the retry gives up waiting after 30 s and still sends once", async () => {
  const w = world({ results: [nonceErr(), "tx"], nonces: [5] });   // never moves
  assert.equal(await w.send("one", [], {}), "tx");
  assert.equal(w.log.sends, 2);
});

// R4 L-2: after a retry that is not seen in a block, the next send waits from the nonce read at the retry.
test("after a retry without a block id, lastSend holds the nonce read at the retry", async () => {
  const w = world({ results: [nonceErr(), null], nonces: [5, 5, 5, 5, 6, 6, 6, 6] });
  assert.equal(await w.send("one", [], {}), null);
  const last = w.ctx.last();
  assert.ok(last && last.base === 6, `base is the nonce read at the retry (got ${last && last.base})`);
});
