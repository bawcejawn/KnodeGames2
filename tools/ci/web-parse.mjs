// Every page script must parse the way the browser loads it (RL6 audit, 2 Dec 2026, item 2).
// #276 put a second `let BATCH` into web/overunder.js; the browser refused the whole script and More or Fewer showed
// "Loading…" forever. No check read web/**/*.js as the browser does, so nothing caught it. This one does:
//  1. Every web/**/*.js file and every inline <script> in web/**/*.html is parsed by V8 itself (node:vm), so a syntax
//     error or a repeated let/const/class in one file fails.
//     A file is parsed as a module when a page loads it with type="module", when a module imports it, or when nothing
//     loads it as a classic script and it uses import/export. Otherwise it is parsed as a classic script.
//  2. Classic scripts on one page share one global scope. Loading them in page order into an empty context, with
//     `throw 0;` in front so none of their code runs, makes V8 report a let/const/class declared by two of them.
// Run: node tools/ci/web-parse.mjs   (exit 1 and one line per problem; tested by tests/audit/ci-web-parse.test.mjs)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const NOT_JS = /^(application\/(ld\+)?json|importmap|text\/template|text\/html|speculationrules)$/i;

function walk(dir, ext, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, ext, out);
    else if (e.name.endsWith(ext)) out.push(p);
  }
  return out.sort();
}

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[2] ?? m[3] ?? m[4]) : null;
};

