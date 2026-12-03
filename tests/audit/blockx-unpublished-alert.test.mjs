// Who Signs Block X: "never published" alerts in the publish check (M-1008; the same shape as Bracket's #195, after
// Bracket's week 6 went void on a held file). Alerts only: they hold no file. Run: node --import tsx --test <this file>
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const APP = path.resolve(process.env.APP || ".");
const dirs = [], tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "bxun-")); dirs.push(d); return d; };
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const py = (() => {
  const runs = JSON.parse(execFileSync("python3", ["-c", "import yaml,json,sys; w=yaml.safe_load(open(sys.argv[1])); print(json.dumps([s.get('run','') for j in w['jobs'].values() for s in j['steps']]))", path.join(APP, ".github/workflows/games.yml")], { encoding: "utf8", maxBuffer: 64 << 20 }));
  const sh = runs.find((r) => r.includes('"$IN/blockx" 2 "$PUB/blockx"'));
  return sh.slice(sh.indexOf("<<'PY'\n") + 7, sh.indexOf("\nPY\n") + 1);
})();
const GENESIS = 1792368000000, WEEK = 7 * 86400000, H = 3600000, W6 = GENESIS + 6 * WEEK;
const write = (dir, name, obj) => { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), JSON.stringify(obj) + "\n"); };
const wf = (w) => ({ v: 1, week: w, start: GENESIS + w * WEEK, end: GENESIS + (w + 1) * WEEK, game: 12, targets: [] });
function pubOf({ w6 = false, vault5 = false } = {}) {
  const p = tmp();
  write(p, "index.json", { v: 1, updated: "2026-11-30T00:00:00.000Z", weeks: w6 ? [5, 6] : [5], contract: null, game: 2, prizesFromWeek: 4, rulerFrom: null });
  write(p, "W005.json", wf(5)); if (w6) write(p, "W006.json", wf(6)); if (vault5) write(p, "vault/W5.json", { v: 1 });
  return p;
}
function check(pub, now, incoming = tmp()) {
  const held = path.join(tmp(), "held"); fs.writeFileSync(held, "");
  const r = spawnSync("python3", ["-I", "-", incoming, "2", pub, held, "blockx", "2400", "0", "12:1200:0:3"], { input: py, encoding: "utf8",
    env: { ...process.env, CHECK_NOW_MS: String(now), RULER_PY: path.join(APP, "ruler/vhp_ruler.py") } });
  return { out: r.stdout + r.stderr, held: fs.readFileSync(held, "utf8").split("\n").filter(Boolean) };
}
const NEVER = /::error::Who Signs Block X: week 6 started 3 h ago and has never been published \(no W006\.json in games-data\)/;
const RESULTS = /::error::Who Signs Block X: week 5 ended 25 h ago and its results file \(vault\/W5\.json\) has never been published/;

test("the running week, never published 2 h after it started: a loud alert naming the game and the week (an email)", () => {
  const r = check(pubOf({ vault5: true }), W6 + 3 * H);
  assert.match(r.out, NEVER); assert.ok(r.held.includes("!alert"), r.out);
  assert.deepEqual(r.held.filter((x) => x !== "!alert"), [], "an alert only: no file is held for it");
});

test("within 2 h, or once published, or when the game did not run last week: quiet", () => {
  assert.doesNotMatch(check(pubOf({ vault5: true }), W6 + 1 * H).out, /has never been published/);
  const inc = tmp(); write(inc, "W006.json", wf(6));
  assert.doesNotMatch(check(pubOf({ vault5: true }), W6 + 3 * H, inc).out, /has never been published/, "published by this run: quiet");
  assert.doesNotMatch(check(pubOf({ w6: true, vault5: true }), W6 + 3 * H).out, /has never been published/);
  const p = pubOf({ vault5: true }); write(p, "index.json", { v: 1, weeks: [3], game: 2 });
  assert.doesNotMatch(check(p, W6 + 3 * H).out, /has never been published/);
});

test("last week's results file (the one the vault pays from) missing 24 h after the week ended: a loud alert", () => {
  const r = check(pubOf({ w6: true }), W6 + 25 * H);
  assert.match(r.out, RESULTS); assert.ok(r.held.includes("!alert"), r.out);
  assert.doesNotMatch(check(pubOf({ w6: true }), W6 + 23 * H).out, /results file/, "before 24 h: quiet (a week goes final about 2 h after it ends)");
  assert.doesNotMatch(check(pubOf({ w6: true, vault5: true }), W6 + 25 * H).out, /results file/, "published: quiet");
  const p = pubOf({ w6: true }); write(p, "index.json", { v: 1, weeks: [5, 6], game: 2, prizesFromWeek: 6 });
  assert.doesNotMatch(check(p, W6 + 25 * H).out, /results file/, "a week before the prize start has no results file: quiet");
});

// Thu 3 Dec 7:50 AM (Library, run 47099887321): the alert fired every hour on "vault/W5.json has never been published"
// although blockx/vault/W5.json was on games-data since Mon 30 Nov. The step copied only the top-level Block X files
// into $PUB/blockx, never vault/. Pin the copy (as Bracket's) so the alert reads the real published vault files.
test("the publish step copies Block X's published vault files, so the results-file alert sees them", () => {
  const runs = JSON.parse(execFileSync("python3", ["-c", "import yaml,json,sys; w=yaml.safe_load(open(sys.argv[1])); print(json.dumps([s.get('run','') for j in w['jobs'].values() for s in j['steps']]))", path.join(APP, ".github/workflows/games.yml")], { encoding: "utf8", maxBuffer: 64 << 20 }));
  const sh = runs.find((r) => r.includes('"$IN/blockx" 2 "$PUB/blockx"'));
  const head = sh.slice(0, sh.indexOf('"$IN/blockx" 2 "$PUB/blockx"'));
  assert.match(head, /mkdir -p "\$PUB\/blockx\/vault"/);
  assert.match(head, /git ls-tree --name-only "\$parent:blockx\/vault"/);
  assert.match(head, /\[\[ "\$f" =~ \^W\[0-9\]\+\\\.json\$ \]\]; then git show "\$parent:blockx\/vault\/\$f" > "\$PUB\/blockx\/vault\/\$f"; fi/);
  assert.ok(head.indexOf('"$PUB/blockx/vault"') < head.length, "copied before the check runs");
  // and with the file there, no alert (week 6 running, week 5's vault file published)
  const r = check(pubOf({ w6: true, vault5: true }), W6 + 83 * H);
  assert.doesNotMatch(r.out, /has never been published/, r.out);
});
