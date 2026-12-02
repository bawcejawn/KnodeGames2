// UI Hub (M-889 item 6; owner D-957: socials are X @KnodeGames, no Telegram): the X link in every footer and on Home.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const dir = new URL("../../web/", import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, dir), "utf8");
const X = '<a href="https://x.com/KnodeGames" target="_blank" rel="noopener">Knode Games on X</a>';

test("every footer links Knode Games on X; Home has it in its links too; no Telegram link anywhere", () => {
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".html"))) {
    const h = read(f);
    assert.doesNotMatch(h, /href="https?:\/\/(t\.me|telegram\.)/i, `${f}: no Telegram link`);
    const foot = (h.match(/<span class="foot-links">[^\n]*?<\/span>/) || [""])[0];
    if (!foot) continue;
    assert.ok(foot.includes(X), `${f}: footer`);
    n++;
  }
  assert.ok(n >= 25, `pages with a footer: ${n}`);
  assert.match(read("index.html"), /<li><a href="https:\/\/x\.com\/KnodeGames" target="_blank" rel="noopener"><b>Follow on X<\/b><span>Knode Games news, on X\.<\/span><\/a><\/li>/);
});
