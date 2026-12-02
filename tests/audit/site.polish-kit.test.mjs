// D-1081 page polish pass (UI Hub, Tue 1 Dec 2026): the shared kg- pieces live in hub-ui.css (linked on every page),
// use only the site's colour variables, and keep the rules from claude/uihub/POLISH-PATTERNS-2026-12-02.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const css = fs.readFileSync(new URL("../../web/hub-ui.css", import.meta.url), "utf8");
const kit = css.slice(css.indexOf("D-1081 page polish kit"), css.indexOf("Pick status (D-742"));

test("polish kit: every shared piece is in hub-ui.css", () => {
  for (const c of [".kg-card", ".kg-next", ".kg-rows", ".kg-who", ".kg-more", ".kg-bar", ".kg-grid", ".kg-banner", ".kg-meter"]) assert.ok(kit.includes(c + " "), c);
});
test("polish kit: names never break letter by letter; tables stack on phones; the More fold opens to 52 px rows", () => {
  assert.match(kit, /\.kg-who \{[^}]*white-space: nowrap;[^}]*text-overflow: ellipsis;/);
  assert.match(kit, /\.kg-rows td \{[^}]*word-break: normal;/);
  assert.match(kit, /@media \(max-width: 559px\) \{\s*\.kg-rows thead \{ display: none; \}/);
  assert.match(kit, /\.kg-more > summary \{ min-height: 52px;/);
  assert.match(kit, /\.kg-grid > label \{[^}]*min-height: 52px;/);
  assert.match(kit, /\.kg-next \.btn \{ min-height: 48px; width: 100%;/);
});
test("polish kit: colours come from the site's variables only (light and dark follow the theme)", () => {
  assert.doesNotMatch(kit, /#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  assert.doesNotMatch(kit, /!important/);
});
