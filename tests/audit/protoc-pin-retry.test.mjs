// Library INBOX (Tue 1 Dec), item 7: the contract-hash step failed when GitHub refused the protoc download (HTTP 618,
// on #243 and #245). tools/protoc-pin.cjs now tries again and keeps one checked copy. The sha256 check is unchanged.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const { fetchZip } = createRequire(import.meta.url)("../../tools/protoc-pin.cjs");
const good = Buffer.from("the pinned zip"), want = crypto.createHash("sha256").update(good).digest("hex");
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pin-")), "z.zip");

test("a refused download is tried again, then the good file is kept for the next contract", async () => {
  let calls = 0, cache = tmp();
  const getter = async () => { calls++; if (calls < 3) throw new Error("HTTP 618 for https://example"); return good; };
  assert.deepEqual(await fetchZip("u", "n", want, { getter, waits: [0, 0, 0], cache }), good);
  assert.equal(calls, 3);
  assert.deepEqual(await fetchZip("u", "n", want, { getter: async () => { throw new Error("no download expected"); }, waits: [], cache }), good);
});

test("it gives up after 4 tries with the download's own error", async () => {
  let calls = 0;
  await assert.rejects(fetchZip("u", "n", want, { getter: async () => { calls++; throw new Error("HTTP 618 for x"); }, waits: [0, 0, 0], cache: tmp() }), /HTTP 618/);
  assert.equal(calls, 4);
});

test("a kept copy with the wrong sha256 is never used, and a wrong download is never kept", async () => {
  const cache = tmp();
  fs.writeFileSync(cache, "tampered");
  const bad = Buffer.from("not protoc");
  assert.deepEqual(await fetchZip("u", "n", want, { getter: async () => bad, waits: [], cache }), bad); // main() then refuses it
  assert.equal(fs.readFileSync(cache, "utf8"), "tampered");
  assert.deepEqual(await fetchZip("u", "n", want, { getter: async () => good, waits: [], cache }), good);
});

test("main() still checks the sha256 of whatever it gets", () => {
  const src = fs.readFileSync("tools/protoc-pin.cjs", "utf8");
  assert.match(src, /const zip = await fetchZip\(url, name, ZIP_SHA256\[b\]\);\n\s*const h = crypto\.createHash\("sha256"\)\.update\(zip\)\.digest\("hex"\);\n\s*if \(h !== ZIP_SHA256\[b\]\) throw/);
});
