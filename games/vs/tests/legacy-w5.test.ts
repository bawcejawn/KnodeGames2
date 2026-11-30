// M-968: VS week 5's published inputs (empty lists, made before VS-9) are recounted as published, so the kit's FC-9
// recount matches and week 5 can go final instead of being held forever.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { game } from "../recorder.ts";
import { LEGACY_INPUTS } from "../legacy.ts";
import * as V from "../math.js";

// sha256 (first 16 hex) of the data in vs/inputs/W5.json on games-data, read Mon 30 Nov 2026.
const PIN = "331402cf3371972c";
const canon = (v: any): string => Array.isArray(v) ? `[${v.map(canon).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v);

test("legacy: only week 5 is listed, and it is the published file's data (pinned hash)", () => {
  assert.deepEqual(Object.keys(LEGACY_INPUTS), ["5"]);
  const w5 = LEGACY_INPUTS[5];
  assert.equal(w5.week, 5);
  assert.equal(Object.keys(w5.rosters).length, 7);
  for (const r of Object.values(w5.rosters) as any[]) {
    assert.equal(r.rows.length, 0);
    assert.equal(r.week, 5);
    assert.ok(V.checkRoster(r).ok, "an empty published list still reads (checkRoster has no minimum)");
  }
  assert.equal(createHash("sha256").update(canon(w5)).digest("hex").slice(0, 16), PIN);
});

test("legacy: week 5's recount returns the published data without reading anything; week 6 still reads", async () => {
  const week5 = { week: 5, start: 1795392000000, end: 1795392000000 + 7 * 86400000 } as any;
  const boom = new Proxy({}, { get: () => { throw new Error("week 5 must not read"); } });
  const got = await game.inputsFor!(week5, boom as any);
  assert.deepEqual(got, LEGACY_INPUTS[5]);
  assert.notEqual(got, LEGACY_INPUTS[5], "a copy, never the frozen constant itself");
  const week6 = { week: 6, start: 1795996800000, end: 1795996800000 + 7 * 86400000 } as any;
  await assert.rejects(() => game.inputsFor!(week6, boom as any), /must not read/);
});
