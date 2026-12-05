// Recorder health, part 2 (claude/architecture/RECORDER-HEALTH-DESIGN-2026-12-02.md): the watchdog emails once when a
// kit game has no finished run in 2 x its target (gap 4), or a game paid last week has no vault file 12 h before the
// week's results deadline (gap 3; old recorders included, Combo's ask). Read-only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { findProblems, decide, kitGamesFrom, weekEnd, DEADLINE_AFTER_END_MS, REMIND_MS, OLD_RECORDERS, CLOSE_START_AFTER_END_MS } from "../../bot/watch-recorders.mjs";

const APP = process.env.APP || ".";
const H = 3_600_000;
const tree = (files) => ({
  read: (f) => (f in files ? files[f] : null),
  list: (dir) => Object.keys(files).filter((f) => f.startsWith(dir + "/")).map((f) => f.slice(dir.length + 1)).filter((x) => !x.includes("/")),
});
const health = (at, target = 3 * H) => JSON.stringify({ v: 1, at, target, open: {} });

test("gap 4: a kit game's newest finished run older than 2 x its target is a problem; fresher is quiet; none yet is a notice", () => {
  const now = weekEnd(6) - 2 * 86_400_000;
  const kitGames = [{ slug: "survivor", branch: "games-data" }, { slug: "vs", branch: "games-data" }, { slug: "fantasy", branch: "games-data" }];
  const trees = { "games-data": tree({ "survivor/health.json": health(now - 6 * H - 60_000), "vs/health.json": health(now - 6 * H) }) };
  const p = findProblems({ now, trees, kitGames, folders: [] });
  assert.deepEqual(p.map((x) => x.id), ["stale:survivor", "health:fantasy"]);
  assert.match(p[0].text, /survivor: no kit run has finished since .* over 2 x its 3 h target/);
  assert.equal(p[1].notice, true);
});

test("gap 3: paid last week, no vault file 12 h before the results deadline (old recorders and Race included)", () => {
  const due = weekEnd(5) + DEADLINE_AFTER_END_MS;            // week 5's deadline (Thursday 00:00 UTC)
  const files = { "combo/vault/W4.json": "{}", "blockx/vault/W4.json": "{}", "blockx/vault/W5.json": "{}", "golf/vault/.gitkeep": "" };
  const folders = [{ id: "combo", branch: "games-data", vault: "combo/vault" }, { id: "blockx", branch: "games-data", vault: "blockx/vault" }, { id: "golf", branch: "games-data", vault: "golf/vault" }, { id: "race", branch: "race-data", vault: "vault" }];
  const trees = { "games-data": tree(files), "race-data": tree({ "vault/W4.json": "{}" }) };
  assert.deepEqual(findProblems({ now: due - 12 * H - 1, trees, kitGames: [], folders }), [], "not yet: more than 12 h left");
  const p = findProblems({ now: due - 12 * H, trees, kitGames: [], folders });
  assert.deepEqual(p.map((x) => x.id), ["vault:combo:W5", "vault:race:W5"], "blockx has W5; golf was never paid");
});

test("one email per incident, a reminder every 12 hours, and a solved problem leaves the state", () => {
  const p = [{ id: "stale:vs", text: "vs: stale" }];
  const a = decide(p, {}, 1000);
  assert.deepEqual(a.email, ["vs: stale"]);
  const b = decide(p, a.state, 1000 + H);
  assert.deepEqual(b.email, []); assert.equal(b.notices.length, 1);
  const c = decide(p, b.state, 1000 + REMIND_MS);
  assert.equal(c.email.length, 1); assert.match(c.email[0], /still, since/);
  assert.deepEqual(decide([], c.state, 2000 + REMIND_MS).state, {});
});

test("kit games come from games/<slug>/game.json, and the watchdog step runs in watch.yml even after a node alarm", () => {
  const k = kitGamesFrom(path.resolve(APP));
  assert.ok(k.some((g) => g.slug === "survivor" && g.branch === "games-data"), JSON.stringify(k));
  const yml = fs.readFileSync(path.join(APP, ".github/workflows/watch.yml"), "utf8");
  assert.match(yml, /- name: Check the recorders\n\s+if: \$\{\{ always\(\) \}\}\n\s+run: node bot\/watch-recorders\.mjs/);
  const w = fs.readFileSync(path.join(APP, "bot/watch.mjs"), "utf8");
  assert.match(w, /const r = readState\(\)\.recorders;/, "the node watchdog keeps the recorder watchdog's state");
});

// Never-void plan (D-1038 §3): the Producer Bracket's next week, watched outside its recorder.
import { bracketProblem, BRACKET_REMIND_MS, GENESIS_MS as G0, WEEK_MS as WK } from "../../bot/watch-recorders.mjs";
const bweek = (w, status, seeding = { size: 16 }) => JSON.stringify({ v: 5, week: w, status, seeding });
const bread = (files) => (f) => (f in files ? files[f] : null);

