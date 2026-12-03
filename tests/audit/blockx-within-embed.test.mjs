// The publish job's copy of bot/within_worth.py is byte for byte the repository's (tools/blockx-within-embed.mjs), and the
// publish step gets its path (WITHIN_PY), so the within recount runs no repository code.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const APP = path.resolve(process.env.APP || ".");
test("games.yml embeds within_worth.py byte for byte, once, and passes WITHIN_PY to the publish step", () => {
  const yml = fs.readFileSync(path.join(APP, ".github/workflows/games.yml"), "utf8"), py = fs.readFileSync(path.join(APP, "bot/within_worth.py"), "utf8");
  const ind = "          ", B = ind + "# BEGIN within_worth.py\n", E = ind + "# END within_worth.py\n";
  assert.equal(yml.split(B).length, 2, "one BEGIN marker"); assert.equal(yml.split(E).length, 2, "one END marker");
  const body = yml.slice(yml.indexOf(B) + B.length, yml.indexOf(E)).split("\n").map((l) => (l.startsWith(ind) ? l.slice(ind.length) : l)).join("\n");
  assert.equal(body, py.replace(/\n$/, "") + "\n");
  assert.match(yml, /WITHIN_PY: \$\{\{ format\('\{0\}\/ruler-code\/within_worth\.py', runner\.temp\) \}\}/);
  assert.match(yml, /cat > "\$RUNNER_TEMP\/ruler-code\/within_worth\.py" <<'WITHINPY'/);
});
