// Never-void plan §5, "carry the held seeding" (Bracket, Wed 2 Dec 2026). A seeding made in time but held by the
// publish job is kept in held/W###.json and carried by the next run, so the week isn't voided at seeding + 24 h.
// Run from the repository root: APP=. TZ=UTC node --import tsx --test <this file>. Chain helpers copied from
// tests/audit/bracket-rehearse.test.mjs (itself from repolens-g68-1).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const APP = process.env.APP || ".";
const rec = await import(path.resolve(APP, "bot/games/bracket.ts"));
const B = globalThis.KBracketMath;
const H = 3600000, DAY = 24 * H;
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const addr = (i) => "1" + Array.from({ length: 33 }, (_, k) => B58[(i * 7 + k * (i + 3)) % 58]).join("");
const W = 3;                                   // week 3: Mon 9 Nov 2026 (16-producer rounds Wed–Sat)
const RD = (r, size = 16) => B.roundDay(W, r, size);   // the day round r is played
const T0 = B.weekStart(W) - 4 * DAY;           // the fake chain starts the Thursday before
const H0 = 40_000_000;
const T = (h) => T0 + (h - H0) * 3000;
const hAt = (t) => H0 + Math.ceil((t - T0) / 3000);

// A field of n producers with VHP n, n−1, …; the signer of block h is drawn by VHP (deterministic per height).
function fieldOf(n) { return Array.from({ length: n }, (_, i) => ({ a: addr(i), vhp: 1000 * (n - i) })); }
function signerFn(field, offline = new Set(), offFrom = 0) {
  const pick = (set) => { const tot = set.reduce((s, r) => s + r.vhp, 0); return (h) => { let x = ((Math.imul(h, 2654435761) >>> 0) / 4294967296) * tot; for (const r of set) { x -= r.vhp; if (x < 0) return r.a; } return set[set.length - 1].a; }; };
  const all = pick(field), live = pick(field.filter((r) => !offline.has(r.a)));
  const f = (h) => (h >= offFrom ? live(h) : all(h));   // the offline producers stop at height offFrom
  f.field = field;
  return f;
}
// The fake chain's VHP: each producer starts with 1,000 × its card VHP (so 4 VHP burned a block stays small), every
// block burns 4 VHP of its signer's, and moves [{ h, a, d (VHP) }] add or take VHP in block h.
const BURN = 4e8, START = (r) => r.vhp * 1000 * 1e8;
let TOP = H0;                                   // the fake head (set by headAt)
function nodeOf(signer, tamper = null, { moves = [], forkAt = null, effOff = 0 } = {}) {
  const start = new Map(signer.field.map((r) => [r.a, START(r)]));
  const signed = new Map(); let upTo = H0 - 1;   // blocks signed by each producer from H0 (cached)
  const count = (a, top) => { for (let h = upTo + 1; h <= top; h++) { const s = signer(h); signed.set(s, (signed.get(s) || [])); signed.get(s).push(h); } upTo = Math.max(upTo, top); const l = signed.get(a) || []; let lo = 0, hi = l.length; while (lo < hi) { const m = (lo + hi) >> 1; if (l[m] <= top) lo = m + 1; else hi = m; } return lo; };
  return (name) => {
    const who = (h) => (name === "check" && tamper && tamper(h) ? addr(99) : signer(h));
    const id = (h) => (forkAt !== null && name === forkAt.node && h >= forkAt.h ? "fork" : "id") + h;
    return {
      async head() { throw new Error("head is given"); },
      async blockTime(h) { return T(h); },
      async blockId(h) { return id(h); },
      async chain(from, to) {
        // the fake chain's history starts 40,000 blocks (~33 hours) before H0: last week's bracket can't be seeded
        if (from < H0 - 40_000) throw new Error(`no block ${from} on this node`);
        const out = { hs: [], ts: [], sig: [], signers: [], ids: [], deltas: [] }, ix = new Map();
        for (let h = from; h <= to; h++) {
          const a = who(h); let i = ix.get(a); if (i === undefined) { i = out.signers.length; out.signers.push(a); ix.set(a, i); }
          out.hs.push(h); out.ts.push(T(h)); out.sig.push(i); out.ids.push(id(h));
          for (const mv of moves) if (mv.h === h) out.deltas.push({ h, a: mv.a, d: mv.d * 1e8 });
          if (h >= H0) out.deltas.push({ h, a, d: -BURN });
        }
        return out;
      },
      async balance(a) {
        const v = (start.get(a) || 0) - BURN * count(a, TOP) + moves.filter((m) => m.a === a && m.h <= TOP).reduce((t, m) => t + m.d * 1e8, 0);
        // the contract's effective balance for the next block: minus what arrived in the last 19 blocks
        const eff = Math.max(0, v - moves.filter((m) => m.a === a && m.d > 0 && m.h > TOP - 19 && m.h <= TOP).reduce((t, m) => t + m.d * 1e8, 0)) + effOff;
        return { v, eff, h: TOP, id: "id" + TOP };
      },
    };
  };
}
const headAt = (t) => { const h = { height: hAt(t) + 20, time: t + 60000, lib: hAt(t), libTime: T(hAt(t)) }; TOP = h.height; return h; };

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bracket-reh-"));
const quiet = async (f) => { const log = console.log; console.log = () => {}; try { return await f(); } finally { console.log = log; } };
const wn = (w) => `W${String(w).padStart(3, "0")}.json`;
/** Every file under a folder with its sha256 (to prove the rehearsal never changes the published files). */
const tree = (d) => { const out = {}; (function walk(x) { for (const f of fs.readdirSync(x)) { const q = path.join(x, f); if (fs.statSync(q).isDirectory()) walk(q); else out[path.relative(d, q)] = crypto.createHash("sha256").update(fs.readFileSync(q)).digest("hex"); } })(d); return out; };