test("Bracket: quiet before seeding + 2 h; missing or unseeded next week alerts every 3 h until the deadline", () => {
  const w = 7, start = G0 + w * WK, seed = start - 86_400_000;
  assert.equal(bracketProblem({ now: seed + 2 * H - 1, read: bread({}) }), null, "too early");
  const p = bracketProblem({ now: seed + 2 * H, read: bread({}) });
  assert.equal(p.id, "bracket:seed:7");
  assert.equal(p.remind, BRACKET_REMIND_MS);
  assert.match(p.text, /^Producer Bracket week 7 is not published\. It turns void at Sun 7:00 PM ET \(in about 22 h\)\. Runbook: docs\/games\/ProducerBracket-RUNBOOK\.md$/);
  assert.match(bracketProblem({ now: seed + 3 * H, read: bread({ "bracket/W007.json": bweek(7, "waiting", null) }) }).text, /week 7 is published but not seeded/);
  assert.match(bracketProblem({ now: seed + 3 * H, read: bread({ "bracket/W007.json": "{" }) }).text, /week 7 can't be read/);
  for (const ok of [bweek(7, "open"), bweek(7, "none", { size: 0 }), bweek(7, "final")]) assert.equal(bracketProblem({ now: start - 1, read: bread({ "bracket/W007.json": ok }) }), null, ok);
  // the reminder cadence: 3 h, not the 12 h of the other checks
  const a = decide([p], {}, seed + 2 * H);
  assert.equal(decide([p], a.state, seed + 5 * H - 1).email.length, 0);
  assert.equal(decide([p], a.state, seed + 5 * H).email.length, 1);
});

test("Bracket: after the deadline one 'was voided' line (no reminders), then quiet after 6 h", () => {
  const w = 7, start = G0 + w * WK;
  const p = bracketProblem({ now: start, read: bread({ "bracket/W007.json": bweek(7, "void") }) });
  assert.equal(p.id, "bracket:void:7");
  assert.match(p.text, /week 7 is void after its deadline \(Sun 7:00 PM ET\): it was voided/);
  const a = decide([p], {}, start);
  assert.equal(a.email.length, 1);
  assert.equal(decide([p], a.state, start + 5 * H).email.length, 0, "never again");
  assert.equal(bracketProblem({ now: start + 6 * H, read: bread({}) }), null);
  assert.equal(bracketProblem({ now: start + 1, read: bread({ "bracket/W007.json": bweek(7, "open") }) }), null);
});

test("Bracket: the by-hand test alert names the week, says TEST, and mails every time", () => {
  const p = bracketProblem({ now: 0, read: bread({}), testWeek: 99 });
  assert.match(p.text, /^TEST: Producer Bracket week 99 is not published\. .*nothing is wrong/);
  const a = decide([p], {}, 1000);
  assert.equal(decide([p], a.state, 1001).email.length, 1);
});

test("task #22 (Combo DoD-2): combo.yml is timed by combo/index.json; only 'no run finished in 2 h' alarms", () => {
  const combo = OLD_RECORDERS.find((o) => o.id === "combo");
  assert.ok(combo && combo.index === "combo/index.json" && combo.targetMs === H);
  const now = weekEnd(6) - 2 * 86_400_000;
  const idx = (ms) => ({ "combo/index.json": JSON.stringify({ v: 2, updated: new Date(ms).toISOString(), days: [] }) });
  const run = (files, t = now) => findProblems({ now: t, trees: { "games-data": tree(files) }, kitGames: [], folders: [], oldRecorders: OLD_RECORDERS });
  assert.deepEqual(run(idx(now - 2 * H)), [], "a cancelled queue run in between doesn't matter: the newest finished run is 2 h old");
  const p = run(idx(now - 2 * H - 60_000));
  assert.deepEqual(p.map((x) => x.id), ["stale:combo"]);
  assert.match(p[0].text, /no combo recorder run has finished since .* over 2 x its 1 h target/);
  assert.deepEqual(run({}).map((x) => [x.id, x.notice]), [["old:combo", true]], "no index yet: a notice");
  assert.deepEqual(run(idx(now - 10 * H), combo.until), [], "after its kit switch (Thu 31 Dec) the old recorder isn't watched");
});

test("task #22: Combo's vault file missing when the payout close starts (Mon 7 AM ET) emails early; before that, quiet", () => {
  const closeStart = weekEnd(5) + CLOSE_START_AFTER_END_MS;
  const files = { "combo/index.json": JSON.stringify({ updated: new Date(closeStart).toISOString() }), "combo/vault/W4.json": "{}" };
  const run = (t, f = files) => findProblems({ now: t, trees: { "games-data": tree(f) }, kitGames: [], folders: [], oldRecorders: OLD_RECORDERS }).map((x) => x.id);
  assert.deepEqual(run(closeStart - 1), []);
  assert.deepEqual(run(closeStart), ["vault-early:combo:W5"]);
  assert.deepEqual(run(closeStart, { ...files, "combo/vault/W5.json": "{}" }), [], "written: quiet");
  assert.equal(CLOSE_START_AFTER_END_MS, 12 * H, "week ends Mon 00:00 UTC = Sun 7 PM ET; close starts Mon 7 AM ET");
});
