// M-903 W2: sends do not collide (the next send waits for the nonce to move) and the sponsor check is asked twice before it fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(`${process.env.APP || "."}/web/wallet.js`, "utf8");
const f0 = src.indexOf("  function failText(e)"), a = src.indexOf("  let lastSend = null;"), b = src.indexOf("  /** M-903 W1: every send ends");
assert.ok(a > 0);
const c = src.indexOf("  async function sendOne(label", b), d = src.indexOf("  async function sendInner(");
assert.ok(c > b && d > c);

function world({ nonces, kind = "kondor", sentId = null }) {
  const log = { sends: 0, slept: 0, reads: 0 }; let i = 0;
  const ctx = {
    W: { kind, address: "1Player", provider: { getNonce: async () => { log.reads++; const n = nonces[Math.min(i++, nonces.length - 1)]; if (n === "err") throw new Error("down"); return n; } } },
    progress: () => {}, sleep: async () => { log.slept++; },
    sendInner: async () => { log.sends++; return sentId; },
    String, JSON, Array, Date: { now: (() => { let t = 0; return () => (t += 1000); })() }, Number, Error,
  };
  vm.createContext(ctx);
  vm.runInContext(src.slice(f0, d) + "\nthis.send = send;", ctx);
  return { log, send: (...x) => ctx.send(...x) };
}

test("a send not yet seen in a block makes the next one wait until the nonce moves", async () => {
  // reads: base 5 (send 1), then 5, 5, 6 while waiting for send 2, then base 6.
  const w = world({ nonces: [5, 5, 5, 6, 6] });
  await w.send("one", [], {});
  await w.send("two", [], {});
  assert.equal(w.log.sends, 2);
  assert.ok(w.log.slept >= 2, "it waited");
});

test("it gives up with a plain message if the nonce never moves; nothing is sent", async () => {
  const w = world({ nonces: [5] });
  await w.send("one", [], {});
  await assert.rejects(() => w.send("two", [], {}), /still being added to the chain.*Nothing was sent/);
  assert.equal(w.log.sends, 1);
});

test("a send seen in a block, KOIN Vault, and a node that cannot say are never held up", async () => {
  const seen = world({ nonces: [5], sentId: "0xabc" });
  await seen.send("one", [], {}); await seen.send("two", [], {});
  assert.equal(seen.log.sends, 2); assert.equal(seen.log.slept, 0);
  const vault = world({ nonces: [5], kind: "vault" });
  await vault.send("one", [], {}); await vault.send("two", [], {});
  assert.equal(vault.log.sends, 2); assert.equal(vault.log.reads, 0);
  const down = world({ nonces: ["err"] });
  await down.send("one", [], {}); await down.send("two", [], {});
  assert.equal(down.log.sends, 2);
});

test("the sponsor check is asked once more before it counts as failed", () => {
  assert.match(src, /const ask = \(\) => withTimeout\(W\.provider\.readContract\(/);
  assert.match(src, /try \{ r = await ask\(\); \} catch \{ r = await ask\(\); \}/);
});
