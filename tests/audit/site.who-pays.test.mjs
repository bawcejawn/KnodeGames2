// M-890 B4: the shared "who pays the Mana" line on every game page.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (f) => fs.readFileSync(new URL("../../" + f, import.meta.url), "utf8");
const win = {};
new Function("window", "document", read("web/who-pays.js"))(win, { querySelector: () => null });
const { words, stateOf } = win.KWhoPays;
const TODAY = "20400";
const cfg = (o = {}) => ({ enabled: true, max_mana_per_day: "1000", max_mana_free_day: "500", ...o });
const use = (n, day = TODAY) => ({ day, used_day: String(n) });

// Block Golf sends nothing (free to play, no picks to send), so it has no Mana line.
test("every game page that sends loads it after the wallet script and before analytics", () => {
  for (const g of ["race", "blockx", "bracket", "fantasy", "lastnode", "vs", "survivor", "overunder", "combo"]) {
    const h = read(`web/${g}.html`);
    assert.match(h, /<script src="who-pays\.js"><\/script>\s*<script src="vendor\/posthog/, g);
    assert.ok(h.indexOf('src="wallet.js"') < h.indexOf('src="who-pays.js"'), `${g}: after wallet.js`);
  }
});

test("state: ok, low at 90%, used up at the cap, off when switched off, unknown when unreadable; yesterday's use doesn't count", () => {
  assert.equal(stateOf(cfg(), use(100), use(0), "kondor", TODAY), "ok");
  assert.equal(stateOf(cfg(), use(900), use(0), "kondor", TODAY), "low");
  assert.equal(stateOf(cfg(), use(1000), use(0), "kondor", TODAY), "used");
  assert.equal(stateOf(cfg({ enabled: false }), use(0), use(0), "kondor", TODAY), "off");
  assert.equal(stateOf(null, null, null, "kondor", TODAY), "unknown");
  assert.equal(stateOf(cfg(), use(1000, "20399"), use(0), "kondor", TODAY), "ok");
});

test("guests are held to the free budget as well; other wallets are not", () => {
  assert.equal(stateOf(cfg(), use(10), use(500), "guest", TODAY), "used");
  assert.equal(stateOf(cfg(), use(10), use(500), "kondor", TODAY), "ok");
});

test("plain words for each wallet and state; no raw errors, no gambling words", () => {
  assert.match(words("guest", "ok").who, /^Free: Knode Games' Mana sponsor pays/);
  assert.match(words("kondor", "ok").who, /your wallet asks to use your own Mana/);
  assert.match(words("vault", "ok").who, /KOIN Vault chooses who pays/);
  assert.match(words("", "ok").who, /Connect a wallet or play as a guest/);
  assert.match(words("guest", "used").now, /00:00 UTC \(7 PM ET\)\. Connect a wallet to keep playing/);
  assert.match(words("kondor", "used").now, /Your own Mana still works/);
  assert.equal(words("kondor", "unknown").now, "", "an unreadable sponsor says nothing rather than guessing");
  for (const k of ["guest", "kondor", "vault", ""]) for (const s of ["ok", "low", "used", "off", "unknown"]) assert.doesNotMatch(JSON.stringify(words(k, s)), /\b(earn|bet|odds|gambl\w*|guaranteed|APY)\b/i);
});

test("read-only: the page script only reads the sponsor and builds text", () => {
  const js = read("web/who-pays.js");
  assert.match(js, /read_only: true/);
  assert.doesNotMatch(js, /innerHTML|\.send\(|signer|sendTransaction|localStorage/);
});
