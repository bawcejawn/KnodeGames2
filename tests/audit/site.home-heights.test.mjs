// UI Hub M-904 item 6: Home keeps space for the boxes that fill in late (layout shift), only while they are empty.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const APP = process.env.APP || fileURLToPath(new URL("../..", import.meta.url));
const css = fs.readFileSync(path.join(APP, "web/hub-ui.css"), "utf8");
const html = fs.readFileSync(path.join(APP, "web/index.html"), "utf8");

test("each late-filling Home box has a min-height while empty, and the box exists on Home", () => {
  for (const id of ["band", "open-questions", "locked-questions", "ticker", "results-list"]) {
    assert.match(css, new RegExp(`#${id}:empty \\{ min-height: \\d+px; \\}`), id);
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.doesNotMatch(css.slice(css.indexOf("layout shift; UI Hub")), /#[a-z-]+ \{ min-height/, "only :empty boxes get reserved space");
});
