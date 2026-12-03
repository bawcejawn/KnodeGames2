// Speed (Wed 2 Dec, owner 7:40 PM "nothing on the platform should load slow"): what each page asks for at first load.
// For every web/*.html page: how many <script src> tags it has, and the size (KB) of the site's own scripts and
// stylesheets it names. tests/audit/site.page-budget.test.mjs holds every page to its line in tests/audit/page-budget.json.
//   node tools/ci/page-budget.mjs           -> prints today's figures
//   node tools/ci/page-budget.mjs --write   -> writes page-budget.json with 10% headroom (only when a page really grows on purpose)
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const WEB = path.join(root, "web");

export function measure(name) {
  const html = fs.readFileSync(path.join(WEB, name), "utf8");
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g)].map((m) => m[1]);
  const styles = [...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/g)].map((m) => m[1]);
  // RL1 (#332): a module page also loads what its scripts import (static and import("./…")), so those count too, once each.
  let bytes = 0;
  const seen = new Set();
  const add = (f) => {
    if (seen.has(f) || !fs.existsSync(f)) return;
    seen.add(f); bytes += fs.statSync(f).size;
    if (!f.endsWith(".js")) return;
    for (const m of fs.readFileSync(f, "utf8").matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/g)) add(path.resolve(path.dirname(f), m[1]));
  };
  for (const u of [...scripts, ...styles]) {
    if (/^([a-z]+:|\/\/)/i.test(u)) continue;   // outside files are not counted here
    add(path.join(WEB, u.split("?")[0]));
  }
  return { scripts: scripts.length, ownKB: Math.round(bytes / 1024) };
}

export const pages = () => fs.readdirSync(WEB).filter((n) => n.endsWith(".html")).sort();

if (process.argv[1] && process.argv[1].endsWith("page-budget.mjs")) {
  const out = {};
  for (const p of pages()) { const m = measure(p); out[p] = process.argv.includes("--write") ? { scripts: Math.ceil(m.scripts * 1.1), ownKB: Math.ceil(m.ownKB * 1.1) } : m; }
  if (process.argv.includes("--write")) fs.writeFileSync(path.join(root, "tests/audit/page-budget.json"), JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify(out, null, 1));
}
