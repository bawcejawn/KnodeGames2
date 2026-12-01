// Admin page v2 (owner "OK AS WRITTEN", 30 Nov 2026; claude/audit/ADMIN-V2-KEEP-MERGE-DROP.md): four doors, copies
// dropped, rare cards under "Show advanced", and a Wallets and keys panel that shows key NAMES only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ACTIONS } from "../../ops/admin/actions.ts";
import { DOORS, GROUPS, DROPPED, placeOf, keyNames, KEY_SLOTS, CONTRACTS } from "../../ops/admin/doors.ts";
import { buildCatalog } from "../../ops/admin/catalog.ts";

const cat = buildCatalog({ branch: "main", commit: "abc", date: "" });

test("every card has one place: a door (door 3 with a group), the glance screen, or dropped", () => {
  for (const id of Object.keys(DROPPED)) assert.ok(ACTIONS.some((a) => a.id === id), `${id} is a real card`);
  for (const a of cat.actions) {
    if (a.area === "glance") { assert.equal(a.door, undefined); continue; }
    assert.ok(DOORS.some((d) => d.id === a.door), `${a.id} has a door`);
    if (a.door === "change") assert.ok((GROUPS as readonly string[]).includes(a.group!), `${a.id} has a group`);
  }
  const n = (d: string) => cat.actions.filter((a) => a.door === d).length;
  const main = n("ok") + n("change") + n("emergency");
  assert.ok(main >= 60 && main <= 80, `about 70 in the main view (got ${main})`);
  assert.ok(n("advanced") >= 20 && n("advanced") <= 35, `about 27 under Show advanced (got ${n("advanced")})`);
  assert.ok(Object.keys(DROPPED).length >= 25, "the copies and the Golf steps are gone");
  assert.ok(!cat.actions.some((a) => a.id === "t-sponsor-keys"), "the tool that makes new keys is not on the page");
});

