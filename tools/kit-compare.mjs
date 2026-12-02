// npm run kit:compare -- <game> <live folder> <kit folder> [--agreed <file>] [--report <file>]
// Compares a game's old published files with the kit's files for the same weeks (KIT-MIGRATION-PLAN §3) and prints
// one line per difference. Uses games/<game>/compare.ts when it exists, else byte for byte. Exit 0 = same (or only
// agreed differences), 1 = differences, 2 = bad arguments. Read-only: it writes nothing but the --report file.
// --final-only: compare only files final on both sides (the shadow job); others are listed as not comparable.
// --agreed: a text file, one agreed difference per line (a piece of the line, or /regex/); # starts a comment.
import fs from "node:fs";
import { compareFolders, loadHook, alertLines } from "../kit/testing/compare.ts";

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const agreedFile = opt("--agreed"), reportFile = opt("--report");
const fo = args.indexOf("--final-only"), finalOnly = fo >= 0; if (finalOnly) args.splice(fo, 1);
const [slug, live, kit] = args;
if (!slug || !live || !kit || !fs.existsSync(live) || !fs.existsSync(kit)) {
  console.error("usage: npm run kit:compare -- <game> <live folder> <kit folder> [--final-only] [--agreed <file>] [--report <file>]");
  process.exit(2);
}
const agreed = agreedFile ? fs.readFileSync(agreedFile, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")) : [];
const rep = compareFolders(slug, live, kit, await loadHook(slug), agreed, { finalOnly });
if (reportFile) fs.writeFileSync(reportFile, JSON.stringify(rep, null, 2) + "\n");
console.log(`kit:compare ${slug}: ${rep.files} files compared, ${rep.diffs.length} differences, ${rep.agreed.length} agreed, ${rep.onlyLive.length} only in live, ${rep.onlyKit.length} only in kit${finalOnly ? `, ${rep.notComparable.length} not comparable (not final on both sides)` : ""}`);
for (const l of alertLines(rep, 200)) console.log(l);
process.exit(rep.same ? 0 : 1);
