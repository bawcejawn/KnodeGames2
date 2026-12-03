// Shared Game Kit: the replay/shadow compare (KIT-MIGRATION-PLAN §3). It compares the files a game's OLD recorder
// published (live) with the files the kit wrote for the same weeks (a replay folder or the `kit-shadow` branch's
// `<slug>/` folder). Read-only: it never writes to a data branch and never touches a vault file.
//
// Per game: an optional hook `games/<slug>/compare.ts` exporting
//   compare(oldFile, newFile, name): string[]    one line per difference ([] = same); oldFile/newFile are parsed JSON
//   files?: RegExp                               which file names the game compares (default: every .json file)
// Without a hook a file must be byte for byte the same.
// Agreed differences (listed in the game's switch PR) are passed as `agreed`: each a substring or /regex/; a matching
// line is reported as agreed, not as a difference.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// isFinal (Golf, #274): what "final" means for this game's files, for the shadow's finalOnly compare. Without it a file is
// final when it says `state: "final"` (the kit's own week files). Golf's week files say `final: true` (D-1035).
export type CompareHook = { compare?: (oldFile: any, newFile: any, name: string) => string[]; files?: RegExp; isFinal?: (json: any, name: string) => boolean };
export type CompareReport = {
  slug: string;
  files: number;                       // files compared (present on both sides)
  diffs: { file: string; line: string }[];
  agreed: { file: string; line: string }[];
  onlyLive: string[];                  // published by the old recorder, missing from the kit's output
  onlyKit: string[];                   // written by the kit, not published by the old recorder
  notComparable: string[];             // finalOnly: files not final on both sides (a live week, or published only before the shadow began)
  same: boolean;                       // no unexplained difference and no file on one side only
};

/** Every file under `dir`, as paths relative to it with "/" separators. Folders starting with "." are skipped. */
export function listFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string, rel: string) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r); else if (e.isFile()) out.push(r);
    }
  };
  walk(dir, "");
  return out.sort();
}

/** The first path where two JSON values differ ("" when equal), for the byte-for-byte default's message. */
export function firstDiff(a: any, b: any, at = ""): string {
  if (JSON.stringify(a) === JSON.stringify(b)) return "";
  if (a && b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b)) {
    if (Array.isArray(a) && a.length !== b.length) return `${at || "(top)"} length ${a.length} vs ${b.length}`;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = firstDiff(a[k], b[k], `${at}${Array.isArray(a) ? `[${k}]` : `.${k}`}`);
      if (d) return d;
    }
    return `${at || "(top)"} key order differs`;
  }
  const s = (x: any) => (x === undefined ? "missing" : JSON.stringify(x)?.slice(0, 120));
  return `${at || "(top)"} live ${s(a)} | kit ${s(b)}`;
}

const asRule = (s: string) => (s.length > 2 && s.startsWith("/") && s.endsWith("/") ? new RegExp(s.slice(1, -1)) : s);
const matches = (line: string, rules: (string | RegExp)[]) => rules.some((r) => (typeof r === "string" ? line.includes(r) : r.test(line)));

/** Compares one file; returns its difference lines. */
export function compareFile(liveRaw: string, kitRaw: string, name: string, hook: CompareHook = {}): string[] {
  if (liveRaw === kitRaw) return [];
  if (!hook.compare || !name.endsWith(".json")) {
    let detail = "bytes differ";
    try { detail = firstDiff(JSON.parse(liveRaw), JSON.parse(kitRaw)) || "same JSON, different bytes (spacing or key order)"; } catch { /* not JSON */ }
    return [`${name}: ${detail}`];
  }
  let a: any, b: any;
  try { a = JSON.parse(liveRaw); b = JSON.parse(kitRaw); } catch (e) { return [`${name}: not JSON (${(e as Error).message})`]; }
  return hook.compare(a, b, path.posix.basename(name)).map((l) => (l.startsWith(name) || l.startsWith(path.posix.basename(name)) ? l : `${name}: ${l}`));
}

/** Compares the live folder with the kit's folder for one game. */
/** A JSON file that says it is final (`state: "final"`). Files without a state (board.json, index.json) are not "final". */
export function isFinal(raw: string, name = "", hook: CompareHook = {}): boolean {
  try {
    const j = JSON.parse(raw);
    return hook.isFinal ? !!hook.isFinal(j, path.posix.basename(name)) : !!j && typeof j === "object" && j.state === "final";
  } catch { return false; }
}

/** Compares the live folder with the kit's folder for one game.
 *  finalOnly (the shadow job, part 2): only files final on BOTH sides are compared. A file final on one side only, or not
 *  final anywhere, is listed as not comparable; a file the kit finalised that live never published is still a difference. */
