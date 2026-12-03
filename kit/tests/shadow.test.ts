// KIT-MIGRATION-PLAN §3, part 2 (claude/architecture/KIT-SHADOW-PART2-DESIGN-2026-12-01.md): "shadow": true games
// publish only to kit-shadow (no secret, no data branch), and kit-compare checks their final files against live.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import YAML from "yaml";
import { renderJobs, SHADOW_BRANCH, COMPARE_KEEP_DAYS } from "../publish/render.mjs";
import { DATA_BRANCHES } from "../publish/check.inline.mjs";
import { exampleCfg } from "../testing/example/index.ts";
import { validateManifest } from "../../tools/game-manifest.mjs";
import { compareFolders } from "../testing/compare.ts";

const Q: any = exampleCfg();
const game = (slug: string, extra: any = {}) => ({ slug, name: slug === "kit-example" ? "Kit Example" : "Shadow Game", enabledVar: `${slug.toUpperCase().replace(/-/g, "_")}_ENABLED`, cfg: { ...Q, slug }, ...extra });
const live = () => renderJobs({ branch: "games-data", script: "", games: [game("kit-example")] });
const withShadow = () => renderJobs({ branch: "games-data", script: "", games: [game("kit-example"), game("shadow-game", { shadow: true })] });
const jobs = (y: string) => YAML.parse(`jobs:\n${y.split("\n").filter((l) => !/^  # ── /.test(l)).join("\n")}`).jobs;

test("no shadow game: the render is exactly as before (no shadow job, no kit-shadow)", () => {
  const y = live();
  assert.doesNotMatch(y, /kit-shadow|publish-shadow|kit-compare/);
  assert.equal(renderJobs({ branch: "games-data", script: "", games: [game("kit-example", { shadow: false })] }), y);
});

test("a shadow game records, but publish-kit never takes it (no download, not in KIT_GAMES, not in its loops)", () => {
  const j = jobs(withShadow());
  assert.ok(j["record-shadow-game"], "it still records");
  const pk = JSON.stringify(j["publish-kit"]);
  assert.doesNotMatch(pk, /shadow-game/);
  assert.deepEqual(j["publish-kit"].needs, ["record-kit-example"]);
  // it reads its own last files from kit-shadow, never from the data branch
  const prev = j["record-shadow-game"].steps.find((s: any) => /last files/.test(s.name ?? "")).run;
  assert.match(prev, new RegExp(`\\.git" ${SHADOW_BRANCH} `));
  assert.doesNotMatch(prev, /games-data/);
  assert.equal(j["record-shadow-game"].steps.find((s: any) => s.uses?.startsWith("actions/upload-artifact")).with.name, `${SHADOW_BRANCH}-shadow-game`);
});

test("publish-shadow: no secret, pushes only refs/heads/kit-shadow, only allow-listed names in the game's own folder", () => {
  const j = jobs(withShadow()), ps = j["publish-shadow"];
  const text = JSON.stringify(ps);
  assert.doesNotMatch(text, /secrets\./);
  assert.doesNotMatch(text, /RESULTS_SEAL_KEY|seal/i);
  assert.deepEqual(ps.permissions, { contents: "write" });
  const run = ps.steps.at(-1).run as string;
  const pushes = [...run.matchAll(/git push -q "\$remote" "[^"]*:refs\/heads\/([a-z-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(pushes, [SHADOW_BRANCH]);
  for (const b of DATA_BRANCHES) assert.ok(!run.includes(b), `publish-shadow names ${b}`);
  assert.ok(!DATA_BRANCHES.includes(SHADOW_BRANCH), "kit-shadow is never a data branch");
  // The name filter, run in bash exactly as rendered.
  const re = /if \[\[ ! "\$rel" =~ (\^\(.*\)\\\.json\$) \]\]/.exec(run)![1];
  const ok = (rel: string) => spawnSync("bash", ["-c", `[[ "$1" =~ ${re} ]]`, "x", rel]).status === 0;
  for (const good of ["W007.json", "board.json", "vault/W7.json", "inputs/W7.json", "W007/manifest.json"]) assert.ok(ok(good), good);
  for (const bad of ["x/../y.json", "../W007.json", "W007.json/../../a.json", "secrets.json", "W7.json", "vault/W7.json.seal", "other-game/W007.json"]) assert.ok(!ok(bad), bad);
});

test("kit-compare: read-only, no secret, final files only, one compare per shadow game, reports kept 30 days", () => {
  const j = jobs(withShadow()), kc = j["kit-compare"];
  assert.deepEqual(kc.permissions, { contents: "read" });
  assert.doesNotMatch(JSON.stringify(kc), /secrets\./);
  assert.deepEqual(kc.needs, ["publish-shadow"]);
  const run = kc.steps.find((s: any) => /Compare each shadow game/.test(s.name ?? "")).run as string;
  assert.match(run, /for g in shadow-game; do/);
  assert.match(run, /npm run -s kit:compare -- "\$g" "\$R\/live\/\$g" "\$R\/shadow\/\$g" --final-only/);
  assert.match(run, /games-data:refs\/heads\/live kit-shadow:refs\/heads\/shadow/);
  assert.equal(kc.steps.at(-1).with["retention-days"], COMPARE_KEEP_DAYS);
  assert.equal(COMPARE_KEEP_DAYS, 30);
  const alerts = j["kit-alerts"];
  assert.deepEqual(alerts.needs, ["record-kit-example", "record-shadow-game", "publish-kit", "publish-shadow", "kit-compare"]);
  assert.ok(alerts.steps.some((s: any) => /needs\.kit-compare\.result == 'failure'/.test(s.if)));
});

test("every game on a branch shadowing is refused (publish-kit and its alerts need one live game)", () => {
  assert.throws(() => renderJobs({ branch: "games-data", script: "", games: [game("shadow-game", { shadow: true })] }), /every kit game on this branch is a shadow/);
});

test("manifest: shadow must be true or false", () => {
  const base = JSON.parse(fs.readFileSync("games/survivor/game.json", "utf8"));
  assert.deepEqual(validateManifest({ ...base, shadow: true }, { kit: true }), []);
  assert.ok(validateManifest({ ...base, shadow: "yes" }, { kit: true }).some((p: string) => /shadow: true or false/.test(p)));
});

test("compare --final-only: only files final on both sides count; a week the kit finalised that live never published is a difference", () => {
  const d = (files: Record<string, unknown>) => { const x = fs.mkdtempSync(path.join(os.tmpdir(), "sh-")); for (const [f, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(x, f)), { recursive: true }); fs.writeFileSync(path.join(x, f), JSON.stringify(v)); } return x; };
  const liveDir = d({ "W005.json": { state: "final", rows: [1] }, "W006.json": { state: "final", rows: [2] }, "W007.json": { state: "pending", rows: [3] }, "board.json": { x: 1 } });
  const kitDir = d({ "W006.json": { state: "final", rows: [2] }, "W007.json": { state: "pending", rows: [4] }, "board.json": { x: 2 } });
  const r = compareFolders("g", liveDir, kitDir, {}, [], { finalOnly: true });
  assert.equal(r.same, true, JSON.stringify(r));
  assert.equal(r.files, 1);
  assert.deepEqual(r.notComparable.sort(), ["W005.json", "W007.json", "board.json"]);
  const r2 = compareFolders("g", liveDir, d({ "W006.json": { state: "final", rows: [9] }, "W008.json": { state: "final" } }), {}, [], { finalOnly: true });
  assert.equal(r2.same, false);
  assert.deepEqual(r2.onlyKit, ["W008.json"]);
  assert.equal(r2.diffs.length, 1);
});
