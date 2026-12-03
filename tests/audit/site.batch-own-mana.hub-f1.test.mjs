// Hub F1 (owner fix list, 2 Dec): "Send my 6/10 picks" failed with "insufficient rc". The player's own-Mana fallback asked for a flat
// 1 Mana, but a batch burns about 3 to 4. Now: a batch on own Mana asks for its estimate; a wallet that can't cover it is told
// before signing; a sponsored batch goes 7 + 3; a raw "insufficient rc" is never shown; a failure says which picks went in.
// Run: node --test tests/audit/site.batch-own-mana.hub-f1.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { utils } from "koilib";

const wallet = fs.readFileSync("web/wallet.js", "utf8");
const PLAYER = "1JEG83vHFKLwt3dnDqjuX9s5Zc56U4bQet", SPONSOR = "1AZsVFFrvKFhhxLq2jKHUUesdm2zbCcbXW";
const PICKS = "1LmgqBGctL9F2YkyjTXgieTXwnYHh8Y6Pm";
const s0 = wallet.indexOf("  async function sendKondor("), s1 = wallet.indexOf("  async function sendVault(");
assert.ok(s0 > 0 && s1 > s0);
const BATCH = { fixed: "90000000", margin: "50000000", perOp: { [`${PICKS}:8ce33c6c`]: "25000000" } };   // 0.9 + 0.25 each + 0.5

function world({ own = 0n, ok = true, selfPayMin, failSend = null } = {}) {
  const log = { built: [], sent: [], status: [] };
  class Transaction {
    constructor(c) { this.transaction = { header: { payer: c.options?.payer, payee: c.options?.payee, rc_limit: c.options?.rcLimit }, operations: [] }; log.built.push({ payer: c.options?.payer, rcLimit: c.options?.rcLimit }); }
    async pushOperation(op) { this.transaction.operations.push(op); }
    async prepare() { this.transaction.id = "0x1220" + "ab".repeat(32); }
    async sign() { if (!this.transaction.id) await this.prepare(); return { ...this.transaction, signatures: ["sig"] }; }
    async send() { if (failSend && log.sent.length + 1 >= failSend) throw new Error("transaction reverted: insufficient rc"); log.sent.push(this.transaction.operations.length); return {}; }
  }
  const reply = ok ? new Uint8Array([0x08, 0x01]) : new Uint8Array([0x12, 4, ...Buffer.from("used")]);
  const provider = { wait: async () => {}, getAccountRc: async () => String(own), readContract: async () => ({ result: utils.encodeBase64url(reply) }) };
  const sp = { address: SPONSOR, covers: [PICKS], picks: PICKS, rcLimit: "100000000", rcLimitOther: "450000000", batch: BATCH, ...(selfPayMin ? { selfPayMin } : {}) };
  const ctx = {
    W: { kind: "kondor", address: PLAYER, provider, payer: "sponsor", sponsor: sp },
    lib: { Transaction, utils }, window: { kondor: { getSigner: () => ({}) } }, JSON, Number, BigInt, Uint8Array, Promise, setTimeout, withTimeout: (p) => p, String, Array, Error, Object,
    ANSWER: 1, PICK: 0x8ce33c6c, progress: (_p, m) => log.status.push(m),
  };
  vm.createContext(ctx);
  vm.runInContext(wallet.slice(s0, s1) + "\nthis.sendKondor = sendKondor; this.sendBatch = sendBatch; this.planBatch = planBatch; this.plainSendError = plainSendError;", ctx);
  ctx.send = async (label, ops, opts) => ctx.sendKondor(label, ops, opts);
  const picks = (n) => Array.from({ length: n }, (_, i) => ({ call_contract: { contract_id: PICKS, entry_point: 0x8ce33c6c, args: String(i) } }));
  return { log, ctx, picks };
}

test("F1: 10 picks on the player's own Mana ask for the estimate (3.9 Mana), not 1 Mana", async () => {
  const w = world({ own: 2000000000n, ok: false });   // sponsor says no; 20 Mana of their own
  const r = await w.ctx.sendBatch("Send", w.picks(10));
  assert.equal(r.payer, "own");
  assert.equal(r.sends, 1);
  assert.equal(w.log.built.at(-1).payer, PLAYER);
  assert.equal(w.log.built.at(-1).rcLimit, String(90000000 + 10 * 25000000 + 50000000));
});

test("F1: own Mana too low for the batch is said before signing, in plain words, and nothing is sent", async () => {
  const w = world({ own: 100000000n, ok: false });   // 1 Mana
  await assert.rejects(() => w.ctx.sendBatch("Send", w.picks(6)), (e) => /too low to send 6 picks/.test(e.message) && /still here/.test(e.message) && !/insufficient rc/.test(e.message));
  assert.equal(w.log.sent.length, 0);
});

test("F1: a sponsored batch of 10 goes in one send (the sponsor takes 1 to 10 operations, Vault 2 Dec)", async () => {
  const w = world({ own: 0n, ok: true });
  const r = await w.ctx.sendBatch("Send", w.picks(10));
  assert.equal(r.payer, "sponsor");
  assert.deepEqual(w.log.sent, [10]);
});

test("F1: 25 Mana of their own sends all 10 in one go on their own Mana", async () => {
  const w = world({ own: 2500000000n, ok: true, selfPayMin: "2500000000" });
  const r = await w.ctx.sendBatch("Send", w.picks(10));
  assert.equal(r.payer, "own");
  assert.deepEqual(w.log.sent, [10]);
});

test("F1: a raw insufficient-rc revert becomes a plain sentence; after a partial send it never says Nothing was sent (RL4 C-1, RL7 L-1)", async () => {
  const w = world({ own: 0n, ok: true, failSend: 2 });
  const lone = { call_contract: { contract_id: PICKS, entry_point: 0x1, args: "x" } };   // no measured Mana row: goes alone, second
  await assert.rejects(() => w.ctx.sendBatch("Send", [...w.picks(9), lone]), (e) => {
    assert.doesNotMatch(e.message, /insufficient rc|Nothing was sent/);
    assert.match(e.message, /^The first 9 picks went in\. The other 1 did not/);
    assert.equal(e.sentOps.length, 9);
    return true;
  });
});

test("F1: every send (a Combo card, one pick) goes through plainSendError, so a raw insufficient rc never shows", () => {
  const sendFn = wallet.slice(wallet.indexOf("  async function sendInner(label, ops, opts = {})"), s0);
  assert.match(sendFn, /catch \(e\) \{ throw plainSendError\(e\); \}/);
  const w = world();
  const e = w.ctx.plainSendError(new Error("transaction reverted: insufficient rc"));
  assert.match(e.message, /more Mana than the paying wallet had/);
  assert.doesNotMatch(e.message, /insufficient rc/);
});

test("F1: planBatch tells who pays and the estimate before Send, and never sends", async () => {
  const free = world({ own: 0n, ok: true });
  const p = await free.ctx.planBatch(free.picks(10));
  assert.equal(p.payer, "sponsor");
  assert.match(p.line, /^Free Mana pays for this \(about 3\.9 Mana\)\./);
  const own = world({ own: 2000000000n, ok: false });
  const q = await own.ctx.planBatch(own.picks(10));
  assert.match(q.line, /Your own Mana pays for this.*about 3\.9 Mana.*You have 20\.0/);
  const low = world({ own: 100000000n, ok: false });
  const r = await low.ctx.planBatch(low.picks(6));
  assert.equal(r.enough, false);
  assert.match(r.line, /too low/);
  assert.equal(free.log.sent.length + own.log.sent.length + low.log.sent.length, 0);
});