const run = (o) => quiet(() => rec.run({ p: "main", check: "check", stakedOf: async (_n, p) => p, ...o }));
/** The first seeding run (seed + 1 h), as the publish job saw it: its out/ folder; nothing was published. */
async function heldRun(o) {
  const prev = tmp(), out = tmp();
  await run({ ...o, prev, out, head: headAt(B.seedTime(W) + H), keepHeld: true });
  return { prev, out };
}
/** What the publish job leaves when it holds the week file: the old published files unchanged, and the held
 *  seeding on the separate bracket-held branch (fetched into its own folder, BRACKET_HELD). */
function publishHeldOnly(prev, out) {
  const held = tmp();
  fs.copyFileSync(path.join(out, "held", wn(W)), path.join(held, wn(W)));
  return { prev, heldDir: held };
}
const weekOf = (dir) => JSON.parse(fs.readFileSync(path.join(dir, wn(W)), "utf8"));

test("§5: a held run writes the seeding alone to held/W###.json, with the chain time it was read", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)) };
  const { out } = await heldRun(o);
  const h = JSON.parse(fs.readFileSync(path.join(out, "held", wn(W)), "utf8"));
  const wf = weekOf(out);
  assert.equal(h.v, rec.HELD_V); assert.equal(h.week, W);
  assert.equal(h.seeding.hash, wf.seeding.hash, "the same seeding as the week file");
  assert.equal(h.seeding.re, undefined);
  assert.ok(h.recordedAt >= B.seedTime(W) && h.recordedAt < B.seedTime(W) + 24 * H);
});

