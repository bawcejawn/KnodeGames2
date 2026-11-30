// M-890 (A): the page's node wrapper (app.js gentle): a transaction send never waits behind page reads, and a read that
// gets no answer is dropped and tried again, so one stuck request cannot block the line.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const src = fs.readFileSync(new URL("../../web/app.js", import.meta.url), "utf8");
const body = src.slice(src.indexOf("  function gentle(provider) {"), src.indexOf("  async function read(method"));
const gentle = new Function(`${body}; return gentle;`)();

// Timers are shortened (15 s becomes 5 ms) so the test ends fast; the real limit is checked in the source below.
const realSet = globalThis.setTimeout;
const fast = () => { globalThis.setTimeout = (f, ms, ...a) => realSet(f, Math.min(ms, 5), ...a); };
const slow = () => { globalThis.setTimeout = realSet; };

test("a send goes out at once even when reads are stuck in line", async () => {
  fast();
  const sent = [];
  const never = new Promise(() => {});
  const p = gentle({ call: (m) => { if (m === "chain.submit_transaction") { sent.push(m); return Promise.resolve({ ok: 1 }); } return never; } });
  for (let i = 0; i < 6; i++) p.call("chain.get_account_rc", { i }).catch(() => {});
  const r = await Promise.race([p.call("chain.submit_transaction", {}), new Promise((res) => setTimeout(() => res("late"), 500))]);
  assert.deepEqual(r, { ok: 1 });
  assert.deepEqual(sent, ["chain.submit_transaction"]);
  await new Promise((res) => realSet(res, 200));
  slow();
});

test("a send is never resent after a network failure", async () => {
  let n = 0;
  const p = gentle({ call: async () => { n++; throw new TypeError("Failed to fetch"); } });
  await assert.rejects(p.call("chain.submit_transaction", {}));
  assert.equal(n, 1);
});

test("a read with no answer is dropped after the time limit and tried again", async () => {
  assert.match(body, /const READ_MS = 15000;/);
  assert.match(body, /\|timeout\//);
  let n = 0;
  fast();
  try {
    const p = gentle({ call: (m) => { n++; return n === 1 ? new Promise(() => {}) : Promise.resolve({ ok: n }); } });
    assert.deepEqual(await p.call("chain.get_account_rc", {}), { ok: 2 });
  } finally { slow(); }
});
