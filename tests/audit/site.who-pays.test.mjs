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

test("plain words for each wallet and state; no raw errors, no gambling words", () => {
  assert.match(words("guest", "ok").who, /^Free: Knode Games' Mana sponsor pays/);
  assert.match(words("kondor", "ok").who, /your wallet asks to use your own Mana/);
  assert.match(words("vault", "ok").who, /KOIN Vault chooses who pays/);
  assert.match(words("", "ok").who, /Connect a wallet or play as a guest/);
  assert.match(words("guest", "used").now, /00:00 UTC\. Connect a wallet to keep playing\.$/);
  assert.match(words("", "used").now, /00:00 UTC\. Connect a wallet to keep playing\.$/, "no wallet: not \"your own Mana still works\"");
  assert.doesNotMatch(JSON.stringify(words("guest", "used")), /\bET\b/);
  assert.match(words("kondor", "used").now, /Your own Mana still works/);
  assert.equal(words("kondor", "unknown").now, "", "an unreadable sponsor says nothing rather than guessing");
  for (const k of ["guest", "kondor", "vault", ""]) for (const s of ["ok", "low", "used", "off", "unknown"]) assert.doesNotMatch(JSON.stringify(words(k, s)), /\b(earn|bet|odds|gambl\w*|guaranteed|APY)\b/i);
});

test("read-only: the page script only reads the sponsor and builds text", () => {
  const js = read("web/who-pays.js");
  assert.match(js, /read_only: true/);
  assert.doesNotMatch(js, /innerHTML|\.send\(|signer|sendTransaction|localStorage/);
});

// R4-93 L-1: the first paint (state unknown, so no second line) must not hand "null" to replaceChildren.
test("paint: every child is a real element, so the page never shows the word 'null'; min-height keeps the page still", () => {
  const made = [];
  const node = (tag) => ({ tag, children: [], attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, append(...a) { this.children.push(...a); }, replaceChildren(...a) { this.children = a; }, set textContent(v) { this.t = v; }, get textContent() { return this.t; } });
  const main = node("main"), anchor = { tagName: "H1", nextSibling: null, parentNode: { insertBefore(n) { made.push(n); } } };
  const doc = { hidden: false, head: node("head"), createElement: (t) => node(t), getElementById: () => null, querySelector: (q) => (q === "main" ? main : q === "main h1" ? anchor : null) };
  new Function("window", "document", read("web/who-pays.js"))({}, doc);
  const box = made.find((n) => n.tag === "div");
  assert.ok(box, "the box was placed");
  assert.ok(box.children.length >= 1 && box.children.every((c) => c && typeof c === "object"), "no null child");
  assert.match(read("web/who-pays.js"), /\.wp\{min-height:110px\}/);
});

// D-1026: on a game page the line goes INSIDE the page's one notice box (a second paragraph), not into a second box.
test("paint: with a notice box on the page the line is added inside it; without one it stays a box of its own", () => {
  const node = (tag) => ({ tag, children: [], attrs: {}, className: "", setAttribute(k, v) { this.attrs[k] = v; }, append(...a) { this.children.push(...a); }, replaceChildren(...a) { this.children = a; }, set textContent(v) { this.t = v; }, get textContent() { return this.t; } });
  const run = (anchor) => {
    const main = node("main"), made = [];
    if (anchor && !anchor.parentNode) anchor.parentNode = { insertBefore(n) { made.push(n); } };
    const doc = { hidden: false, head: node("head"), createElement: (t) => node(t), getElementById: () => null, querySelector: (q) => (q === "main" ? main : q === "main .page-box" ? (anchor && anchor.tagName === "ASIDE" ? anchor : null) : q === "main h1" ? anchor : null) };
    new Function("window", "document", read("web/who-pays.js"))({}, doc);
    return { made, anchor };
  };
  const aside = node("aside"); aside.tagName = "ASIDE";
  const a = run(aside);
  assert.equal(a.made.length, 0, "no second box next to it");
  assert.equal(aside.children.length, 1);
  assert.match(aside.children[0].className, /^wp-in /);
  const h1 = node("h1"); h1.tagName = "H1"; h1.nextSibling = null;
  const b = run(h1);
  assert.equal(b.made.length, 1);
  assert.match(b.made[0].className, /^wp /);
  assert.match(read("web/who-pays.js"), /\.wp-in\{margin:8px 0 0;[^}]*min-height:44px/);
});

// RL3 (Tue 1 Dec 5 PM): the two sentences in the box never run together ("…as a guest.The free plays…").
test("who-pays: a space separates the two sentences", () => {
  const src = fs.readFileSync(new URL("../../web/who-pays.js", import.meta.url), "utf8");
  assert.match(src, /el\("span", \{ text: " " \+ w\.now \}\)/);
});
