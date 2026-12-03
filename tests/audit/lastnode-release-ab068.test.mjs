// Audit AB-068 (Audit-fix, 1 Dec 2026): Last Node's publish job (the real shell from lastnode.yml) writes
// RELEASE-W<week>.json next to a HOLD when the owner releases the week (LASTNODE_RELEASE_WEEKS), once, and seals the
// board, the vault file and the RELEASE file with kit/publish/results-seal.sh, so the vault bot (Repo Lens VB-1) can use a
// released week. Before this fix a released Last Node week stayed held and rolled over.
// Run: node --test tests/audit/lastnode-release-ab068.test.mjs (bash, git, python3, openssl 3; skipped on Windows)
import "./lib/quiet.mjs";
import assert from "node:assert/strict";
import path from "node:path";
import { generateKeyPairSync, verify } from "node:crypto";
import { pathToFileURL } from "node:url";
import { linux, publisher, gamed, dayG, vgood, APP } from "./lastnode-vault.helpers.mjs";

const holdOf = async (days) => { const { watchWeek } = await import(pathToFileURL(path.resolve(APP, "bot/games/lastnode.ts")).href); return { game: 13, week: 3, nodes: watchWeek(days, globalThis.KLastNode.CUT), why: "held" }; };
const key = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return { pem: privateKey.export({ type: "pkcs8", format: "pem" }), pub: publicKey };
};
const sealOk = (pub, rel, bytes, sealText) => {
  const msg = Buffer.concat([Buffer.from(`knodegames-results-v1\ngames-data:${rel}\n`), Buffer.from(bytes)]);
  return verify(null, msg, pub, Buffer.from(JSON.parse(sealText).sig, "base64"));
};

linux("AB-068: a week held on games-data and released by LASTNODE_RELEASE_WEEKS gets RELEASE-W<week>.json, once", async () => {
  const pub = publisher(); pub.chain(gamed.chain());
  pub.seed({ ...gamed.history(), "vault/HOLD-W3.json": await holdOf([dayG]) });
  // Not released: no RELEASE file.
  pub.publish({ ...gamed.history(), "vault/W3.json": vgood });
  assert.equal(pub.show("vault/RELEASE-W3.json"), null);
  // Released: RELEASE-W3.json next to the HOLD, and the vault file is filed.
  const r = pub.publish({ ...gamed.history(), "vault/W3.json": vgood }, { LASTNODE_RELEASE_WEEKS: "3" });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(JSON.parse(pub.show("vault/RELEASE-W3.json")), { game: 13, week: 3 });
  assert.ok(pub.show("vault/W3.json")); assert.ok(pub.show("vault/HOLD-W3.json"), "the HOLD stays");
  // Write-once: a later run with the same release leaves it as it is.
  const before = pub.show("vault/RELEASE-W3.json");
  const again = pub.publish({ ...gamed.history(), "vault/W3.json": vgood }, { LASTNODE_RELEASE_WEEKS: "03" });
  assert.equal(again.status, 0, again.out); assert.equal(pub.show("vault/RELEASE-W3.json"), before);
});

linux("AB-068: a released week with no HOLD on games-data gets no RELEASE file", () => {
  const pub = publisher(); pub.seed(gamed.history());
  pub.publish({ ...gamed.history(), "vault/W3.json": vgood }, { LASTNODE_RELEASE_WEEKS: "3,7" });
  assert.equal(pub.show("vault/RELEASE-W3.json"), null); assert.equal(pub.show("vault/RELEASE-W7.json"), null);
});

linux("AB-068: with the seal key, the board, the vault file and the RELEASE file get seals the vault bot accepts", async () => {
  const k = key();
  const pub = publisher(); pub.chain(gamed.chain());
  pub.seed({ ...gamed.history(), "vault/HOLD-W3.json": await holdOf([dayG]) });
  const r = pub.publish({ ...gamed.history(), "vault/W3.json": vgood }, { LASTNODE_RELEASE_WEEKS: "3", RESULTS_SEAL_KEY: k.pem, SEAL_BRANCH: "games-data" });
  assert.equal(r.status, 0, r.out);
  for (const f of ["vault/RELEASE-W3.json", "vault/W3.json"]) {
    const s = pub.show(`${f}.seal`); assert.ok(s, `${f}: sealed`);
    assert.ok(sealOk(k.pub, `lastnode/${f}`, pub.show(f), s), `${f}: the seal checks out`);
  }
  assert.equal(pub.show("vault/HOLD-W3.json.seal"), null, "a HOLD is never sealed (it only ever holds)");
  // Repo Lens L2-1: the board was already on games-data byte for byte (seeded), so this run doesn't seal it.
  assert.equal(pub.show("board.json.seal"), null);
});
