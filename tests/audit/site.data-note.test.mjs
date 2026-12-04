// UI Hub (Library M-1025 item 3 / M-1055, option a): the six pages that showed nothing when their files couldn't be read
// (Block X, Fantasy, Golf, Bracket, VS, More or Fewer) say "Couldn't load this game's board. Trying again in a minute."
// and try once more a minute later. A file that isn't published yet (404) is not a failure.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const { JSDOM } = createRequire(import.meta.url)("jsdom");
const read = (f) => fs.readFileSync(new URL("../../" + f, import.meta.url), "utf8");
const js = read("web/data-note.js");

function page() {
  const w = new JSDOM('<!doctype html><html><head></head><body><section id="box" hidden><h2>Board</h2><div id="b"></div></section></body></html>', { runScripts: "outside-only" }).window;
  w.__timers = [];
  w.setTimeout = (fn, ms) => { w.__timers.push({ fn, ms }); return w.__timers.length; };
  w.eval(js);
  return w;
}

test("failed(): a missing file (404) is not a failure; network, server and bad-file errors are", () => {
  const { failed } = page().KDataNote;
  assert.equal(failed(null), false);
  assert.equal(failed(new Error("404")), false);
  assert.equal(failed(new Error("https://x/board.json: 404")), false);
  assert.equal(failed(new TypeError("Failed to fetch")), true);
  assert.equal(failed(new Error("503")), true);
  assert.equal(failed(new SyntaxError("Unexpected token <")), true);
});

test("set(box, false, retry): one plain line first in the card, the card shown, one retry a minute later", async () => {
  const w = page(), d = w.document, box = d.getElementById("box");
  let runs = 0;
  const retry = async () => { runs++; };
  w.KDataNote.set(box, false, retry);
  w.KDataNote.set(box, false, retry);   // a second failure before the retry: still one line, one waiting retry
  const notes = box.querySelectorAll(".data-note");
  assert.equal(notes.length, 1);
  assert.equal(box.firstElementChild, notes[0]);
  assert.equal(notes[0].textContent, "Couldn't load this game's board. Trying again in a minute.");
  assert.equal(notes[0].getAttribute("role"), "status");
  assert.equal(box.hidden, false, "a hidden card is shown so the line is seen");
  assert.equal(w.__timers.length, 1);
  assert.equal(w.__timers[0].ms, 60000);
  w.__timers[0].fn();
  await new Promise((r) => setImmediate(r));
  assert.equal(runs, 1);
  w.KDataNote.set(box, true);
  assert.equal(box.querySelector(".data-note"), null, "a good read removes the line");
});

test("data-note.js: no network, no storage, no HTML strings, and it doesn't touch data-source.js", () => {
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|localStorage|sessionStorage|indexedDB|innerHTML|insertAdjacentHTML|eval\(|KGData/);
});

test("each of the six pages loads data-note.js before its own script and calls KDataNote.set on its board or week card", () => {
  const wiring = { blockx: "stage",   // D-1081 (RL6 #268): the board is folded, so Block X shows the note on its round card
    bracket: "week-box", golf: "card-box", fantasy: "sheet", vs: "results-box", overunder: "league-box" };
  for (const [g, box] of Object.entries(wiring)) {
    const h = read(`web/${g}.html`), p = read(`web/${g}.js`);
    assert.match(h, new RegExp(`<script src="data-note\\.js"></script>\\s*<script (type="module" )?src="${g}\\.js"></script>`), `${g}.html`);
    assert.match(h, new RegExp(`id="${box}"`), `${g}.html has #${box}`);
    assert.match(p, new RegExp(`window\\.KDataNote\\.set\\(\\$\\("${box}"\\)`), `${g}.js wires #${box}`);
    assert.match(p, /window\.KDataNote\.failed\(/, `${g}.js only reports real failures`);
    // the card must be one a player sees: not inside a closed fold
    const doc = new JSDOM(h).window.document;
    for (let x = doc.getElementById(box).parentElement; x && x.tagName !== "BODY"; x = x.parentElement) assert.ok(!(x.tagName === "DETAILS" && !x.hasAttribute("open")), `${g}: #${box} is inside a closed fold`);
  }
});

test("VS: a failed load keeps its plain line (it used to be cleared on the next line, leaving the page blank)", () => {
  const vs = read("web/vs.js");
  assert.match(vs, /try \{ await boot\(\); await loadFiles\(\); say\(""\); \} catch \(e\) \{ say\("Couldn't load the game files\. Try again in a moment\."\); \}\n\s*render\(\); refreshMine\(\);/);
});

// RL6 #237 (Tue 1 Dec): on a failed read Golf claims nothing about the course; the empty row and Your week show a dash.
test("Golf: a failed read never says the course isn't open", () => {
  const g = fs.readFileSync(new URL("../../web/golf.js", import.meta.url), "utf8");
  assert.match(g, /readFailed \? "–" : "No Block Golf week here yet\./);
  assert.match(g, /setTotal\(null, readFailed \? "failed" : "none"\)/);
  assert.match(g, /whose === "failed" \? "–"/);
  assert.match(g, /failed\(e\)\) \{ readFailed = true;/);
  assert.match(g, /readFailed = false;\n      if \(window\.KDataNote\) window\.KDataNote\.set\(\$\("card-box"\), true\);/);
});
