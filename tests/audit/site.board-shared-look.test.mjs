// D-1103 (owner, 3 Dec): one board look for every game; Daily Questions a step larger; empty-on-purpose boards say so.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const css = fs.readFileSync("web/board.css", "utf8");

test("board.css: kb-lg makes the board a step larger; kb-empty is one plain line; site variables only", () => {
  assert.match(css, /\.kb\.kb-lg table\.hist \{ font-size: 16px; \}/);
  assert.match(css, /\.kb \.kb-empty \{[^}]*border: 1px dashed var\(--line\)[^}]*color: var\(--muted\)/);
  const added = css.slice(css.indexOf("/* D-1103"));
  assert.doesNotMatch(added, /#[0-9a-fA-F]{3,8}\b|rgba?\(/);
});

test("a kb-lg board renders larger than a normal one at the same width", () => {
  const dom = new JSDOM(`<!doctype html><style>${css}</style><div class="kb" id="a"><table class="hist"><tr><td>1</td></tr></table></div><div class="kb kb-lg" id="b"><table class="hist"><tr><td>1</td></tr></table></div>`);
  const d = dom.window.document, fs_ = (id) => dom.window.getComputedStyle(d.querySelector(`#${id} table`)).fontSize;
  assert.equal(fs_("a"), "14px");
  assert.equal(fs_("b"), "16px");
});
