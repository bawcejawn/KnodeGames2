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
  const noFlag = { max_mana_per_day: "1000", max_mana_free_day: "500" };   // what koilib returns when the flag is false
  assert.equal(stateOf(noFlag, use(0), use(0), "kondor", TODAY), "off", "no enabled field = off");
  assert.equal(stateOf(cfg(), use(1000, "20399"), use(0), "kondor", TODAY), "ok");
});

test("guests are held to the free budget as well; other wallets are not", () => {
  assert.equal(stateOf(cfg(), use(10), use(500), "guest", TODAY), "used");
  assert.equal(stateOf(cfg(), use(10), use(500), "kondor", TODAY), "ok");
});

test("plain words for each wallet and state: one short line (RL6 audit #8); times in ET; no gambling words", () => {
  assert.equal(words("", "ok").who, "Free to play. Mana paid by Knode Games.");
  assert.equal(words("guest", "ok").who, "Free to play. Mana paid by Knode Games.");
  assert.match(words("kondor", "ok").who, /^Free while Knode Games' free Mana lasts, then your own Mana \(a wallet with 25\+ Mana of its own pays first\)\.$/, "Vault #312: 25+ Mana pays first");
  assert.match(words("vault", "ok").who, /KOIN Vault chooses who pays/);
  assert.equal(words("guest", "ok").now, "", "nothing more to say when free Mana is there");
  assert.match(words("guest", "used").now, /^Free Mana is used up until \d{1,2}:00 PM ET\. Connect a wallet to keep playing\.$/);
  assert.match(words("", "used").now, /Connect a wallet to keep playing\.$/, "no wallet: not \"your own Mana still works\"");
  assert.match(words("kondor", "used").now, /Your own Mana still works/);
  assert.doesNotMatch(JSON.stringify(words("guest", "used")), /UTC/);
  assert.equal(words("kondor", "unknown").now, "", "an unreadable sponsor says nothing rather than guessing");
  for (const k of ["guest", "kondor", "vault", ""]) for (const s of ["ok", "low", "used", "off", "unknown"]) {
    const w = words(k, s);
    assert.doesNotMatch(JSON.stringify(w), /\b(earn|bet|odds|gambl\w*|guaranteed|APY)\b/i);
    assert.ok((w.who + " " + w.now).length <= 180, `${k}/${s} stays short`);
  }
});

test("reset time: 00:00 UTC in ET (7 PM in winter, 8 PM in summer)", () => {
  const { resetTime } = win.KWhoPays;
  assert.equal(resetTime(Date.UTC(2026, 11, 2, 15)), "7:00 PM ET");
  assert.equal(resetTime(Date.UTC(2026, 6, 2, 15)), "8:00 PM ET");
});

test("read-only: the page script only reads the sponsor and builds text", () => {
  const js = read("web/who-pays.js");
  assert.match(js, /read_only: true/);
  assert.doesNotMatch(js, /innerHTML|\.send\(|signer|sendTransaction|localStorage/);
});

// R4-93 L-1 + RL6 audit #8: the first paint never shows "null"; the line sits right under the page title, even when the
// page has a notice box; min-height keeps the page still while the sponsor is read.
test("paint: one line right under the title; every child is a real element; min-height keeps the page still", () => {
  const node = (tag) => ({ tag, children: [], attrs: {}, className: "", setAttribute(k, v) { this.attrs[k] = v; }, append(...a) { this.children.push(...a); }, replaceChildren(...a) { this.children = a; }, set textContent(v) { this.t = v; }, get textContent() { return this.t; } });
  const made = [], aside = node("aside"); aside.tagName = "ASIDE";
  const main = node("main"), h1 = { tagName: "H1", nextSibling: null, parentNode: { insertBefore(n) { made.push(n); } } };
  const doc = { hidden: false, head: node("head"), createElement: (t) => node(t), getElementById: () => null, querySelector: (q) => (q === "main" ? main : q === "main h1" ? h1 : q === "main .page-box" ? aside : null) };
  new Function("window", "document", read("web/who-pays.js"))({}, doc);
  assert.equal(made.length, 1, "placed under the h1");
  assert.equal(aside.children.length, 0, "not inside the notice box");
  const line = made[0];
  assert.equal(line.tag, "p");
  assert.match(line.className, /^wp /);
  assert.ok(line.children.length >= 1 && line.children.every((c) => c && typeof c === "object"), "no null child");
  const js = read("web/who-pays.js");
  assert.match(js, /\.wp\{margin:2px 0 12px;[^}]*min-height:22px/);
  assert.doesNotMatch(js, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, "site variables only");
});

// RL3 (Tue 1 Dec 5 PM): the two sentences in the box never run together ("…as a guest.The free plays…").
test("who-pays: a space separates the two sentences", () => {
  const src = fs.readFileSync(new URL("../../web/who-pays.js", import.meta.url), "utf8");
  assert.match(src, /el\("span", \{ text: " " \+ w\.now \}\)/);
});

test("free Mana off: one honest line, no \"Free to play\"; a guest is told to connect a wallet (RL3 2 Dec, RL4 3 Dec)", () => {
  for (const k of ["", "guest", "kondor", "vault"]) {
    const w = words(k, "off");
    const own = k === "kondor" || k === "vault";
    assert.equal(w.who, own ? "Free Mana is off right now, so your own Mana pays." : "Free Mana is off right now. Connect a wallet to play.", k || "no wallet");
    assert.equal(w.now, "");
    assert.doesNotMatch(w.who + w.now, /Free to play|paid by Knode Games/);
  }
});

test("dark page tops: the line sits on a card-colour pill so it can be read in light mode (RL3, RL6, 2 Dec)", () => {
  const js = read("web/who-pays.js");
  assert.match(js, /:is\(\.fx-hero-copy,\.rc-hero,\.bk-hero,\.ou-hero\) \.wp\{display:inline-block;background:var\(--surface\);color:var\(--ink\);padding:2px 10px;border-radius:999px\}/);
});

