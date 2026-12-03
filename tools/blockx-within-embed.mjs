// Knode Games — embeds bot/within_worth.py (Block X within 5 / within 10, the worth rule's Python twin) in the games publish
// job (.github/workflows/games.yml), between "# BEGIN within_worth.py" and "# END within_worth.py", so that job runs no
// repository code (as tools/games-ruler-embed.mjs does for vhp_ruler.py; a separate block, so each tool writes one block).
// Run after any change to bot/within_worth.py: node tools/blockx-within-embed.mjs. A test fails while the copy differs
// (tests/audit/blockx-within-embed.test.mjs).
import fs from "node:fs";
const root = new URL("..", import.meta.url).pathname, wf = root + ".github/workflows/games.yml";
const py = fs.readFileSync(root + "bot/within_worth.py", "utf8"), yml = fs.readFileSync(wf, "utf8");
if (py.split("\n").some((l) => l.trim() === "WITHINPY")) throw new Error("within_worth.py has a line WITHINPY (the here-doc's end)");
const ind = "          ", B = ind + "# BEGIN within_worth.py\n", E = ind + "# END within_worth.py\n";
const KIT = "  # ── BEGIN kit-rendered jobs", end = yml.indexOf(KIT) < 0 ? yml.length : yml.indexOf(KIT);
const i = yml.indexOf(B), j = yml.indexOf(E);
if (i < 0 || j < i || j > end || yml.slice(i + 1).indexOf(B) >= 0) throw new Error("games.yml needs exactly one pair of within_worth.py markers, in its hand-written jobs");
const body = py.replace(/\n$/, "").split("\n").map((l) => (l ? ind + l : "")).join("\n") + "\n";
fs.writeFileSync(wf, yml.slice(0, i + B.length) + body + yml.slice(j));
console.log("within_worth.py embedded in games.yml");