export function compareFolders(slug: string, liveDir: string, kitDir: string, hook: CompareHook = {}, agreedIn: string[] = [], opts: { finalOnly?: boolean } = {}): CompareReport {
  const want = (f: string) => (hook.files ? hook.files.test(path.posix.basename(f)) || hook.files.test(f) : f.endsWith(".json"));
  const live = listFiles(liveDir).filter(want), kit = listFiles(kitDir).filter(want);
  const kitSet = new Set(kit), liveSet = new Set(live);
  const rules = agreedIn.map(asRule);
  const rep: CompareReport = { slug, files: 0, diffs: [], agreed: [], onlyLive: live.filter((f) => !kitSet.has(f)), onlyKit: kit.filter((f) => !liveSet.has(f)), notComparable: [], same: false };
  if (opts.finalOnly) {
    // Published live before the shadow began (or a live week): nothing to compare yet.
    rep.notComparable.push(...rep.onlyLive); rep.onlyLive = [];
    // The kit finalised a week the old recorder never published: a real difference. Anything else: not comparable.
    const kitOnly = rep.onlyKit; rep.onlyKit = [];
    for (const f of kitOnly) (isFinal(fs.readFileSync(path.join(kitDir, f), "utf8"), f, hook) ? rep.onlyKit : rep.notComparable).push(f);
    // RL1 (#274): a week final in live that the kit should have finalised by now is a difference (a kit that stops
    // finalising can't pass the shadow weeks). "By now" = from the kit's first week up to, not including, its newest final week.
    const wk = (f: string) => { const m = /W(\d{3,4})/.exec(f); return m ? Number(m[1]) : null; };
    const kitWeeks = kit.map(wk).filter((w): w is number => w !== null);
    const kitFinal = kit.filter((f) => isFinal(fs.readFileSync(path.join(kitDir, f), "utf8"), f, hook)).map(wk).filter((w): w is number => w !== null);
    if (kitWeeks.length && kitFinal.length) {
      const first = Math.min(...kitWeeks), newest = Math.max(...kitFinal);
      for (const f of live) {
        const w = wk(f);
        if (w === null || w < first || w >= newest || !isFinal(fs.readFileSync(path.join(liveDir, f), "utf8"), f, hook)) continue;
        if (!kitSet.has(f) || !isFinal(fs.readFileSync(path.join(kitDir, f), "utf8"), f, hook)) {
          rep.notComparable = rep.notComparable.filter((x) => x !== f);
          rep.diffs.push({ file: f, line: `${f}: final in live, not final in the kit` });
        }
      }
    }
  }
  for (const f of live.filter((x) => kitSet.has(x))) {
    if (rep.diffs.some((d) => d.file === f)) continue;
    const a = fs.readFileSync(path.join(liveDir, f), "utf8"), b = fs.readFileSync(path.join(kitDir, f), "utf8");
    if (opts.finalOnly && !(isFinal(a, f, hook) && isFinal(b, f, hook))) { rep.notComparable.push(f); continue; }
    rep.files++;
    for (const line of compareFile(a, b, f, hook))
      (matches(line, rules) ? rep.agreed : rep.diffs).push({ file: f, line });
  }
  for (const f of rep.onlyLive) { const line = `${f}: only in live`; if (matches(line, rules)) { rep.agreed.push({ file: f, line }); } }
  for (const f of rep.onlyKit) { const line = `${f}: only in kit`; if (matches(line, rules)) { rep.agreed.push({ file: f, line }); } }
  const agreedFiles = new Set(rep.agreed.filter((x) => /: only in (live|kit)$/.test(x.line)).map((x) => x.file));
  rep.onlyLive = rep.onlyLive.filter((f) => !agreedFiles.has(f));
  rep.onlyKit = rep.onlyKit.filter((f) => !agreedFiles.has(f));
  // Golf (#274): no vacuous pass. In the shadow, comparing nothing (every file "not comparable") is not "the same"...
  // RL1 (#274): ...but a game's first shadow week (the kit has only the week it started in) compares nothing and is not a
  // failure. "Should have compared something" = both sides hold a week older than the newest week on either side.
  const wkOf = (f: string) => { const m = /W(\d{3,4})/.exec(f); return m ? Number(m[1]) : null; };
  const allWeeks = [...live, ...kit].map(wkOf).filter((w): w is number => w !== null);
  const newestWeek = allWeeks.length ? Math.max(...allWeeks) : null;
  const pastWeekOnBoth = newestWeek !== null && live.some((f) => kitSet.has(f) && wkOf(f) !== null && (wkOf(f) as number) < newestWeek);
  rep.same = rep.diffs.length === 0 && rep.onlyLive.length === 0 && rep.onlyKit.length === 0 && (!opts.finalOnly || rep.files > 0 || !pastWeekOnBoth);
  return rep;
}

/** The game's hook, if `games/<slug>/compare.ts` exists. */
export async function loadHook(slug: string, root = process.cwd()): Promise<CompareHook> {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`compare: bad game name "${slug}"`);
  const f = path.join(root, "games", slug, "compare.ts");
  if (!fs.existsSync(f)) return {};
  const m = await import(pathToFileURL(f).href);
  return { compare: m.compare, files: m.files, isFinal: m.isFinal };
}

/** One alert line per difference, naming the game and the file (the shared compare job's alert). */
export function alertLines(rep: CompareReport, max = 20): string[] {
  const all = [
    ...rep.diffs.map((d) => `${rep.slug}: ${d.line}`),
    ...rep.onlyLive.map((f) => `${rep.slug}: ${f}: only in live`),
    ...rep.onlyKit.map((f) => `${rep.slug}: ${f}: only in kit`),
  ];
  return all.length > max ? [...all.slice(0, max), `${rep.slug}: … and ${all.length - max} more`] : all;
}
