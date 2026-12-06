// Task #23 (Vault ruling, Combo F1 gap 2, 4 Dec): one pick carrying k legs (a Combo card) on the player's own Mana asks for
// max(1, 0.9 + 0.25·k + 0.5) Mana, capped at rcLimitOther: 2/5/10 legs ask 1.9/2.65/3.9. Too little: a plain sentence, nothing sent.
// Single picks, batches and the sponsored path are unchanged.
// Run: node --test tests/audit/site.combo-legs-mana-23.test.mjs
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


const card = (w) => w.picks(1);   // one op; the legs count comes in opts.legs (send-picks.js)
const lastLimit = (w) => w.log.built.at(-1).rcLimit;

test("#23: a 2/5/10-leg card on own Mana asks 1.9/2.65/3.9 Mana", async () => {
  for (const [legs, want] of [[2, "190000000"], [5, "265000000"], [10, "390000000"]]) {
    const w = world({ own: 2000000000n, ok: false });   // the sponsor says no; 20 Mana of their own
    await w.ctx.sendKondor("Combo card", card(w), { legs });
    assert.equal(lastLimit(w), want, `${legs} legs`);
    assert.equal(w.log.built.at(-1).payer, PLAYER);
    assert.deepEqual(w.log.sent, [1]);
  }
});

test("#23: a wallet with 2 Mana and a 10-leg card gets the plain sentence and nothing is sent", async () => {
  const w = world({ own: 200000000n, ok: false });
  await assert.rejects(w.ctx.sendKondor("Combo card", card(w), { legs: 10 }), (e) => e.lowOwnMana === true && /too low to send this 10-leg card/.test(e.message) && /Nothing was sent/.test(e.message) && !/insufficient rc/i.test(e.message));
  assert.deepEqual(w.log.sent, []);
  assert.deepEqual(w.log.built, [], "nothing was even built");
});

test("#23: a plain single pick still asks 1 Mana (no legs, 1 leg, or a bad count)", async () => {
  for (const legs of [undefined, 1, 0, 11, 2.5, "5"]) {
    const w = world({ own: 2000000000n, ok: false });
    await w.ctx.sendKondor("Pick", card(w), legs === undefined ? {} : { legs });
    assert.equal(lastLimit(w), "100000000", `legs ${legs}`);
  }
});

test("#23: the cap is the sponsor's rcLimitOther; a batch is unchanged; a sponsored card is unchanged", async () => {
  const w = world({ own: 2000000000n, ok: false });
  w.ctx.W.sponsor.rcLimitOther = "300000000";
  await w.ctx.sendKondor("Combo card", card(w), { legs: 10 });
  assert.equal(lastLimit(w), "300000000", "capped at rcLimitOther");
  const b = world({ own: 2000000000n, ok: false });
  await b.ctx.sendBatch("Send", b.picks(10));
  assert.equal(b.log.built.at(-1).rcLimit, "390000000", "batch estimate as before");
  const s = world({ own: 0n, ok: true });
  await s.ctx.sendKondor("Combo card", card(s), { legs: 10 });
  assert.equal(s.log.built.at(-1).payer, SPONSOR, "sponsored path untouched");
  assert.equal(s.log.built.at(-1).rcLimit, "100000000");
});

test("#23: send-picks.js passes the leg count only for a card; combo.js sets it", async () => {
  const SP = await import("../../web/js/lib/send-picks.js");
  const calls = [];
  const W = { kind: "kondor", send: async (...a) => { calls.push(a); return "id"; }, sendBatch: async () => ({ id: "b", sent: 0, dropped: 0 }) };
  const op = { call_contract: { contract_id: PICKS, entry_point: 0x8ce33c6c, args: "x" } };
  await SP.send(W, SP.plan([{ key: "c", label: "Card", op, legs: 5, existing: null, wanted: [1, 2, 3, 4, 5], open: true }]), {});
  assert.deepEqual(calls[0][2], { legs: 5 });
  calls.length = 0;
  await SP.send(W, SP.plan([{ key: "p", label: "Pick", op, existing: null, wanted: ["a"], open: true }]), {});
  assert.equal(calls[0].length, 2, "a plain pick: the same two arguments as before");
  calls.length = 0;
  await SP.send(W, SP.plan([{ key: "c", label: "Card", op, legs: 3, existing: [1, 2], wanted: [1, 2, 3], open: true }]), {});
  assert.deepEqual(calls[0][2], { noSponsor: true, legs: 3 }, "a changed card: own Mana, sized to its legs");
  assert.match(fs.readFileSync("web/combo.js", "utf8"), /SP\.plan\(\[\{ key, label, op: operation, legs: sorted\.length,/);
});
