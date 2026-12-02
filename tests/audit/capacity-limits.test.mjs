// tools/capacity/limits.mjs (daily capacity report) and .github/workflows/capacity.yml.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as L from "../../tools/capacity/limits.mjs";

test("CL-1 runs a day from cron lines", () => {
  assert.equal(L.runsPerDay(`on:\n  schedule:\n    - cron: "*/5 * * * *"\n`), 288);
  assert.equal(L.runsPerDay(`    - cron: "7 * * * *"\n    - cron: '7 0,12 * * *'\n`), 26);
  assert.equal(L.runsPerDay(`    - cron: "*/20 * * * *"`), 72);
  assert.equal(L.runsPerDay(`    - cron: "*/20 * * * *"\n    # - cron: "*/5 * * * *"\n  #  - cron: "0 * * * *"\n`), 72);   // G61-8: commented lines do not run
  assert.equal(L.runsPerDay(`    - cron: "0 9-17/2 * * *"`), 5);
  assert.equal(L.runsPerDay(`name: x\non: push`), 0);
});

test("CL-2 caps and colours", () => {
  assert.equal(L.capOf("games-data", "questions/W004.json").cap, 1_900_000);
  assert.equal(L.capOf("games-data", "blockx/W004.json").cap, 2 * 1024 * 1024);
  assert.equal(L.capOf("vhp-data", "d/1422.json").cap, 16 * 1024 * 1024);
  assert.equal(L.colour(59.9), "green");
  assert.equal(L.colour(60), "amber");
  assert.equal(L.colour(85), "red");
});

test("CL-3 the report covers every workflow's schedule and the data branches it can see", () => {
  const rows = L.collect();
  const sched = rows.find((r) => r.kind === "schedules");
  assert.ok(sched && sched.value > 0);
  assert.equal(L.ALERT_SCHEDULES, false, "switch on once the schedule cut lands (Mon 23 Nov)");
});

test("CL-4 the daily workflow is read-only, pinned, once a day, and runs the report with --ci", () => {
  const y = fs.readFileSync(".github/workflows/capacity.yml", "utf8");
  assert.match(y, /^permissions:\n  contents: read\n/m);
  assert.doesNotMatch(y, /secrets\./);
  assert.doesNotMatch(y, /contents: write|id-token|pull-requests/);
  assert.equal(L.runsPerDay(y), 1);
  assert.match(y, /node tools\/capacity\/limits\.mjs --ci/);
  for (const u of y.matchAll(/uses: ([^\s]+)/g)) assert.match(u[1], /@[0-9a-f]{40}$/, `pinned: ${u[1]}`);
});

test("CL-5 (D-1065) only each series' newest week or day is judged: a finished week never grows", () => {
  const f = (file, bytes = 1) => ({ file, bytes });
  const got = L.newestOfSeries([
    f("R005-1.json", 1717344), f("R006-1.json", 250819), f("R005-2.json"), f("R006-2.json"), f("R004.json"), f("R006.json"),
    f("board.json"), f("index.json"), f("vault/W4.json"), f("vault/W5.json"), f("vault/PENDING-W4.json"),
    f("lastnode/W006/D3.json"), f("lastnode/W007/D3.json"), f("questions/W009.json"), f("questions/W010.json"),
  ]).map((x) => x.file).sort();
  assert.deepEqual(got, ["R006-1.json", "R006-2.json", "R006.json", "board.json", "index.json", "lastnode/W007/D3.json",
    "questions/W010.json", "vault/PENDING-W4.json", "vault/W5.json"].sort());
  assert.deepEqual(L.newestOfSeries([f("lastnode/R2026-11-26.json"), f("lastnode/R2026-12-01.json"), f("lastnode/R2026-11-30.json")]).map((x) => x.file),
    ["lastnode/R2026-12-01.json"], "a dated series: the newest date only");
  // the series key keeps the part number, so week 6's part 2 is never compared with part 1
  assert.equal(L.newestOfSeries([f("R006-1.json", 10), f("R006-2.json", 20)]).length, 2);
});
