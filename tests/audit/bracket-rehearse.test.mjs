// D-1038 C2 (Bracket, Tue 1 Dec 2026): the seeding rehearsal (BRACKET_REHEARSE_WEEK). It re-seeds an already published
// week from the chain and hands it to the publish job's own check (read from games.yml) as a brand-new next-week file.
// PASS only if the sha matches the published seeding and the check holds nothing; it never touches the real files.
// Run from the repository root: APP=. TZ=UTC node --import tsx --test <this file>. Chain helpers copied from
// tests/audit/repolens-g68-1.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const APP = process.env.APP || ".";
const rec = await import(path.resolve(APP, "bot/games/bracket.ts"));
const { bracketPublishCheck, bracketCheckCode } = await import(path.resolve(APP, "tools/bracket-publish-check.mjs"));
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

/** Week W seeded and confirmed (two runs), as the hourly recorder leaves it: the "published" folder. */
async function publishedWeek(o) {
  const dir = tmp();
  for (const k of [1, 2]) await quiet(() => rec.run({ p: "main", check: "check", prev: dir, out: dir, head: headAt(B.seedTime(W) + k * H), stakedOf: async (_n, p) => p, ...o }));
  const wf = JSON.parse(fs.readFileSync(path.join(dir, wn(W)), "utf8"));
  assert.equal(wf.seeding.re, 1, "setup: the seeding is confirmed");
  assert.equal(wf.seeding.size, 16, "setup: a 16-producer bracket");
  return dir;
}
const rehearse = (o) => quiet(() => rec.rehearse({ p: "main", check: "check", week: W, head: headAt(B.seedTime(W) + 30 * H), ...o }));

for (const rulerFrom of [null, String(W - 1), String(W)]) {
  test(`C2: a published week re-seeds to the same sha and the publish check holds nothing → PASS (ruler switch ${rulerFrom ?? "unset"})`, async () => {
    const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)), rulerFrom };
    const dir = await publishedWeek(o), before = tree(dir), to = path.join(tmp(), "reh");
    const r = await rehearse({ ...o, prev: dir, out: tmp(), to });
    assert.equal(r.pass, true, JSON.stringify(r));
    assert.equal(r.shaMatches, true);
    assert.deepEqual(r.held, []);
    assert.equal(r.reseededSha, JSON.parse(fs.readFileSync(path.join(dir, wn(W)), "utf8")).seeding.hash);
    assert.deepEqual(tree(dir), before, "the published files are untouched");
    // what the check judged: a new week file (open, not re-read yet) against the published files without that week
    const nw = JSON.parse(fs.readFileSync(path.join(to, "in", wn(W)), "utf8"));
    assert.equal(nw.status, "open"); assert.equal(nw.seeding.re, undefined); assert.equal(nw.picks, null);
    assert.ok(!fs.existsSync(path.join(to, "pub", wn(W))), "pub/ has no copy of the rehearsed week");
    assert.ok(!JSON.parse(fs.readFileSync(path.join(to, "pub", "index.json"), "utf8")).weeks.includes(W));
    assert.equal(JSON.parse(fs.readFileSync(path.join(to, "rehearsal.json"), "utf8")).pass, true);
  });
}

test("C2: the chain now says something else at the seeding (a VHP move before the seed block) → sha differs → FAIL", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)) };
  const dir = await publishedWeek(o);
  const seedH = hAt(B.seedTime(W)) - 1000;
  const r = await rehearse({ nodeOf: nodeOf(signerFn(field), null, { moves: [{ h: seedH, a: field[16].a, d: 5_000_000 }] }), prev: dir, out: tmp(), to: path.join(tmp(), "reh") });
  assert.equal(r.shaMatches, false); assert.equal(r.nodesAgree, true); assert.equal(r.pass, false);
});

test("C2: the two nodes disagree about the seeding → FAIL (never compared on one node only)", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)) };
  const dir = await publishedWeek(o);
  const seedH = hAt(B.seedTime(W));
  const r = await rehearse({ nodeOf: nodeOf(signerFn(field), (h) => h === seedH - 5), prev: dir, out: tmp(), to: path.join(tmp(), "reh") });
  assert.equal(r.nodesAgree, false); assert.equal(r.pass, false);
});

test("C2: the real publish check holding the new file → FAIL, with what it held", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)) };
  const dir = await publishedWeek(o);
  // the real check, on a folder with one stray file in it (the check holds every Bracket file then)
  const checkOf = (d, pub, now, env) => { fs.writeFileSync(path.join(d, "stray.json"), "{}\n"); return bracketPublishCheck(d, pub, now, env); };
  const r = await rehearse({ ...o, prev: dir, out: tmp(), to: path.join(tmp(), "reh"), checkOf });
  assert.equal(r.shaMatches, true); assert.equal(r.pass, false);
  assert.ok(r.held.some((h) => h.startsWith("bracket/")), JSON.stringify(r.held));
});

