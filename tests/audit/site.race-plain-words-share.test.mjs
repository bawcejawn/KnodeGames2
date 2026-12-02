// Race page (M-988, DoD-4): plain words and a "Share your week" fold.
// - Handicaps read "1.23 steps per block", never a multiplier sign (D-957: × is fine in a formula, never as a multiplier).
// - The board's free-prize line has no stale "from Week 4" date; staking is "at least 1 VHP staked … all week" (Vault M-951).
// - Share: a closed fold under the leaderboard with a line of text (this wallet's week from board.json, or an invitation
//   with no numbers), Copy text, and an image drawn on the page when it is opened. Read only: nothing is sent.
// Page only. Needs race-dom-harness.mjs next to it. Run: TZ=UTC node --import tsx --test --test-concurrency=1 <this file>
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as H from "./race-dom-harness.mjs";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const html = readFileSync(new URL("../../web/race.html", import.meta.url), "utf8");
const js = readFileSync(new URL("../../web/race.js", import.meta.url), "utf8");
const { A, Bp, C, D } = H;
const FIN = "2026-11-07T12", LIVE = "2026-11-07T18", NOW = Date.parse("2026-11-07T21:00:00Z");
const field = [[A, 300, 1], [Bp, 200, 1.5], [C, 100, 3]];
const prevSt = [{ a: C, steps: 40, blocks: 13, last: 1 }, { a: A, steps: 30, blocks: 30, last: 2 }, { a: Bp, steps: 20, blocks: 13, last: 3 }];
const blocks = (T) => { const ts = [], sig = []; for (let t = T - 7 * 3600000, i = 0; t <= T; t += 20000, i++) { ts.push(t); sig.push(i % 10 < 6 ? 0 : i % 10 < 9 ? 1 : 2); } return { ts, sig, signers: [A, Bp, C], from: 1, top: ts.length }; };
const boardFile = (rows) => ({ v: 1, updated: "2026-11-07T20:41:00Z", today: { rows: [] }, week: { week: 2, start: Date.parse("2026-11-02T00:00:00Z"), rows }, lastWeek: { rows: [] }, allTime: { rows: [] } });

async function page(rows, wallet = D) {
  const files = { "W002.json": H.weekFile(2, FIN, LIVE, prevSt, field), "board.json": boardFile(rows) };
  const p = await H.boot({ app: APP, now: NOW, files, vhp: { [A]: 300, [Bp]: 200, [C]: 100 }, blocks, race: wallet ? { wallet, picks: {} } : null, extra: ["board.js"] });
  await p.tick(6000); await p.settle();
  return p;
}

test("no multiplier sign: four handicap strings say 'steps per block'", () => {
  const code = js.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  assert.doesNotMatch(code, /×\$\{/, "no ×1.23 anywhere in race.js");
  assert.equal((code.match(/\.toFixed\(2\)\} steps per block`/g) || []).length, 3, "the two lane metas and the pick list label");
  assert.match(code, /el\("td", \{ class: "num", text: r\.h\.toFixed\(2\) \}\)/, "the card table's 'Steps per block' column: the number alone");
});

test("no stale prize date; staking says 'all week' and when a stake counts", () => {
  assert.doesNotMatch(js, /from Week 4 \(the week of Mon 16 Nov\)/);
  assert.match(js, /prize: "1st and 2nd at the end of the week win 2 and 1 VHP\." \}/);
  assert.match(js, /have at least 1 VHP staked in the Producer Race all week\. A stake added during a week counts from the next week\./);
  assert.match(html, /board is for wallets with at least 1 VHP staked in the Producer Race all week; they share the Race's part of the weekly reward\. A stake added during a week counts from the next week\./, "Rules: Vault's words");
  assert.doesNotMatch(html, /Producer Race that week|reward bucket/);
});

test("Share your week: a closed fold under the leaderboard, read only", () => {
  const b = html.slice(html.indexOf('<section class="card" id="board-box"'));
  const box = b.slice(0, b.indexOf("</section>"));
  assert.match(box, /<details class="share-fold" id="share"><summary>Share your week<\/summary>/, "closed: no open attribute");
  for (const id of ["share-img", "share-line", "share-native", "share-dl", "share-copy", "share-msg"]) assert.ok(box.includes(`id="${id}"`), id);
  const s = js.slice(js.indexOf("// ── Share your week"), js.indexOf("// ── the VHP ruler"));
  assert.doesNotMatch(s, /W\.send|sendBatch|sendPick/, "the share code never sends");
});

test("with a row this week: the line has the points, wins, shows, picks and the board place", async () => {
  const p = await page([{ a: D, pts: 7, correct: 2, shows: 1, picks: 9, ranked: false, boardPlace: 3, earns: 0 }]);
  try {
    const line = p.doc.getElementById("share-line").textContent;
    assert.equal(line, "My Producer Race week: 7 points (2 wins, 1 show) from 9 picks. #3 on the Free play board. Pick a producer and watch it race: https://knodegames.com/race.html");
    assert.doesNotMatch(line, /\b(bet|wager|odds|pot|payout)\b|×/i, "plain words");
    // Opening the fold draws the image; jsdom has no canvas, so the image and Download stay hidden and nothing breaks.
    const fold = p.doc.getElementById("share"); fold.open = true; fold.dispatchEvent(new p.win.Event("toggle")); await p.settle();
    assert.equal(p.doc.getElementById("share-img").hidden, true);
    assert.equal(p.doc.getElementById("share-dl").hidden, true);
    assert.deepEqual(p.errors.filter((e) => !/Not implemented: HTMLCanvasElement/.test(e)), [], "no page error (jsdom only says it has no canvas)");
  } finally { p.win.close(); }
});

test("a staked player's line names the Staked board", async () => {
  const p = await page([{ a: D, pts: 3, correct: 1, shows: 0, picks: 2, ranked: true, boardPlace: 1, earns: 3 }]);
  try { const line = p.doc.getElementById("share-line").textContent;
    assert.match(line, /3 points \(1 win, 0 shows\) from 2 picks\. #1 on the Staked board\./); } finally { p.win.close(); }
});

test("no row this week, or no wallet: an invitation with no numbers; Copy text copies it", async () => {
  for (const wallet of [D, null]) {
    const p = await page([{ a: A, pts: 5, correct: 1, shows: 2, picks: 4, ranked: false, boardPlace: 1, earns: 1 }], wallet);
    try {
      const line = p.doc.getElementById("share-line").textContent;
      assert.equal(line, "Producer Race: pick the Koinos block producer you think finishes first, then watch it race live on real blocks. Free to play. https://knodegames.com/race.html");
      let copied = null;
      Object.defineProperty(p.win.navigator, "clipboard", { value: { writeText: async (t) => { copied = t; } }, configurable: true });
      p.doc.getElementById("share-copy").click(); await p.settle();
      assert.equal(copied, line);
      assert.equal(p.doc.getElementById("share-msg").textContent, "Copied.");
    } finally { p.win.close(); }
  }
});
