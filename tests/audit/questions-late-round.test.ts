// tests/audit/questions-late-round.test.ts   (node --import tsx --test)   Questions, Wed 2 Dec 2026.
// The 7 PM round of Wed 2 Dec went on chain 22 minutes after it opened (normal: about 2). Three fixes in the bot:
// 1. while the release run waits, the block history is read into the cache (ctx.warmBlocks = generator "sync"),
// 2. the generator's run time and last lines are logged even when it works,
// 3. a round whose first question goes on chain over 10 minutes late goes on the problems list.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { postPass, paths, tail, LATE_POST_MS } from "../../bot/bot.ts";

const GENESIS = Date.parse("2026-10-19T00:00:00Z"), H = 3_600_000, DAY = 24 * H;
const src = fs.readFileSync(new URL("../../bot/bot.ts", import.meta.url), "utf8");
const gen = fs.readFileSync(new URL("../../questions/generator.ts", import.meta.url), "utf8");

function world(times: string[], doneLabel: string, warm: boolean) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "late-round-"));
  const P = paths(dir);
  fs.mkdirSync(P.questions, { recursive: true });
  fs.writeFileSync(path.join(P.questions, `${doneLabel}.json`), JSON.stringify({ date: doneLabel, week: 4, day: 1, questions: [{ id: "q1", chainId: 90 }] }));
  let i = 0;
  const calls: string[] = [];
  const chain: any = {
    async read(method: string) {
      if (method === "get_state") {
        const t = Date.parse(times[Math.min(i++, times.length - 1)]);
        return { height: "41000000", time: String(t), config: { genesis_time: String(GENESIS), week_length: String(7 * DAY), close_delay: String(12 * H) },
          totals: { weeks_closed: "3", weeks_finalized: "3", next_question_id: 100 } };
      }
      return {};
    },
  };
  const ctx: any = { chain, P, dryRun: false, quiet: true, problems: [], releaseWaitMs: 12 * 60_000,
    generator: (args: string[]) => { calls.push(args[0]); return { ok: false, output: "test stub" }; }, checkpoint: () => {} };
  if (warm) ctx.warmBlocks = () => { calls.push("warm"); return { ok: true, output: "Block history ready: 1,000 blocks up to 41000000." }; };
  return { ctx, calls };
}

test("the release run reads the block history while it waits, then releases the round on the hour", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const w = world(["2026-11-16T23:48:00Z", "2026-11-17T00:00:06Z"], "W004-D1", true);
  const run = postPass(w.ctx, {} as any);
  for (let k = 0; k < 20 && !w.calls.includes("release"); k++) { await new Promise((r) => setImmediate(r)); t.mock.timers.tick(60_000); }
  await run;
  assert.deepEqual(w.calls, ["warm", "release"], "warm-up first, the release after the wait");
});

test("without warmBlocks (tests, PC runs) nothing changes: only the release", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const w = world(["2026-11-16T23:48:00Z", "2026-11-17T00:00:06Z"], "W004-D1", false);
  const run = postPass(w.ctx, {} as any);
  for (let k = 0; k < 20 && !w.calls.includes("release"); k++) { await new Promise((r) => setImmediate(r)); t.mock.timers.tick(60_000); }
  await run;
  assert.deepEqual(w.calls, ["release"]);
});

test("tail(): the last non-empty lines, indented and capped", () => {
  assert.equal(tail("a\n\nb\nc\n", 2), "    b\n    c");
  assert.equal(tail("", 3), "");
  assert.equal(tail("x".repeat(300), 1).length, 204);
});

test("the generator's time and last lines are logged on success; a late first post goes on the problems list", () => {
  assert.equal(LATE_POST_MS, 10 * 60_000);
  assert.match(src, /log\(`  the generator took \$\{Math\.round\(\(Date\.now\(\) - genStart\) \/ 1000\)\} s\$\{g\.ok \? `; its last lines:\\n\$\{tail\(g\.output\)\}` : ""\}`\);/);
  assert.match(src, /const late = before\.time - current\.releaseAt;/);
  assert.match(src, /if \(!saidLate && late > LATE_POST_MS && late < current\.lockTime - current\.releaseAt\)/);
  assert.match(src, /warmBlocks: \(\) => generatorRunner\(P\.dir\)\(\["sync"\]\)/);
  assert.match(gen, /if \(args\.cmd === "sync"\) \{ console\.log\(`Block history ready: /);
});
