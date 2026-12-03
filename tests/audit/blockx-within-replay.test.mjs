// D-1099 (Vault's go/no-go list): the read-only replay of one real week for Within 5 / Within 10. Fake nodes: the
// replay is CLEAN only when both nodes agree on the 9 signers after every target and on the game 18/19 picks, and the
// target's own signer matches the published week file. It never sends (no submit call is reachable from it).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const APP = path.resolve(process.env.APP || ".");
const { replayWeek, reportLines } = await import(path.resolve(APP, "tools/blockx-within-replay.ts"));
const A = "1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", B = "1BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB", P = "1PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP";
const sig = (h) => (h % 3 ? A : B);
const node = (over = {}) => ({
  block: async (h) => ({ signer: over.signer?.(h) ?? sig(h), time: h * 3000 }),
  picks: async (r, g) => over.picks?.(r, g) ?? (g === 18 && r === 2 ? [{ player: P, producer: A, time: 5 }] : []),
});
const wf = { v: 1, week: 6, start: 0, end: 1, game: 12, targets: [1, 2, 3].map((r) => ({ round: r, height: r * 1200, signer: sig(r * 1200), time: r, void: null, picks: [] })).concat([{ round: 4, height: 4800, signer: null, time: 4, void: "no card", picks: [] }]) };

test("both nodes agree on every target: CLEAN, the void target skipped, the within picks counted", async () => {
  const r = await replayWeek(wf, node(), node());
  assert.equal(r.verdict, "CLEAN", r.problems.join("\n"));
  assert.deepEqual([r.targets, r.voidSkipped, r.signersAgree, r.picksAgree], [3, 1, 3, 3]);
  assert.deepEqual(r.withinPicks, [{ game: 18, round: 2, n: 1 }]);
  const lines = reportLines(r);
  assert.ok(lines.includes("VERDICT: CLEAN") && lines.some((l) => /both nodes agree: 3 of 3/.test(l)));
  // RL4 C-2: the report never claims a check it didn't run
  assert.ok(lines.some((l) => /^Shadow-week results: not re-checked here/.test(l)) && !lines.some((l) => /unchanged \(Within picks never reach/.test(l)));
});
test("a disagreement on a later signer, on picks, or a signer unlike the published file: NOT CLEAN, each listed", async () => {
  const r1 = await replayWeek(wf, node(), node({ signer: (h) => (h === 2405 ? B : undefined) }));
  assert.equal(r1.verdict, "NOT CLEAN"); assert.match(r1.problems.join("\n"), /block 2405 \(after target 2400\): the two nodes disagree/);
  const r2 = await replayWeek(wf, node(), node({ picks: (r, g) => (g === 19 && r === 3 ? [{ player: P, producer: B, time: 9 }] : undefined) }));
  assert.match(r2.problems.join("\n"), /round 3: the two nodes disagree about the game 19 picks/);
  const r3 = await replayWeek(wf, node({ signer: (h) => (h === 1200 ? A : undefined) }), node({ signer: (h) => (h === 1200 ? A : undefined) }));
  assert.match(r3.problems.join("\n"), /block 1200: its signer reads differently from the published week file/);
  const r4 = await replayWeek(wf, { ...node(), picks: null }, { ...node(), picks: null });
  assert.match(r4.problems.join("\n"), /Picks contract address is unknown/);
  await assert.rejects(() => replayWeek({ v: 2 }, node(), node()), /not a Block X week file/);
});
test("read-only: the script never names a send, and the npm command exists", () => {
  const src = fs.readFileSync(path.join(APP, "tools/blockx-within-replay.ts"), "utf8");
  assert.doesNotMatch(src, /submit_transaction|signTransaction|sendTransaction|new Signer|PRIVATE_KEY|process\.env/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(APP, "package.json"), "utf8")).scripts["blockx:within-replay"], "tsx tools/blockx-within-replay.ts");
});
