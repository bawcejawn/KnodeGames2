// UI Hub (M-889 item 6): the sitemap lists every game page, so search engines find Golf, Bracket and Survivor too.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (f) => fs.readFileSync(new URL("../../" + f, import.meta.url), "utf8");

test("sitemap.xml lists every game page in games.json that has its own page", () => {
  const map = read("web/sitemap.xml");
  const games = JSON.parse(read("web/games.json")).games;
  const pages = new Set(games.map((g) => g && g.href).filter((h) => typeof h === "string" && /^[a-z]+\.html$/.test(h) && fs.existsSync(new URL("../../web/" + h, import.meta.url))));
  assert.ok(pages.size >= 8, `game pages: ${[...pages].join(", ")}`);
  for (const h of pages) assert.match(map, new RegExp(`<loc>https://knodegames\\.com/${h.replace(".", "\\.")}</loc>`), h);
  for (const h of ["golf.html", "bracket.html", "survivor.html"]) assert.match(map, new RegExp(`/${h.replace(".", "\\.")}</loc>`), h);
});
