// RL6 audit (2 Dec 2026, item 2): every page script must parse the way the browser loads it. #276 shipped a second
// `let BATCH` in web/overunder.js and the More or Fewer page never ran. tools/ci/web-parse.mjs checks the published site.
// Run: node --test tests/audit/ci-web-parse.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkWeb } from "../../tools/ci/web-parse.mjs";

function site(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kg-web-parse-test-"));
  for (const [f, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), body);
  }
  try { return checkWeb(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const page = (...tags) => `<!doctype html><html><body>${tags.join("\n")}</body></html>`;

test("the published site: every page script parses the way the browser loads it", () => {
  const r = spawnSync(process.execPath, ["tools/ci/web-parse.mjs"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});

test("the #276 bug: a let declared twice in a module page script fails, with its line", () => {
  const p = site({
    "a.html": page(`<script type="module" src="a.js"></script>`),
    "a.js": `import { x } from "./m.js";\nconst BATCH = 10;\nlet BATCH = null;\nexport {};\n`,
    "m.js": `export const x = 1;\n`,
  });
  assert.equal(p.length, 1, p.join("\n"));
  assert.match(p[0], /^web\/a\.js: SyntaxError: Identifier 'BATCH' has already been declared \(line 3\) \[as a module\]$/);
});

test("a repeated declaration or a syntax error in a classic script fails, with its line", () => {
  const p = site({
    "a.html": page(`<script src="a.js"></script>`, `<script src="b.js"></script>`),
    "a.js": `var ok = 1;\nconst k = 1;\nconst k = 2;\n`,
    "b.js": `function f( {\n`,
  });
  assert.equal(p.length, 2, p.join("\n"));
  assert.match(p[0], /^web\/a\.js: SyntaxError: Identifier 'k' has already been declared \(line 3\) \[as a classic script\]$/);
  assert.match(p[1], /^web\/b\.js: SyntaxError: .* \[as a classic script\]$/);
});

test("import/export in a file a page loads as a classic script fails; the same file as a module passes", () => {
  const code = `import { x } from "./m.js";\nexport const y = x;\n`;
  assert.match(site({ "a.html": page(`<script src="a.js"></script>`), "a.js": code, "m.js": "export const x = 1;" }).join("\n"),
    /web\/a\.js: SyntaxError: Cannot use import statement outside a module .*\[as a classic script\]/);
  assert.deepEqual(site({ "a.html": page(`<script type="module" src="a.js"></script>`), "a.js": code, "m.js": "export const x = 1;" }), []);
});

test("a file a module imports is parsed as a module too (also through a games/ subfolder and import())", () => {
  const ok = site({
    "a.html": page(`<script type="module" src="a.js"></script>`),
    "a.js": `import { x } from "./games/g/math.js";\nimport("./lazy.js");\n`,
    "games/g/math.js": `export const x = await Promise.resolve(1);\n`,
    "lazy.js": `export default 1;\n`,
  });
  assert.deepEqual(ok, []);
  const bad = site({
    "a.html": page(`<script type="module" src="a.js"></script>`),
    "a.js": `import { x } from "./games/g/math.js";\n`,
    "games/g/math.js": `export const x = 1;\nexport const x = 2;\n`,
  });
  assert.match(bad.join("\n"), /web\/games\/g\/math\.js: SyntaxError: .*'x'.*\[as a module\]/);
});

test("two classic scripts on one page that both declare the same const clash; as modules they don't", () => {
  const p = site({
    "a.html": page(`<script src="one.js"></script>`, `<script src="two.js"></script>`),
    "one.js": `const SHARED = 1;\n`,
    "two.js": `let SHARED = 2;\n`,
  });
  assert.equal(p.length, 1, p.join("\n"));
  assert.match(p[0], /^web\/a\.html: web\/two\.js clashes with a script loaded before it \(web\/one\.js\): Identifier 'SHARED' has already been declared$/);
  assert.deepEqual(site({
    "a.html": page(`<script type="module" src="one.js"></script>`, `<script type="module" src="two.js"></script>`),
    "one.js": `const SHARED = 1;\n`, "two.js": `let SHARED = 2;\n`,
  }), []);
  // `var` twice is allowed by the browser, and nothing in the scripts runs during the check.
  assert.deepEqual(site({
    "a.html": page(`<script src="one.js"></script>`, `<script src="two.js"></script>`),
    "one.js": `var v = 1; document.body.remove();\n`, "two.js": `var v = 2; while (true) {}\n`,
  }), []);
});

test("inline scripts are checked; JSON and off-site scripts are skipped; a missing local script fails", () => {
  const p = site({
    "a.html": page(`<script>let a = 1; let a = 2;</script>`, `<script type="application/ld+json">{ "not": js }</script>`,
      `<script src="https://cdn.example/x.js"></script>`, `<script src="gone.js"></script>`,
      `<!-- <script src="commented-out.js"></script> -->`),
  });
  assert.equal(p.length, 2, p.join("\n"));
  assert.match(p.join("\n"), /web\/a\.html: loads web\/gone\.js, which does not exist/);
  assert.match(p.join("\n"), /web\/a\.html inline script #1: SyntaxError: Identifier 'a' has already been declared/);
});
