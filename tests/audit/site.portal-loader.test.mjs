// Portal PR 1 (D-1072): the phone-wallet loader. Offline. Pins: the vendored file matches its hash (manifest, loader,
// disk), no page loads the loader yet, the loader adds no inline script / eval / innerHTML, telemetry is off, the project
// id is the one public id, and clear() removes only WalletConnect keys.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import vm from "node:vm";

const APP = process.env.APP || ".";
const read = (p) => fs.readFileSync(`${APP}/${p}`, "utf8");
const man = JSON.parse(read("web/vendor/walletconnect-sign-client.manifest.json"));
const loader = read("web/portal-loader.js");

test("the vendored WalletConnect file matches the manifest and the loader's hash", () => {
  const buf = fs.readFileSync(`${APP}/web/vendor/${man.file}`);
  assert.equal(crypto.createHash("sha384").update(buf).digest("base64"), man.sha384);
  assert.equal(crypto.createHash("sha256").update(buf).digest("hex"), man.sha256);
  assert.ok(loader.includes(`"sha384-${man.sha384}"`));
  assert.ok(loader.includes(`vendor/${man.file}`));
  assert.match(man.version, /^\d+\.\d+\.\d+$/);
  assert.ok(buf.length < 600 * 1024, "one small file (under 600 KB)");
});

test("the vendored file has no eval or Function constructor of its own", () => {
  const src = read(`web/vendor/${man.file}`);
  assert.doesNotMatch(src, /\beval\(/);
  assert.doesNotMatch(src, /new Function\(/);
});

test("no page or script loads the loader yet (the sheet and the signing come in later PRs)", () => {
  for (const f of fs.readdirSync(`${APP}/web`)) {
    if (!/\.(html|js)$/.test(f) || f === "portal-loader.js") continue;
    assert.doesNotMatch(read(`web/${f}`), /portal-loader|KPortal|walletconnect/i, f);
  }
});

test("the loader: no inline script, no eval, no innerHTML, telemetry off, one public project id, our own page as the app", () => {
  assert.doesNotMatch(loader, /innerHTML|insertAdjacentHTML|eval\(|new Function|document\.write|\.textContent\s*=\s*["`]/);
  assert.match(loader, /telemetryEnabled: false/);
  assert.match(loader, /url: "https:\/\/knodegames\.com"/);
  assert.equal([...loader.matchAll(/[0-9a-f]{32}/g)].length, 1);
  assert.match(loader, /const CHAIN = null;/, "the chain id is pinned only after the real-phone test");
  assert.ok(!/signAndSend|signMessage|prepareTransaction/i.test(loader), "no signing methods here (Vault 6)");
});

function world() {
  const removed = [], dbs = [], store = { "wc@2:client:0.3//session": "x", "WCM_VERSION": "1", "kg-guest": "keep", "kwallet": "keep" };
  const ls = store; // a plain object whose keys are the stored keys; removeItem is not enumerable, like the real one
  Object.defineProperty(ls, "removeItem", { enumerable: false, value: (k) => { removed.push(k); delete store[k]; } });
  const win = { localStorage: ls, indexedDB: { deleteDatabase: (n) => dbs.push(n) } };
  const scripts = [];
  const document = { createElement: () => { const s = { remove() {}, }; scripts.push(s); return s; }, head: { appendChild: (s) => { s.__in = true; } } };
  win.document = document; win.window = win;
  vm.runInNewContext(loader, { window: win, document, Object, Promise, Error, RegExp });
  return { win, removed, dbs, store, scripts };
}

test("clear() removes only WalletConnect keys and the WalletConnect database", () => {
  const w = world();
  w.win.KPortal.clear();
  assert.deepEqual(w.removed.sort(), ["WCM_VERSION", "wc@2:client:0.3//session"]);
  assert.equal(w.store["kg-guest"], "keep"); assert.equal(w.store.kwallet, "keep");
  assert.deepEqual(w.dbs, ["WALLET_CONNECT_V2_INDEXED_DB"]);
});

test("load() adds one script with the hash, from our own file, and rejects plainly on error", async () => {
  const w = world();
  const p = w.win.KPortal.load();
  const s = w.scripts[0];
  assert.equal(s.src, w.win.KPortal.FILE); assert.equal(s.integrity, w.win.KPortal.SRI); assert.equal(s.crossOrigin, "anonymous");
  assert.equal(w.win.KPortal.load(), p, "a second call reuses the same load");
  s.onerror();
  await assert.rejects(p, /did not load/);
  w.win.KPortal.load(); assert.equal(w.scripts.length, 2, "after an error it tries again");
  w.win.KWC = { SignClient: {} }; w.scripts[1].onload();
});

test("clientOptions(): public id, telemetry off", () => {
  const o = world().win.KPortal.clientOptions();
  assert.equal(o.telemetryEnabled, false); assert.equal(o.projectId, "3450f4e88807ee3ac810201924215583"); assert.equal(o.metadata.url, "https://knodegames.com");
});
