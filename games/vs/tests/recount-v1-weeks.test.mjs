// Review R-95-1: the kit recounts a published week's inputs every run (FC-9) and holds the week if they differ. Weeks 6 and
// 7 were published with version-1 rosters (games-data vs/inputs/W6.json, W7.json, copied here byte for byte): rebuilding
// them must give the same rosters, so the Skip change (D-1125) can never hold a started week. Week 8 on is version 2.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as V from "../math.js";
import { WEEK0, WEEK_MS } from "../../overunder/math.js";

for (const w of [6, 7]) {
  test(`week ${w} (published v1) recounts to the same rosters, as inputsFor builds them`, () => {
    const pub = JSON.parse(fs.readFileSync(new URL(`./fixtures/W${w}-inputs.json`, import.meta.url), "utf8")).data;
    const days = Object.keys(pub.rosters);
    assert.equal(days.length, 7);
    for (const d of days) {
      const p = pub.rosters[d];
      assert.equal(p.v, 1);
      const again = V.makeRoster({ week: p.week, day: p.day, pool: p.pool, producers: p.rows, madeAt: p.madeAt, v: V.rosterVersionOf(p.week) });
      assert.deepEqual(again, p, `day ${d}`);
      assert.deepEqual(V.makeRoster({ week: p.week, day: p.day, pool: p.pool, producers: p.rows, madeAt: p.madeAt }), p, "no v given: still v1");
    }
  });
}

test("the version is fixed by the week: up to 7 is v1, 8 on is v2; the page banner date is week 8's Monday", () => {
  assert.equal(V.V2_FROM_WEEK, 8);
  for (const w of [1, 5, 6, 7]) assert.equal(V.rosterVersionOf(w), 1);
  for (const w of [8, 9, 20]) assert.equal(V.rosterVersionOf(w), 2);
  assert.equal(WEEK0 + V.V2_FROM_WEEK * WEEK_MS, Date.UTC(2026, 11, 14));
  const js = fs.readFileSync(new URL("../../../web/vs.js", import.meta.url), "utf8");
  assert.match(js, /const SKIP_FROM = Date\.UTC\(2026, 11, 14\);/, "move the banner date with V2_FROM_WEEK");
});
