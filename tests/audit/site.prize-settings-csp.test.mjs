// M-987 (Repo Lens 3, Fantasy): every page whose own scripts read the owner's free-prize switch
// (prize-settings/free-prizes.json) must allow https://raw.githubusercontent.com/bawcejawn/KnodeGames2/prize-settings/
// in its connect-src. Without it the GitHub fallback is blocked and the prize line silently disappears.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const WEB = fileURLToPath(new URL("../../web/", import.meta.url));
const READS = /prize-settings\/free-prizes\.json/;
const ALLOW = /connect-src [^;"]*https:\/\/raw\.githubusercontent\.com\/bawcejawn\/KnodeGames2\/prize-settings\//;

test("every page that reads the free-prize switch allows prize-settings/ in its connect-src", () => {
  const readers = [];
  for (const f of fs.readdirSync(WEB).filter((x) => x.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(WEB, f), "utf8");
    const srcs = [...html.matchAll(/<script[^>]*\ssrc="([^"]+\.js)"/g)].map((m) => m[1]).filter((s) => !/^https?:/.test(s));
    const reads = srcs.some((s) => { const p = path.join(WEB, s); return fs.existsSync(p) && READS.test(fs.readFileSync(p, "utf8")); });
    if (!reads) continue;
    readers.push(f);
    assert.match(html, ALLOW, `${f} reads prize-settings/free-prizes.json but its connect-src doesn't allow prize-settings/`);
  }
  assert.ok(readers.includes("lastnode.html"), `expected lastnode.html among the readers, got ${readers.join(", ")}`);
});
