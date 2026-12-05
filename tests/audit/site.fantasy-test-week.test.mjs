// Fantasy's free test week banner (owner, 14 Nov 2026: week 4 free test, week 5 from Sun 22 Nov 7 PM ET first real week).
// Runs nav.js with a tiny fake page at chosen times. Run: TZ=UTC node --test tests/audit/site.fantasy-test-week.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const NAV = fs.readFileSync(`${APP}/web/nav.js`, "utf8");

function run(page, iso) {
  const kids = [];
  const mk = (tag) => ({ tag, className: "", attrs: {}, parts: [], textContent: "",
    setAttribute(k, v) { this.attrs[k] = v; }, append(...x) { this.parts.push(...x); }, addEventListener() {} });
  const main = { prepend: (n) => kids.unshift(n), append: () => {} /* #72 share line: not a banner */, querySelector: (sel) => kids.find((k) => sel.split(".").filter(Boolean).every((c) => k.className.split(" ").includes(c))) || null };
  const document = { querySelector: (s) => (s === "main" ? main : null), getElementById: () => null, createElement: mk };
  const RealDate = Date, t = RealDate.parse(iso);
  const FakeDate = class extends RealDate { static now() { return t; } };
  vm.runInNewContext(NAV, { document, location: { pathname: `/${page}` }, Date: FakeDate, window: {} });
  return kids.map((k) => [k.className, (k.parts[0] && k.parts[0].textContent) + (k.parts[1] || "")]);
}
const fx = (page, iso) => run(page, iso).filter(([c]) => c.includes("fx-test-week"));

test("no Fantasy banner on any page, at any time (owner, Sat 21 Nov: the 'Fantasy Producers' warning goes)", () => {
  for (const p of ["fantasy.html", "index.html", "games.html", "race.html", "blockx.html", "stake.html", "golf.html"])
    for (const t of ["2026-11-16T00:00:00Z", "2026-11-21T12:00:00Z", "2026-11-28T12:00:00Z"]) assert.equal(fx(p, t).length, 0, `${p} at ${t}`);
  assert.doesNotMatch(NAV, /fx-test-week|Fantasy Producers: free play|FX_FROM|FX_UNTIL/);
});

test("the week 4/5 test-week note and its timer are gone (weeks 4 and 5 are over); the games list says staking is open", () => {
  const h = fs.readFileSync(`${APP}/web/fantasy.html`, "utf8"), g = JSON.parse(fs.readFileSync(`${APP}/web/games.json`, "utf8"));
  assert.doesNotMatch(h, /fx-testweeks|free test week|Weeks 4 and 5 are free play|planned for Mon 30 Nov|Test weeks/);
  assert.doesNotMatch(fs.readFileSync(`${APP}/web/fantasy.js`, "utf8"), /TEST_WEEK_ENDS|fx-testweeks/);
  const f = (g.games || g).find((x) => x.id === "fantasy");
  assert.match(f.line, /Staking is open: a stake counts from the next week\.$/);   // M-917 (a): week 6 has started
  assert.doesNotMatch(f.line, /Test weeks/);
});

test("nav.js adds no banner at all: nothing in the old test week, nothing in weeks 4 and 5", () => {
  for (const t of ["2026-11-12T12:00:00Z", "2026-11-16T00:00:00Z", "2026-11-25T12:00:00Z"]) for (const p of ["fantasy.html", "index.html", "games.html"]) assert.equal(run(p, t).length, 0, `${p} at ${t}`);
});