test("C2: refuses a week that wasn't seeded and published, and a folder inside the real ones", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)) };
  const dir = await publishedWeek(o), out = tmp();
  await assert.rejects(rehearse({ ...o, prev: dir, out, to: path.join(tmp(), "reh"), week: W + 1 }), /no published, confirmed seeding/);
  await assert.rejects(rehearse({ ...o, prev: dir, out, to: path.join(dir, "reh") }), /apart from BRACKET_PREV and BRACKET_OUT/);
  await assert.rejects(rehearse({ ...o, prev: dir, out, to: out }), /apart from BRACKET_PREV and BRACKET_OUT/);
  // RL1 (#259): a folder that holds the published files, or any non-empty folder that isn't an earlier rehearsal's, is never wiped
  await assert.rejects(rehearse({ ...o, prev: dir, out, to: path.dirname(dir) }), /apart from BRACKET_PREV and BRACKET_OUT/);
  const busy = tmp(); fs.writeFileSync(path.join(busy, "keep.txt"), "mine\n");
  await assert.rejects(rehearse({ ...o, prev: dir, out, to: busy }), /must be new, empty, or an earlier rehearsal's/);
  assert.equal(fs.readFileSync(path.join(busy, "keep.txt"), "utf8"), "mine\n", "nothing in it was touched");
  const again = path.join(tmp(), "reh");
  assert.equal((await rehearse({ ...o, prev: dir, out, to: again })).pass, true);
  assert.equal((await rehearse({ ...o, prev: dir, out, to: again })).pass, true, "an earlier rehearsal's folder may be reused");
  await assert.rejects(rehearse({ ...o, prev: dir, out, to: path.join(tmp(), "reh"), check: null }), /second node/);
  // an unconfirmed seeding (one run only) is not a published week to rehearse
  const one = tmp();
  await quiet(() => rec.run({ p: "main", check: "check", prev: one, out: one, head: headAt(B.seedTime(W) + H), stakedOf: async (_n, p) => p, ...o }));
  await assert.rejects(rehearse({ ...o, prev: one, out, to: path.join(tmp(), "reh") }), /no published, confirmed seeding/);
});

test("C2: BRACKET_REHEARSE_WEEK is read strictly (unset/empty = a normal run)", () => {
  assert.equal(rec.rehearseWeekFromEnv(undefined), null);
  assert.equal(rec.rehearseWeekFromEnv(""), null);
  assert.equal(rec.rehearseWeekFromEnv(" 5 "), 5);
  for (const bad of ["0", "5,6", "five", "-1", "12345", "5.0"]) assert.throws(() => rec.rehearseWeekFromEnv(bad), /BRACKET_REHEARSE_WEEK/, bad);
});

// The week-6 fault (Sat 28 – Sun 29 Nov): before #176 the check compared the ruler switch of EVERY incoming week file
// with its published copy, so a never-published next-week file read as "unset → 5" in a started week and was held
// every hour until the week went void. The rehearsal, run on that older check, fails; on today's check, it passes.
test("C2: the rehearsal catches the week-6 fault: FAIL on the check as it was before #176, PASS on today's", async () => {
  const field = fieldOf(17), o = { nodeOf: nodeOf(signerFn(field)), rulerFrom: String(W - 1) };   // the switch on since an earlier week (prod: 5)
  const dir = await publishedWeek(o);
  const now = bracketCheckCode(), fixed = "if (w <= cw and old is not None) else None";
  assert.ok(now.includes(fixed), "setup: today's check has #176's guard");
  assert.equal(bracketCheckCode(fs.readFileSync(path.resolve(APP, ".github/workflows/games.yml"), "utf8").replace(/\n/g, "\r\n")), now, "a Windows (CRLF) checkout reads the same check");
  const before176 = now.replace(fixed, "if True else None");
  const older = await rehearse({ ...o, prev: dir, out: tmp(), to: path.join(tmp(), "reh"), checkOf: (d, pub, t, env) => bracketPublishCheck(d, pub, t, env, before176) });
  assert.equal(older.shaMatches, true); assert.equal(older.pass, false, "the old check holds the new file");
  assert.ok(older.held.includes("bracket/" + wn(W)), JSON.stringify(older.held));
  const today = await rehearse({ ...o, prev: dir, out: tmp(), to: path.join(tmp(), "reh") });
  assert.equal(today.pass, true, JSON.stringify(today));
});
