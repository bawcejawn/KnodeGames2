// Recorder health, part 2 (claude/architecture/RECORDER-HEALTH-DESIGN-2026-12-02.md): the watchdog emails once when a
// kit game has no finished run in 2 x its target (gap 4), or a game paid last week has no vault file 12 h before the
// week's results deadline (gap 3; old recorders included, Combo's ask). Read-only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { findProblems, decide, kitGamesFrom, weekEnd, DEADLINE_AFTER_END_MS, REMIND_MS } from "../../bot/watch-recorders.mjs";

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
