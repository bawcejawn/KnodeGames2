// Admin page follow-up (Library M-629): wording and calendar lines agreed after #120.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIONS } from "../../ops/admin/actions.ts";
import { RECORDERS, readCalendar } from "../../ops/admin/health.ts";

const A = (id: string) => ACTIONS.find((a) => a.id === id)!;

test("M-629 (a): a vault game-apply counts from the next vault week, Sunday 7 PM ET", () => {
  assert.equal(A("vault-game-apply").timing, "At once; stakes count from the next vault week (Sunday 7 PM ET)");
});

test("M-629 (c): upgrade-clear says why it's needed and no longer says it lapses by itself", () => {
  const a = A("picks-upgrade-clear");
  assert.match(a.what, /^Clears the announced v2 code hash\. Needed before the Picks owner-propose, which refuses while an upgrade is announced\. v2 is already uploaded \(Sun 22 Nov\)\./);
  assert.doesNotMatch(`${a.what} ${a.when}`, /lapses by itself/);
  assert.deepEqual(a.args, ["upgrade-clear", "--mainnet", "--code", "92d555d0"], "the command is unchanged");
});

test("M-629 (d): the recorders' run times (Combo :22; Last Node at the Worker's :07, :22, :37)", () => {
  const R = (id: string) => RECORDERS.find((r) => r.id === id)!.runs;
  assert.match(R("combo"), /hourly at :22/);
  assert.match(R("lastnode"), /:07, :22 and :37/);
});

test("M-629 (b), (e) and Q4: the calendar's new lines", () => {
  const { error, calendar } = readCalendar(".");
  assert.equal(error, "");
  const find = (re: RegExp) => calendar.items.find((x: any) => re.test(x.what));
  const accept = find(/Picks owner-accept/);
  assert.deepEqual([accept.date, accept.time, accept.kind, accept.card], ["2026-12-02", "From the propose time + 48 h", "chain", "picks-owner-accept"]);
  assert.match(accept.what, /NEW_OWNER_WIF in \.env for this one command only\. Dry run to Vault\./);
  const v16 = find(/vaultGames entry for game 16/);
  assert.deepEqual([v16.date, v16.time, v16.kind], ["2026-11-30", "After step 5", "merge"]);
  assert.match(v16.what, /Needed before Mon 7 Dec 7 AM/);
  const worker = find(/Cloudflare Worker/);
  assert.equal(worker.time, "Start 7:10 PM, Deploy 7:13 to 7:16 PM");
  for (const it of calendar.items) if (it.card) assert.ok(A(it.card), it.card);
});

test("M-655: Combo's switches are a guide in the Combo area (variables, not a command) and a past calendar line", async () => {
  const { AREAS } = await import("../../ops/admin/actions.ts");
  const g = AREAS.find((a) => a.id === "combo")!.guides![0];
  assert.match(g.title, /done Wed 25 Nov; kept as the record/);
  assert.match(g.intro!, /GitHub variables, not a command/);
  const steps = g.steps.join(" ");
  for (const re of [/COMBO_RULER_FROM_WEEK = 6/, /RACE_RULER_FROM_WEEK = 4/, /COMBO_ENABLED = true/, /Combo Card recorder/, /COMBO_ENABLED = false/, /Never change COMBO_RULER_FROM_WEEK/]) assert.match(steps, re);
  assert.equal(g.link.url, "https://github.com/bawcejawn/KnodeGames2/settings/variables/actions");
  assert.ok(!ACTIONS.some((a) => a.area === "combo" && a.sends), "no send card for the switches");
  const { calendar } = readCalendar(".");
  const line = calendar.items.find((x: any) => /Combo's switches/.test(x.what));
  assert.deepEqual([line.date, line.kind, line.card], ["2026-11-25", "github", undefined]);
  assert.match(line.what, /done; kept as the record/);
});