test("every stop switch is behind Emergency, and nothing that sends is lost", () => {
  for (const a of ACTIONS) {
    if (DROPPED[a.id]) continue;
    const p = placeOf(a);
    if (a.kind === "emergency" && !a.args.includes("--testnet") && !a.area.startsWith("t-")) assert.equal(p?.door, "emergency", a.id);
    if (a.sends) assert.ok(p, `${a.id} sends, so it must be on the page`);
  }
  const em = cat.actions.filter((a) => a.door === "emergency").map((a) => a.id).sort();
  assert.deepEqual(em, ["desk-pause", "names-hide", "pause", "picks-pause", "race-disable", "sponsor-disable", "sponsor-disable-rebuilt", "vault-game-stop"]);
  // the general cards cover Golf (game 6)
  for (const id of ["vault-game-stop", "vault-game-correct", "vault-game-void"]) assert.ok(cat.actions.some((a) => a.id === id), id);
  assert.match(cat.actions.find((a) => a.id === "game-status")!.label, /bot's Mana/);
});

test("Wallets and keys: slot names and yes / no only, never a value", () => {
  const secret = "5Kb8kLf9zgWQnogidDA76MzPL6TsZZY36hWXMssSzNydYXYB9KF";
  const rows = keyNames(`OWNER_WIF=${secret}\nPICKS_WIF="${secret}"\nSEED_WIF=\n# OPERATOR_WIF=${secret}\nCONFIRM_MAINNET=yes  # comment\n`);
  assert.ok(!JSON.stringify(rows).includes(secret), "no value is returned");
  const get = (n: string) => rows.find((r) => r.name === n)!;
  assert.equal(get("OWNER_WIF").set, true); assert.equal(get("OWNER_WIF").warn, false);
  assert.equal(get("PICKS_WIF").set, true); assert.equal(get("PICKS_WIF").warn, true, "a contract key on this PC is flagged");
  assert.equal(get("SEED_WIF").set, false); assert.equal(get("SEED_WIF").warn, false, "on-the-day keys may be missing");
  assert.equal(get("OPERATOR_WIF").set, false, "a commented line is not set"); assert.equal(get("OPERATOR_WIF").warn, true);
  assert.equal(get("CONFIRM_MAINNET").set, true);
  assert.equal(rows.length, KEY_SLOTS.length);
  // the server's /api/keys sends keyNames() only, and the catalog carries public addresses only
  const server = fs.readFileSync("ops/admin/server.ts", "utf8");
  assert.match(server, /"\/api\/keys"[\s\S]{0,400}slots: keyNames\(text\)/);
  assert.doesNotMatch(JSON.stringify(cat), /\b[5KL][1-9A-HJ-NP-Za-km-z]{50,51}\b/, "no key-shaped value in the catalog");
  for (const c of CONTRACTS) assert.match(c.address, /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/);
});

test("the page opens on the doors and draws each one (browser-like window)", async () => {
  const { JSDOM } = await import("jsdom");
  const json = JSON.parse(JSON.stringify(cat));
  const seen: string[] = [];
  const dom = new JSDOM(fs.readFileSync("ops/admin/index.html", "utf8"), {
    url: "http://127.0.0.1:8787/#" + "a".repeat(48), runScripts: "dangerously", pretendToBeVisual: true,
    beforeParse(w: any) {
      w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = () => {};
      try { w.localStorage.clear(); } catch {}
      w.fetch = async (p: string, init: any = {}) => {
        seen.push(`${init.method || "GET"} ${p}`);
        const body = p === "/api/actions" ? json : p === "/api/calendar" ? { error: "", calendar: { updated: "x", items: [] } }
          : p === "/api/keys" ? { env: true, slots: keyNames("OWNER_WIF=x\nRACE_WIF=y\n") }
          : p === "/api/health" ? { rows: [] } : p === "/api/site" ? { week: 6, rows: [], gamesError: "", prizesRead: true } : {};
        return { ok: true, status: 200, json: async () => body };
      };
    },
  });
  const w: any = dom.window, doc = w.document, tick = () => new Promise((r) => setTimeout(r, 60));
  await tick(); await tick();
  const main = () => doc.querySelector("#main").textContent as string;
  const btns = [...doc.querySelectorAll("#areas > .area-btn")].map((b: any) => b.textContent);
  assert.deepEqual(btns.map((t: string) => t.replace(/(\d+ cards?|dates and times)$/, "").trim()), DOORS.map((d) => d.title), "the sidebar starts with the doors");
  assert.match(main(), /Is everything OK\?/, "opens on door 1");
  assert.match(main(), /1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr/, "the vault's address");
  assert.match(main(), /RACE_WIF is in \.env: it should not be on this PC/);
  assert.match(main(), /OPERATOR_WIF is missing/);
  const click = (re: RegExp) => { const b = [...doc.querySelectorAll(".area-btn")].find((x: any) => re.test(x.textContent)) as any; assert.ok(b, String(re)); b.click(); };
  click(/^Emergency/);
  assert.equal(doc.querySelectorAll("#main details.card").length, 8);
  click(/^Change something/);
  const chips = [...doc.querySelectorAll("#main nav.jump button")].map((b: any) => b.textContent.replace(/ \(\d+\)$/, ""));
  assert.deepEqual(chips, [...GROUPS]);
  assert.match(main(), /Agreed value/, "the sponsor's agreed numbers sit with its cards");
  click(/^Show advanced/);
  assert.ok([...doc.querySelectorAll("#main details.gbox")].every((d: any) => !d.open), "advanced groups start closed");
  assert.ok(doc.querySelector('#main [data-card="vault-game-post"]'), "weekly results by hand are under advanced");
  assert.ok(!doc.querySelector('[data-card="golf-game-apply"]'), "Golf's launch steps are gone");
  assert.ok(seen.every((x) => x.startsWith("GET ")), "opening the doors only reads: " + seen.join(", "));
  w.close();
});
