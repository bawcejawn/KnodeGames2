// Build the folder GitHub Pages is allowed to publish. Everything else stays off the website.
//   node tools/ci/assemble-site.mjs [output-folder]
// Writes dist-site/ (gitignored) unless an output folder is given; the site tests give each their own temp folder.
import fs from "node:fs";
import path from "node:path";
import { addHints } from "./preload-hints.mjs";
import { addVersion, buildVersion } from "./cache-version.mjs";
import { withNav } from "../site-nav.mjs";
import { PAGES as SEO_PAGES, apply as withSeo } from "../site-seo.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const out = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, "dist-site");
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, "web"), out, { recursive: true });

function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

// The pages still ask for these URLs. The files live with the contracts, not in web/.
copy(path.join(root, "contracts/vault/abi/kpred.koilib.json"), path.join(out, "game/abi/kpred.koilib.json"));
copy(path.join(root, "contracts/vault/abi/kpred-v6.koilib.json"), path.join(out, "game/abi/kpred-v6.koilib.json"));
// The Picks, Race and Desk pages ask for their ABI at its own path in this repo (contracts/<name>/abi/...).
for (const f of ["contracts/picks/abi/picks.koilib.json", "contracts/race/abi/race.koilib.json", "contracts/desk/abi/desk.koilib.json"]) {
  copy(path.join(root, f), path.join(out, f));
}
// The pages read each contract's address from its deployment file (combo, bracket, blockx, fantasy, race, swap, trust).
for (const dir of ["picks-data", "race-data", "desk-data"]) copy(path.join(root, dir, "deployment.json"), path.join(out, dir, "deployment.json"));
// Game files the pages import from games/<slug>/ (Fantasy's math.js and parts-web.js: the same code its recorder uses).
// Only .js files a page names in an import (`from "./games/…"`, `import "./games/…"`, `import("./games/…")`), nothing
// else from games/ (tests, recorders, json). The same forms as tests/audit/site.assembled-imports.test.mjs; lint refuses
// a template-string import under ./games/, which this scan can't see.
for (const f of fs.readdirSync(path.join(root, "web")).filter((n) => n.endsWith(".js"))) {
  const src = fs.readFileSync(path.join(root, "web", f), "utf8");
  for (const m of src.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["']\.\/(games\/[a-z0-9-]+\/[a-z0-9-]+\.js)["']/g)) copy(path.join(root, m[1]), path.join(out, m[1]));
}

for (const name of ["deployment.json", "game.json"]) {
  const src = path.join(root, "game-data", name);
  if (fs.existsSync(src)) copy(src, path.join(out, "game-data", name));
}

// D-1060 follow-up (RL3, RL4 and the owner agree): every published page gets its menus from tools/site-nav.mjs (and its
// search/share tags from tools/site-seo.mjs) here, at
// publish time. Two PRs that each pass can still leave web/ out of step with site-nav.mjs once both are merged (a menu
// change + a new page); the published site is then still right, and main's tests no longer go red for it.
for (const name of fs.readdirSync(out).filter((n) => n.endsWith(".html"))) {
  // INBOX (Tue 1 Dec): the search and share tags from tools/site-seo.mjs too (the page's title, description, canonical,
  // Open Graph, Twitter), for the pages it lists. sitemap.xml and robots.txt stay as committed (they carry a date).
  const p = path.join(out, name), html = fs.readFileSync(p, "utf8"), seo = SEO_PAGES.find((x) => x.file === name);
  const synced = withNav(name, seo ? withSeo(html, seo) : html);
  if (synced !== html) { fs.writeFileSync(p, synced); console.log(`assemble-site: menus and tags synced from tools/site-nav.mjs and tools/site-seo.mjs: ${name}`); }
}

// Speed: one preload hint per script on every published page (the CSP <meta> makes scripts load one by one without them).
// Then ?v=<commit> on same-site file links (Speed, cache plan): a new publish is always a new file for the browser.
const version = await buildVersion(root);
for (const name of fs.readdirSync(out).filter((n) => n.endsWith(".html"))) {
  const p = path.join(out, name), html = fs.readFileSync(p, "utf8"), built = addVersion(addHints(html), version);
  if (built !== html) fs.writeFileSync(p, built);
}

const banned = [];
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|mjs|py|yml)$/.test(name) || name.startsWith(".ai")) banned.push(path.relative(out, p));
  }
}
walk(out);
if (banned.length) {
  console.error("assemble-site refused:\n" + banned.join("\n"));
  process.exit(1);
}
console.log(`assemble-site: wrote ${path.relative(root, out) || out}`);
