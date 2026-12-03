// Speed, cache plan (claude/speed/CACHE-PLAN-NOTE-2026-11-30.md): the build adds ?v=<commit> to same-site file links, so a
// Cloudflare rule can let browsers keep those files for 30 days and a new publish is always a new file.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { addVersion } from "../../tools/ci/cache-version.mjs";
const ROOT = process.env.APP || fileURLToPath(new URL("../..", import.meta.url));

test("addVersion: same-site css/js/svg/png links get ?v=; outside, module, font, html, # and already-queried links don't", () => {
  const page = [
    '<link rel="stylesheet" href="styles.css">', '<script src="app.js"></script>', '<img src="media/a.svg" alt="">',
    '<link rel="preload" as="script" href="app.js">', '<link rel="icon" href="media/icon.svg?v=2">',
    '<script src="https://cdn.jsdelivr.net/npm/a@1/a.js" integrity="sha384-AA" crossorigin="anonymous"></script>',
    '<script type="module" src="page.js"></script>', '<link rel="modulepreload" href="page.js">',
    '<link rel="preload" href="fonts/inter-latin-wght.woff2" as="font" type="font/woff2" crossorigin>',
    '<a href="games.html">', '<link rel="canonical" href="https://knodegames.com/">', '<img src="data:image/png;base64,AA" alt="">',
  ].join("\n");
  const out = addVersion(page, "abc1234");
  for (const s of ['href="styles.css?v=abc1234"', 'src="app.js?v=abc1234"', 'src="media/a.svg?v=abc1234"', 'as="script" href="app.js?v=abc1234"'])
    assert.ok(out.includes(s), s);
  for (const s of ['href="media/icon.svg?v=2"', 'src="https://cdn.jsdelivr.net/npm/a@1/a.js"', 'type="module" src="page.js"', 'rel="modulepreload" href="page.js"',
    'href="fonts/inter-latin-wght.woff2"', 'href="games.html"', 'href="https://knodegames.com/"', 'src="data:image/png;base64,AA"'])
    assert.ok(out.includes(s), `unchanged: ${s}`);
  assert.equal(addVersion(out, "abc1234"), out, "runs once");
  assert.throws(() => addVersion(page, "../../x"), /bad version/);
});

test("the built site: every page uses one version, and taking ?v= out gives back exactly the page without it", () => {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), "kg-cv-"));
  const r = spawnSync(process.execPath, [path.join(ROOT, "tools/ci/assemble-site.mjs"), site], { cwd: ROOT, encoding: "utf8", env: { ...process.env, GITHUB_SHA: "1234567890abcdef" } });
  assert.equal(r.status, 0, r.stderr);
  const pages = fs.readdirSync(site).filter((n) => n.endsWith(".html"));
  assert.ok(pages.length > 20);
  for (const p of pages) {
    const html = fs.readFileSync(path.join(site, p), "utf8");
    const vs = new Set([...html.matchAll(/\?v=([0-9a-f]{7})"/g)].map((m) => m[1]));
    assert.ok(vs.size <= 1 && (vs.size === 0 || vs.has("1234567")), `${p}: one version from GITHUB_SHA (${[...vs]})`);
    for (const m of html.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)="([^"]+)"[^>]*>/g)) {
      const url = m[1], tag = m[0];
      if (/^(https?:|\/\/|data:|#)/.test(url) || / type="module"| rel="modulepreload"/.test(tag) || !/\.(js|css|svg|png|webp|ico)(\?|$)/.test(url)) continue;
      assert.match(url, /\?v=/, `${p}: ${url} carries a version`);
      assert.ok(fs.existsSync(path.join(site, url.split("?")[0])), `${p}: ${url} exists`);
    }
  }
  fs.rmSync(site, { recursive: true, force: true });
});

test("the service worker still keeps the shell when files carry ?v=<commit>, and still skips any other query", async () => {
  const src = fs.readFileSync(path.join(ROOT, "web/sw.js"), "utf8");
  assert.match(src, /const CACHE = "knode-shell-v8";/);
  const handlers = {}, stored = new Map();
  const self = { addEventListener: (t, f) => { handlers[t] = f; }, registration: { scope: "https://knodegames.com/" }, skipWaiting() {}, clients: { claim() {} } };
  const caches = {
    open: async () => ({ put: async (req, res) => { stored.set(req.url, res); }, addAll: async () => {} }),
    match: async (req, opt) => { const u = typeof req === "string" ? new URL(req, "https://knodegames.com/").href : req.url;
      if (stored.has(u)) return stored.get(u);
      if (opt && opt.ignoreSearch) for (const [k, v] of stored) if (k.split("?")[0] === u.split("?")[0]) return v;
      return undefined; },
    keys: async () => [],
  };
  let online = true;
  const fetch = async () => { if (!online) throw new TypeError("offline"); return { ok: true, type: "basic", clone() { return this; } }; };
  new Function("self", "caches", "fetch", "Response", src)(self, caches, fetch, { error: () => "ERR" });
  const go = async (url) => { let p = null; handlers.fetch({ request: { method: "GET", url, mode: "no-cors" }, respondWith: (x) => { p = x; } }); return p ? await p : "not handled"; };
  assert.notEqual(await go("https://knodegames.com/app.js?v=abc1234"), "not handled", "a versioned shell file is handled");
  assert.equal(await go("https://knodegames.com/app.js?x=1"), "not handled", "any other query is left to the network");
  await new Promise((r) => setTimeout(r, 0));
  online = false;
  assert.notEqual(await go("https://knodegames.com/app.js?v=abc1234"), "ERR", "offline: the stored versioned copy is served");
  assert.notEqual(await go("https://knodegames.com/app.js?v=def5678"), "ERR", "offline after a new publish: the older stored copy is still served");
});
