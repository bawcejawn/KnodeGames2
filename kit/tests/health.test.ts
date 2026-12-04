// Recorder health (claude/architecture/RECORDER-HEALTH-DESIGN-2026-12-02.md): health.json carries when each blocking
// problem was first seen; one older than the game's freshness target becomes one error. It never holds a result.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { nextHealth, readHealth, problemKey, isBlocking, DEFAULT_FRESHNESS_HOURS } from "../recorder/health.ts";
import { checkGame } from "../publish/check.inline.mjs";
import { exampleCfg } from "../testing/example/index.ts";
import { validateManifest } from "../../tools/game-manifest.mjs";

const H = 3_600_000, T0 = Date.UTC(2026, 11, 2, 0, 7);
const INPUTS = (n: number) => `week 7: its inputs aren't readable yet (node said ${n}); nothing recorded this run`;
const RULER = "the ruler's data couldn't be loaded this run (HTTP 503): rounds that need it stay pending";

test("a blocking warning's first-seen time is carried across runs, even when a number in its text changes", () => {
  const a = nextHealth(null, T0, 3, [INPUTS(1)]);
  assert.deepEqual(a.errors, []);
  const k = problemKey(INPUTS(1));
  assert.equal(k, problemKey(INPUTS(2)), "same kind and week, same key");
  assert.ok(k.endsWith("@7"));
  const b = nextHealth(readHealth(JSON.parse(JSON.stringify(a.health))), T0 + H, 3, [INPUTS(2)]);
  assert.equal(b.health.open[k].first, T0);
  assert.deepEqual(b.errors, []);
});

test("exactly at the target: no error; one minute past: one error naming the week and the time", () => {
  const a = nextHealth(null, T0, 3, [INPUTS(1)]).health;
  assert.deepEqual(nextHealth(a, T0 + 3 * H, 3, [INPUTS(1)]).errors, []);
  const e = nextHealth(a, T0 + 3 * H + 60_000, 3, [INPUTS(1)]).errors;
  assert.equal(e.length, 1);
  assert.match(e[0], /^week 7: its inputs aren't readable yet.*: for 3 h 1 min, over this game's 3 h freshness target \(first seen 2026-12-02T00:07:00\.000Z; recorder health\)$/);
});

test("a problem that is gone leaves the file; one that comes back starts its clock again", () => {
  const a = nextHealth(null, T0, 3, [INPUTS(1), RULER]).health;
  const b = nextHealth(a, T0 + H, 3, [RULER]).health;
  assert.deepEqual(Object.keys(b.open), [problemKey(RULER)]);
  const c = nextHealth(b, T0 + 5 * H, 3, [INPUTS(1), RULER]);
  assert.equal(c.health.open[problemKey(INPUTS(1))].first, T0 + 5 * H);
  assert.equal(c.errors.length, 1, "only the ruler problem is over the target");
});

test("only blocking warnings count: a file near its cap or a clock note never becomes a health error", () => {
  const cap = "W007.json is 1.30 MB, over 60% of the 2 MB publish cap (CAPACITY_STANDARD rule 2): plan a split before it reaches the cap";
  assert.equal(isBlocking(cap), false);
  assert.equal(isBlocking(RULER), true);
  const r = nextHealth(nextHealth(null, T0, 3, [cap]).health, T0 + 10 * H, 3, [cap]);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.health.open, {});
});

test("a bad published copy is ignored (the clock starts this run), and a first time in the future is not trusted", () => {
  assert.equal(readHealth({ v: 2 }), null);
  assert.equal(readHealth("x"), null);
  const k = problemKey(RULER);
  const fut = readHealth({ v: 1, at: T0, target: 3 * H, open: { [k]: { first: T0 + 99 * H, text: RULER } } });
  assert.equal(nextHealth(fut, T0 + H, 3, [RULER]).health.open[k].first, T0 + H);
});

test("the publish check takes a good health.json and holds a bad one (that file only)", () => {
  const cfg: any = exampleCfg();
  const dir = (j: unknown) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "hl-")); fs.writeFileSync(path.join(d, "health.json"), JSON.stringify(j) + "\n"); return d; };
  const pub = fs.mkdtempSync(path.join(os.tmpdir(), "hl-pub-"));
  const good = nextHealth(null, T0, DEFAULT_FRESHNESS_HOURS, [RULER]).health;
  const r1 = checkGame(cfg, dir(good), pub, T0 + 60_000, "", null);
  assert.deepEqual(r1.publish, ["health.json"], JSON.stringify(r1.held));
  for (const bad of [{ ...good, extra: 1 }, { ...good, target: 60_000 }, { ...good, at: T0 + 99 * H }, { ...good, open: { [problemKey(RULER)]: { first: T0 + H, text: "x" } } }]) {
    const r = checkGame(cfg, dir(bad), pub, T0 + 60_000, "", null);
    assert.deepEqual(r.publish, []);
    assert.equal(r.held[0]?.name, "health.json");
  }
});

test("manifest: freshnessHours is 0.5 to 48", () => {
  const base = JSON.parse(fs.readFileSync("games/survivor/game.json", "utf8"));
  assert.deepEqual(validateManifest({ ...base, freshnessHours: 2.25 }, { kit: true }), []);
  for (const v of [0, 100, "3"]) assert.ok(validateManifest({ ...base, freshnessHours: v }, { kit: true }).some((p: string) => /freshnessHours/.test(p)), String(v));
});
