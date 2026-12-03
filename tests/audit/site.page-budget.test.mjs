// Speed (owner, Wed 2 Dec 7:40 PM: "nothing on the platform should load slow"): every page has a first-load budget.
// tests/audit/page-budget.json gives each web/*.html page a cap on its <script> tags and on the KB of the site's own
// scripts and stylesheets it names (today's figure + 10%, from tools/ci/page-budget.mjs --write).
// A page over its line fails here: make it lighter, or raise its line on purpose in the same PR and say why.
// A new page needs its own line (run `node tools/ci/page-budget.mjs`, add the figures + 10%).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { measure, pages } from "../../tools/ci/page-budget.mjs";

const budget = JSON.parse(fs.readFileSync(new URL("./page-budget.json", import.meta.url), "utf8"));

test("every page has a budget line, and no line is left for a page that is gone", () => {
  const list = pages();
  for (const p of list) assert.ok(budget[p], `${p}: add a line to tests/audit/page-budget.json (node tools/ci/page-budget.mjs)`);
  for (const p of Object.keys(budget)) assert.ok(list.includes(p), `${p}: page is gone, remove its line`);
});

test("no page loads more scripts or more of its own KB than its budget", () => {
  for (const p of pages()) {
    const m = measure(p), b = budget[p];
    if (!b) continue;
    assert.ok(m.scripts <= b.scripts, `${p}: ${m.scripts} scripts, budget ${b.scripts}`);
    assert.ok(m.ownKB <= b.ownKB, `${p}: ${m.ownKB} KB of own scripts/styles, budget ${b.ownKB}`);
  }
});

