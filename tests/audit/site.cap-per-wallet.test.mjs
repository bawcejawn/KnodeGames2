// D-1073 (owner, Tue 1 Dec 2026; SEC-11 accepted): the Rules view says plainly that the 10 VHP cap counts per wallet.
// Vault's words, in the shared "The week closes" box, once; Vault's Card 3 paragraph itself is unchanged.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const home = fs.readFileSync(new URL("../../web/index.html", import.meta.url), "utf8");

test("Rules: 'The 10 VHP cap counts per wallet.' once, inside The week closes", () => {
  assert.equal(home.split("The 10 VHP cap counts per wallet.").length - 1, 1);
  const box = home.slice(home.indexOf("<h3>The week closes</h3>"), home.indexOf("<h3>Collect your reward</h3>"));
  assert.match(box, /<p>The 10 VHP cap counts per wallet\.<\/p><\/li>/);
});
