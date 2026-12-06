// The Bracket's ruler loads ruler/vhp-ruler.js from a path built from its own file URL. URL.pathname gives "/C:/..."
// on Windows, and path.join then doubled the drive ("C:\C:\..."): the rehearsal crashed on the owner's PC (4 Dec).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const src = fs.readFileSync(new URL("../../bot/games/bracket-ruler.ts", import.meta.url), "utf8");

test("bracket-ruler builds its root with fileURLToPath, not URL.pathname", () => {
  assert.match(src, /const root = fileURLToPath\(new URL\("\.\.\/\.\.", import\.meta\.url\)\)/);
  assert.doesNotMatch(src, /import\.meta\.url\)\.pathname/);
});

test("fileURLToPath of a Windows file URL has one drive letter (the bug's shape)", () => {
  const u = new URL("file:///C:/knodegames2/bot/games/bracket-ruler.ts");
  assert.equal(new URL("../..", u).pathname, "/C:/knodegames2/");            // what the old code joined
  assert.equal(fileURLToPath(new URL("../..", u), { windows: true }), "C:\\knodegames2\\");
});

test("the ruler still loads here (root resolves to this checkout)", async () => {
  const m = await import(pathToFileURL(path.resolve("bot/games/bracket-ruler.ts")).href);
  assert.ok(m.R && typeof m.R === "object");
});
