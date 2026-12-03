// Fantasy uses the site's one countdown (owner bot review bug 2, Wed 2 Dec 2026): the bots saw Fantasy count down
// differently from Block X and Combo at the same moment. Fantasy now takes its wording, rounding and clock from
// web/countdown.js (KCountdown, UI Hub #324) for both the hero ("Next lineup lock") and the team sheet ("Locks in").
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const js = fs.readFileSync(`${APP}/web/fantasy.js`, "utf8"), html = fs.readFileSync(`${APP}/web/fantasy.html`, "utf8");
const K = createRequire(import.meta.url)(`${APP}/web/countdown.js`);

test("fantasy.html loads countdown.js before fantasy.js", () => {
  const a = html.indexOf('<script src="countdown.js"></script>'), b = html.indexOf('<script type="module" src="fantasy.js"></script>');
  assert.ok(a > 0 && b > a, "countdown.js must load before fantasy.js");
});

test("both Fantasy lock times use KCountdown; no own seconds clock, no 1-second timer", () => {
  assert.match(js, /if \(K && typeof K\.text === "function"\) \{ const t = K\.text\(lockMs, K\.now\(\)\);/);
  assert.match(js, /\$\("fx-kick"\)\.textContent = left\(lock\);/);
  assert.match(js, /el\("b", \{ text: left\(lock\) \}\)/);
  assert.doesNotMatch(js, /const clock = \(ms\)/);
  assert.doesNotMatch(js, /\}, 1000\);/);
});

test("Fantasy's words are the shared words without 'in'/'on'", () => {
  const left = (lockMs, now) => { const t = K.text(lockMs, now); return t ? t.replace(/^(in|on) /, "") : "Locked"; };
  const now = Date.UTC(2026, 11, 2, 22, 0, 0);
  assert.equal(left(now + 28 * 60000 + 30000, now), "28 min");
  assert.equal(left(now + 65 * 60000, now), "1 h 5 min");
  assert.equal(left(now + 20000, now), "under a minute");
  assert.equal(left(now - 1, now), "Locked");
  assert.match(left(now + 3 * 864e5, now), /^Sat .*PM ET$/);
});

// RL6 CHANGE (7:15 PM): lock times in ET only, and no second time when the lock is more than a day away.
test("Fantasy's clock times are ET, and the sheet drops 'at <time>' past a day out", () => {
  assert.match(js, /const hm = \(t\) => \{ try \{ return new Date\(t\)\.toLocaleTimeString\("en-US", \{ hour: "numeric", minute: "2-digit", timeZone: "America\/New_York" \}\) \+ " ET";/);
  assert.match(js, /lock - now > 864e5 \? `plays from \$\{hm\(dayStart\(mine\.sd\)\)\}` : `at \$\{hm\(lock\)\}, plays from \$\{hm\(dayStart\(mine\.sd\)\)\}`/);
  const hm = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET";
  assert.equal(hm(Date.UTC(2026, 11, 2, 23, 55)), "6:55 PM ET");
});
