// Never-void plan (D-1038) C3: the hand-run Bracket rehearsal can never publish or touch a secret.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const y = fs.readFileSync(new URL("../../.github/workflows/bracket-rehearse.yml", import.meta.url), "utf8");
const body = y.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");

test("bracket-rehearse.yml: started only by hand, read-only, no secrets", () => {
  assert.match(body, /^on:\n  workflow_dispatch:\n/m, "only workflow_dispatch");
  assert.doesNotMatch(body, /schedule:|push:|pull_request/, "no other trigger");
  const perms = [...body.matchAll(/permissions:\n((?:\s+\w[\w-]*: \w+\n)+)/g)].map((m) => m[1].trim());
  assert.ok(perms.length >= 1 && perms.every((p) => p === "contents: read"), "every permissions block is contents: read only");
  assert.doesNotMatch(body, /secrets\./, "no secret");
});

test("bracket-rehearse.yml: nothing is pushed or uploaded, and the week is passed only as an environment value", () => {
  assert.doesNotMatch(body, /git push|upload-artifact|gh api|curl /, "no push, upload or API call");
  assert.match(body, /persist-credentials: false/);
  for (const m of body.matchAll(/run: \|?\n?([\s\S]*?)(?=\n      - |\n\S|$)/g)) assert.doesNotMatch(m[1].split(/\n\s+env:/)[0], /inputs\./, "the input never appears inside a run script");
  assert.match(body, /BRACKET_REHEARSE_WEEK: \$\{\{ inputs\.week \}\}/);
  assert.match(body, /BRACKET_REHEARSE_OUT: \$\{\{ runner\.temp \}\}\/rehearsal/);
  assert.match(body, /BRACKET_OUT: \$\{\{ runner\.temp \}\}\/unused-out/, "the real output folder is never the games-data folder");
});

test("watch.yml: the Bracket test alert's week comes only from a hand-started run, as an environment value", () => {
  const w = fs.readFileSync(new URL("../../.github/workflows/watch.yml", import.meta.url), "utf8");
  assert.match(w, /WATCH_BRACKET_TEST_WEEK: \$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.bracket_test_week \|\| '' \}\}/);
  assert.equal((w.match(/inputs\.bracket_test_week/g) || []).length, 1, "used once, in env only");
});