// The <script> tags of one page, in order: { src (absolute file path, or null for inline / off-site), code, module }.
export function pageScripts(htmlFile) {
  const html = fs.readFileSync(htmlFile, "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const tag = m[1], type = (attr(tag, "type") || "").trim();
    if (type && NOT_JS.test(type)) continue;
    const module = /^module$/i.test(type);
    if (type && !module && !/javascript|ecmascript/i.test(type)) continue;
    const src = attr(tag, "src");
    if (src) {
      if (/^([a-z]+:)?\/\//i.test(src) || /^data:/i.test(src)) continue; // off-site: not ours to parse
      const clean = src.split(/[?#]/)[0];
      const file = clean.startsWith("/") ? null : path.resolve(path.dirname(htmlFile), clean);
      out.push({ src: file, absUrl: clean.startsWith("/") ? clean : null, code: null, module });
    } else if (m[2].trim()) out.push({ src: null, code: m[2], module });
  }
  return out;
}

// Relative imports of a module: static `import … from "./x.js"`, `import "./x.js"`, `export … from`, and `import("./x.js")`.
function importsOf(file, code) {
  const out = [];
  const re = /(?:\bimport\s*(?:[\w*{}\s,$]+\s*from\s*)?|\bexport\s*[\w*{}\s,$]*\s*from\s*|\bimport\s*\(\s*)["'](\.{1,2}\/[^"']+)["']/g;
  let m;
  while ((m = re.exec(code))) out.push(path.resolve(path.dirname(file), m[1].split(/[?#]/)[0]));
  return out;
}

const usesModuleSyntax = (code) => /^\s*(import\s*[\w*{"']|export\s)/m.test(code);

// Parse a list of { name, code } as modules with V8. vm.SourceTextModule needs a flag, so this runs in a child.
function parseModules(items) {
  if (!items.length) return [];
  const r = spawnSync(process.execPath, ["--experimental-vm-modules", "--no-warnings", SELF, "--parse-modules"],
    { input: JSON.stringify(items), encoding: "utf8", maxBuffer: 64 << 20 });
  if (r.status !== 0) return [`web-parse: module parser crashed: ${(r.stderr || "").trim().slice(0, 400)}`];
  return JSON.parse(r.stdout);
}

// V8 puts "file:line" on the first line of a classic script's SyntaxError stack.
const where = (e, name) => {
  const first = String(e.stack || "").split("\n")[0];
  const m = first.startsWith(name + ":") && first.slice(name.length + 1).match(/^(\d+)$/);
  return m ? ` (line ${m[1]})` : "";
};
// A module's SyntaxError carries no line; `node --check` on a copy named .mjs finds it (failures only, so rare).
function moduleLine(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kg-web-parse-"));
  try {
    const f = path.join(dir, "m.mjs");
    fs.writeFileSync(f, code);
    const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
    const m = (r.stderr || "").match(/m\.mjs:(\d+)/);
    return m ? ` (line ${m[1]})` : "";
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function parseScript(name, code) {
  try { new vm.Script(code, { filename: name }); return null; }
  catch (e) { return `${name}: ${e.name}: ${e.message}${where(e, name)} [as a classic script]`; }
}

export function checkWeb(webDir) {
  const root = path.resolve(webDir);
  const rel = (f) => "web/" + path.relative(root, f).split(path.sep).join("/");
  const jsFiles = walk(root, ".js");
  const htmlFiles = walk(root, ".html");
  const problems = [];
  const asModule = new Set(), asClassic = new Set();
  const inlineModules = [], inlineClassic = [];
  const pages = [];
  for (const h of htmlFiles) {
    const list = pageScripts(h);
    pages.push({ h, list });
    list.forEach((s, i) => {
      const name = s.src ? s.src : `${rel(h)} inline script #${i + 1}`;
      if (s.absUrl) return; // site-root path ("/x.js"): resolved below
      if (s.src && !fs.existsSync(s.src)) { problems.push(`${rel(h)}: loads ${rel(s.src)}, which does not exist`); return; }
      if (s.src) (s.module ? asModule : asClassic).add(s.src);
      else (s.module ? inlineModules : inlineClassic).push({ name, code: s.code });
    });
    for (const s of list) if (s.absUrl) {
      const f = path.join(root, s.absUrl);
      if (!fs.existsSync(f)) problems.push(`${rel(h)}: loads ${s.absUrl}, which does not exist in web/`);
      else (s.module ? asModule : asClassic).add(f);
    }
  }
  const code = new Map(jsFiles.map((f) => [f, fs.readFileSync(f, "utf8")]));
  // Anything a module imports is a module too.
  const queue = [...asModule, ...inlineModules.map((m) => ({ inline: m }))];
  for (const f of jsFiles) if (!asClassic.has(f) && !asModule.has(f) && usesModuleSyntax(code.get(f))) { asModule.add(f); queue.push(f); }
  while (queue.length) {
    const q = queue.shift();
    const file = typeof q === "string" ? q : path.join(root, "__inline__.js");
    const src = typeof q === "string" ? code.get(q) ?? "" : q.inline.code;
    for (const dep of importsOf(file, src)) {
      if (!dep.startsWith(root) || asModule.has(dep)) continue;
      if (!fs.existsSync(dep)) { problems.push(`${typeof q === "string" ? rel(q) : q.inline.name}: imports ${rel(dep)}, which does not exist`); continue; }
      asModule.add(dep); queue.push(dep);
    }
  }
  // 1. Each file, the way the browser reads it (both ways if pages load it both ways).
  const modules = [];
  for (const f of jsFiles) {
    if (asModule.has(f)) modules.push({ name: rel(f), code: code.get(f) });
    if (asClassic.has(f) || !asModule.has(f)) { const p = parseScript(rel(f), code.get(f)); if (p) problems.push(p); }
  }
  for (const s of inlineClassic) { const p = parseScript(s.name, s.code); if (p) problems.push(p); }
  problems.push(...parseModules([...modules, ...inlineModules]));
  // 2. Classic scripts of one page, in order, in one shared global scope.
  for (const { h, list } of pages) {
    const ctx = vm.createContext({});
    const seen = [];
    list.forEach((s, i) => {
      if (s.module) return;
      const file = s.src || (s.absUrl ? path.join(root, s.absUrl) : null);
      const name = file ? rel(file) : `inline script #${i + 1}`;
      const src = file ? code.get(file) : s.code;
      if (src == null || parseScript(name, src)) return; // missing, or already reported as not parsing on its own
      try { new vm.Script("throw 0;" + src, { filename: name }).runInContext(ctx, { timeout: 2000 }); }
      catch (e) {
        if (e === 0) { seen.push(name); return; }
        if (e && e.name === "SyntaxError" && seen.length) problems.push(`${rel(h)}: ${name} clashes with a script loaded before it (${seen.join(", ")}): ${e.message}`);
      }
      seen.push(name);
    });
  }
  return [...new Set(problems)];
}

if (process.argv[2] === "--parse-modules") {
  const items = JSON.parse(fs.readFileSync(0, "utf8"));
  const out = [];
  for (const { name, code } of items) {
    try { new vm.SourceTextModule(code, { identifier: name }); }
    catch (e) { out.push(`${name}: ${e.name}: ${e.message}${moduleLine(code)} [as a module]`); }
  }
  process.stdout.write(JSON.stringify(out));
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Default: the published site (web/ plus the game files tools/ci/assemble-site.mjs copies in), built into a temp folder.
  let dir = process.argv[2], tmp = null;
  if (!dir) {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kg-web-parse-site-"));
    dir = path.join(tmp, "site");
    const r = spawnSync(process.execPath, [path.join(path.dirname(SELF), "assemble-site.mjs"), dir], { stdio: "inherit" });
    if (r.status !== 0) { console.error("web-parse: assemble-site failed"); process.exit(1); }
  }
  const problems = checkWeb(dir);
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  for (const p of problems) console.error(`web-parse: ${p}`);
  if (problems.length) process.exit(1);
  console.log("web-parse: every page script parses the way the browser loads it");
}
