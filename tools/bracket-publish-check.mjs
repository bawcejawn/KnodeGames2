// The publish job's Producer Bracket check (.github/workflows/games.yml, the Python block ending "bracket check done"),
// run outside the workflow on a folder of Bracket files. Used by the seeding rehearsal (BRACKET_REHEARSE_WEEK, plan
// D-1038 C2) and its test. It runs the workflow's own code, read from games.yml, so it can never drift from it.
//   bracketPublishCheck(dir, pub, nowMs, env) → { held: [...file names held, "!alert" for an email], out }
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The Bracket's Python check, exactly as the workflow runs it (its 10-space YAML indent removed). */
export function bracketCheckCode(yml = fs.readFileSync(path.join(APP, ".github/workflows/games.yml"), "utf8")) {
  yml = yml.replace(/\r\n/g, "\n");   // a Windows checkout (core.autocrlf) has CRLF line ends
  const pys = [...yml.matchAll(/<<'PY'\n([\s\S]*?)\n\s*PY\n/g)].map((m) => m[1].split("\n").map((l) => l.replace(/^ {10}/, "")).join("\n"));
  const code = pys.find((p) => p.includes("bracket check done"));
  if (!code) throw new Error("the Producer Bracket check was not found in .github/workflows/games.yml");
  return code;
}

/** Run the check on `dir` (this run's files) against `pub` (the published files), with the job's clock at `nowMs`.
 *  `env`: BRACKET_RULER_FROM_WEEK / BRACKET_RULER_MODE as the publish step gets them (unset = "").
 *  `code`: the check's Python (default: the workflow's own; the tests pass an older version to prove a rehearsal catches it). */
export function bracketPublishCheck(dir, pub, nowMs, env = {}, code = bracketCheckCode()) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bracket-check-"));
  const heldFile = path.join(tmp, "held");
  fs.writeFileSync(heldFile, "");
  try {
    const out = execFileSync(process.env.PYTHON || (process.platform === "win32" ? "python" : "python3"), ["-c", code, dir, pub, heldFile], {
      stdio: "pipe",
      env: {
        ...process.env,
        CHECK_NOW_MS: String(nowMs),
        BRACKET_RULER_FROM_WEEK: env.BRACKET_RULER_FROM_WEEK ?? "",
        BRACKET_RULER_MODE: env.BRACKET_RULER_MODE ?? "",
        BRACKET_RULER_PY: path.join(APP, "ruler/vhp_ruler.py"),
        BRACKET_RULER_TL: "",
        BRACKET_RULER_VHP_DATA: "",
      },
    }).toString();
    return { held: fs.readFileSync(heldFile, "utf8").split("\n").filter(Boolean), out };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