test("§5: week 6's case: held every run, then a run past 24 h with the check passing → the week is NOT void; same seeding sha", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)) };
  const { prev, out } = await heldRun(o);
  const sha = weekOf(out).seeding.hash;
  let p = publishHeldOnly(prev, out);
  // more held runs in between: each carries it (and rewrites held/ with the ORIGINAL read time)
  const o2 = tmp();
  await run({ ...o, ...p, out: o2, head: headAt(B.seedTime(W) + 10 * H), keepHeld: true });
  assert.equal(weekOf(o2).seeding.hash, sha);
  assert.equal(weekOf(o2).seeding.re, 1, "the carried seeding got its second read");
  const h2 = JSON.parse(fs.readFileSync(path.join(o2, "held", wn(W)), "utf8"));
  assert.equal(h2.recordedAt, JSON.parse(fs.readFileSync(path.join(out, "held", wn(W)), "utf8")).recordedAt, "the first read time is kept");
  p = publishHeldOnly(prev, o2);
  const o3 = tmp();
  await run({ ...o, ...p, out: o3, head: headAt(B.seedTime(W) + 30 * H), keepHeld: true });
  const wf = weekOf(o3);
  assert.notEqual(wf.status, "void", JSON.stringify(wf.void));
  assert.equal(wf.seeding.hash, sha);
  assert.equal(wf.seeding.re, 1);
});

test("§5: without the held file (today), the same run past 24 h voids the week (unchanged behaviour)", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)) };
  const { prev } = await heldRun(o);
  const o3 = tmp();
  await run({ ...o, prev, out: o3, head: headAt(B.seedTime(W) + 30 * H), keepHeld: true });
  assert.equal(weekOf(o3).status, "void");
});

test("§5: an edited held file (another bracket, its sha not recomputed) is ignored → void", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)) };
  const { prev, out } = await heldRun(o);
  const p = publishHeldOnly(prev, out), f = path.join(p.heldDir, wn(W));
  const h = JSON.parse(fs.readFileSync(f, "utf8"));
  [h.seeding.seeds[0], h.seeding.seeds[1]] = [h.seeding.seeds[1], h.seeding.seeds[0]];
  fs.writeFileSync(f, JSON.stringify(h));
  assert.equal(rec.heldSeeding(p.heldDir, W), null);
  const o3 = tmp();
  await run({ ...o, ...p, out: o3, head: headAt(B.seedTime(W) + 30 * H), keepHeld: true });
  assert.equal(weekOf(o3).status, "void");
});

test("§5: a held seeding read after its 24 hours, or before its seeding time, or for another week, is ignored", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)) };
  const { prev, out } = await heldRun(o);
  const p = publishHeldOnly(prev, out).heldDir, f = path.join(p, wn(W));
  const h = JSON.parse(fs.readFileSync(f, "utf8"));
  for (const bad of [{ recordedAt: B.seedTime(W) + 24 * H }, { recordedAt: B.seedTime(W) - 1 }, { week: W + 1 }, { v: 2 }, { recordedAt: "soon" }]) {
    fs.writeFileSync(f, JSON.stringify({ ...h, ...bad }));
    assert.equal(rec.heldSeeding(p, W), null, JSON.stringify(bad));
  }
  fs.writeFileSync(f, JSON.stringify({ ...h, seeding: { ...h.seeding, re: 1 } }));
  assert.equal(rec.heldSeeding(p, W), null, "a held seeding never arrives already confirmed");
  fs.writeFileSync(f, JSON.stringify(h));
  assert.ok(rec.heldSeeding(p, W), "the untouched file is accepted");
});

test("§5: off by default (BRACKET_KEEP_HELD unset): no held/ folder is written, so the publish job sees nothing new", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)) };
  const prev = tmp(), out = tmp();
  const saved = process.env.BRACKET_KEEP_HELD; delete process.env.BRACKET_KEEP_HELD;
  try { await run({ ...o, prev, out, head: headAt(B.seedTime(W) + H) }); } finally { if (saved !== undefined) process.env.BRACKET_KEEP_HELD = saved; }
  assert.ok(!fs.existsSync(path.join(out, "held")));
  assert.ok(fs.existsSync(path.join(out, wn(W))));
});

test("§5: once the week file is published, no held file is written again", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)) };
  const { out } = await heldRun(o);
  const o2 = tmp();
  await run({ ...o, prev: out, out: o2, head: headAt(B.seedTime(W) + 2 * H), keepHeld: true });   // out = published now
  assert.ok(!fs.existsSync(path.join(o2, "held")), "the published week file already carries the seeding");
});
