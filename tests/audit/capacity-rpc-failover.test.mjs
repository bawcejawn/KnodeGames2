// M-1051 (owner-approved Mon 30 Nov): koinos.armana.io refuses many reads from the live site (CORS-blocked rate-limit
// replies). data-source.js (loaded first on every page, before koilib, whose browser build calls the global fetch at
// call time) asks the other public node, api.koinosblocks.com, once for a chain READ that fails, and leaves the failed
// node alone for 60 s. A send is never resent. Every page that reads Armana must allow koinosblocks in its CSP.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const SRC = fs.readFileSync("web/data-source.js", "utf8");
const A = "https://koinos.armana.io", K = "https://api.koinosblocks.com";
const resp = (status) => ({ ok: status >= 200 && status < 300, status, json: async () => ({ result: {} }) });
const read = (m = "chain.get_head_info") => ({ method: "POST", body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: m, params: {} }) });
function load(answer, clock = { t: 1e12 }) {
  const seen = [];
  const window = { fetch: async (u, init) => { seen.push(String(u)); return answer(String(u), init); } };
  const D = function () {}; D.now = () => clock.t;
  vm.runInNewContext(SRC, { window, Date: D, Promise, Number, JSON, String, Object });
  return { window, seen, clock };
}

test("RPC-1 a read Armana refuses (network/CORS error) is asked of koinosblocks once; Armana is skipped 60 s", async () => {
  const { window, seen, clock } = load((u) => { if (u.startsWith(A)) throw new TypeError("Failed to fetch"); return resp(200); });
  assert.equal((await window.fetch(A, read())).status, 200);
  assert.deepEqual(seen, [A, K]);
  seen.length = 0;
  await window.fetch(A, read());
  assert.deepEqual(seen, [K], "within 60 s the read goes straight to koinosblocks");
  clock.t += 61000; seen.length = 0;
  await window.fetch(A, read());
  assert.deepEqual(seen, [A, K], "after 60 s Armana is tried again");
});

test("RPC-2 429 and 5xx fail over; a 4xx JSON-RPC answer and a success pass through; the other way round too", async () => {
  for (const st of [429, 500, 502, 503]) {
    const { window, seen } = load((u) => (u === A ? resp(st) : resp(200)));
    assert.equal((await window.fetch(A, read())).status, 200, String(st));
    assert.deepEqual(seen, [A, K]);
  }
  const p = load((u) => (u === A ? resp(400) : resp(200)));
  assert.equal((await p.window.fetch(A, read())).status, 400);
  assert.deepEqual(p.seen, [A]);
  const q = load((u) => (u.startsWith(K) ? resp(503) : resp(200)));
  assert.equal((await q.window.fetch(K + "/", read())).status, 200);
  assert.deepEqual(q.seen, [K + "/", A]);
});

test("RPC-3 a send is never resent; GET, other hosts and both nodes down behave as before", async () => {
  const { window, seen } = load((u) => { if (u.startsWith(A)) throw new TypeError("Failed to fetch"); return resp(200); });
  await assert.rejects(window.fetch(A, read("chain.submit_transaction")));
  assert.deepEqual(seen, [A], "a transaction goes out once, to the node the page chose");
  seen.length = 0;
  await assert.rejects(window.fetch(A, { method: "GET" }));
  await window.fetch("https://api.koinos.io", read());
  assert.deepEqual(seen, [A, "https://api.koinos.io"]);
  const down = load(() => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(down.window.fetch(A, read()));
  assert.deepEqual(down.seen, [A, K], "both down: one try each, then the page's own error");
  assert.equal(JSON.stringify(load(() => resp(200)).window.KGData.rpcs), JSON.stringify([A, K]));
});

test("RPC-4 every page whose CSP allows Armana also allows koinosblocks, and loads data-source.js before koilib", () => {
  for (const f of fs.readdirSync("web").filter((x) => x.endsWith(".html"))) {
    const h = fs.readFileSync("web/" + f, "utf8");
    const c = (h.match(/connect-src[^;"]*/) || [""])[0];
    if (!c.includes(A)) continue;
    assert.ok(c.includes(K), `${f}: connect-src allows Armana but not koinosblocks`);
    const ds = h.indexOf('<script src="data-source.js"'), kl = h.indexOf('<script src="https://cdn.jsdelivr.net/npm/koilib@');
    if (kl >= 0) assert.ok(ds >= 0 && ds < kl, `${f}: data-source.js must load before koilib`);
  }
});
