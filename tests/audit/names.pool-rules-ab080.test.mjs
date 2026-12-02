// Audit AB-080: pool names that read as another name. (1) every letter a Cyrillic/Greek lookalike of a Latin one, with no
// Latin letter at all (J18 only caught mixes); (2) a leading @ that passes for a wallet's @name; (3) two pools that read
// the same, or a pool that reads like another wallet's @name.
import { test } from "node:test";
import assert from "node:assert/strict";
await import("../../web/names.js");
const R = globalThis.KNames.rules;
const A = "1DAHmrQJMAbn4FmMMrew78wPUizjVdbBrd", B = "1AzRQzMLJsKApsuxcivkVQMzveRJpwcvth", C = "122hrgzoXVmmxWxUs8TUrCFGcKG9czYgvf";

test("AB-080: a name made only of Cyrillic/Greek lookalikes is refused; real other-script names still show", () => {
  for (const n of ["Кое", "ΚΟΙΝ", "Москва", "Коіноѕ"]) assert.equal(R.okPool(n), false, n);
  for (const n of ["Пул Москва", "Блок Пул", "ΠΩΛ", "Koinos Pool", "café pool"]) assert.equal(R.okPool(n), true, n);
});

test("AB-080: a leading @ (any width) is refused", () => {
  for (const n of ["@jgapool", "＠jgapool", "﹫jgapool"]) assert.equal(R.okPool(n), false, n);
  assert.equal(R.okPool("Pool @ home"), true, "an @ inside a name is fine");
});

test("AB-080: duplicate pool names and pools that read like another wallet's @name are dropped", () => {
  const db = { v: 1, updated: "", names: {}, hidden: {}, nicknames: { [C]: "jgapool" }, pools: { [A]: "Blocknode", [B]: "BLOCK node", [C]: "Own pool" } };
  const out = R.cleanDb(db);
  assert.equal(out.pools[A], undefined); assert.equal(out.pools[B], undefined, "both of a duplicate pair go");
  assert.equal(out.pools[C], "Own pool", "a unique pool stays");
  const db2 = { v: 1, updated: "", names: {}, hidden: {}, nicknames: { [C]: "jgapool" }, pools: { [A]: "JGA Pool" } };
  assert.equal(R.cleanDb(db2).pools[A], undefined, "reads like another wallet's @jgapool");
  const db3 = { v: 1, updated: "", names: {}, hidden: {}, nicknames: { [A]: "jgapool" }, pools: { [A]: "JGA Pool" } };
  assert.equal(R.cleanDb(db3).pools[A], "JGA Pool", "the same wallet may carry both");
});
