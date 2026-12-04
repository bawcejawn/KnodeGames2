/**
 * RECORDER WATCHDOG (recorder health, part 2; claude/architecture/RECORDER-HEALTH-DESIGN-2026-12-02.md). Runs inside
 * the node watchdog's job (watch.yml, every 30 minutes). Read-only: it fetches the public data branches without a token,
 * writes nothing but its own entry in watch-state.json, and runs no install.
 *
 * Two checks, each emailing ONCE per incident (then a reminder every 12 hours while it lasts):
 *  - gap 4: a kit game whose health.json `at` (its newest FINISHED run) is older than 2 x its freshness target. A run
 *    cancelled in a queue doesn't count against it while another run of the hour finished (Combo's ask).
 *  - gap 3: any game (old recorders included: games.yml, combo.yml, race.yml) that was paid last week and still has no
 *    vault file for the week that ended, 12 hours before that week's results deadline (Thursday 00:00 UTC).
 * A game with no health.json yet (before its first run with the health file) is a notice, not an alarm.
 * Old recorders until their kit switch (Combo, task #22, Combo DoD-2; combo.yml until Thu 31 Dec):
 *  - stale: the recorder's own index file (combo/index.json `updated`, written by every finished run) older than 2 x
 *    its 1 h target. Cancelled queue runs don't count; only "no run of the last 2 h finished" emails.
 *  - early vault: paid last week and still no vault file when the payout close starts (Mon 7 AM ET = week end + 12 h),
 *    so the owner hears it on Monday morning, not only before the Thursday deadline.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const GENESIS_MS = 1792368000_000;          // the vault's week 0: Mon 19 Oct 2026 00:00 UTC
export const WEEK_MS = 7 * 86_400_000;
export const DEADLINE_AFTER_END_MS = 3 * 86_400_000; // results deadline: Thursday 00:00 UTC after the week ends
export const WARN_BEFORE_DEADLINE_MS = 12 * 3_600_000;
export const REMIND_MS = 12 * 3_600_000;
const H = 3_600_000;

// Never-void plan (D-1038 §3; claude/architecture/NEVER-VOID-ARCH-PART-2026-12-02.md): the Producer Bracket's next week
// is seeded Sunday 00:00 UTC (web/bracket-math.js seedTime) and turns void if still unseeded 24 h later (bot/games/bracket.ts
// SEED_GRACE), i.e. at the week's start (Monday 00:00 UTC = Sunday 7 PM ET). From seeding + 2 h until then, a next-week file
// that is missing or not open is an alert, every 3 hours; for 6 h after the deadline one "was voided" line.
export const BRACKET_SEED_BEFORE_MS = 86_400_000;
export const BRACKET_ALERT_AFTER_SEED_MS = 2 * 3_600_000;
export const BRACKET_REMIND_MS = 3 * 3_600_000;
export const BRACKET_AFTER_DEADLINE_MS = 6 * 3_600_000;
const etTime = (ms) => new Date(ms).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }) + " ET";

/** Pure: the Bracket's next-week problem right now, or null. `read(file)` reads games-data. `testWeek`: a by-hand test alert. */
export function bracketProblem({ now, read, testWeek }) {
  if (testWeek != null) return { id: `bracket:test:${testWeek}`, remind: 0, text: `TEST: Producer Bracket week ${testWeek} is not published. It turns void at ${etTime(GENESIS_MS + testWeek * WEEK_MS)}. (A test alert started by hand: nothing is wrong.)` };
  const w = weekOf(now) + 1, start = GENESIS_MS + w * WEEK_MS, seed = start - BRACKET_SEED_BEFORE_MS;
  const cur = weekOf(now), after = now - (GENESIS_MS + cur * WEEK_MS) < BRACKET_AFTER_DEADLINE_MS;
  const check = (wk, late) => {
    const raw = read(`bracket/W${String(wk).padStart(3, "0")}.json`);
    let j = null; try { j = raw == null ? null : JSON.parse(raw); } catch { j = null; }
    // seeded: "open" (or later "final"), or "none" (too few producers: no bracket this week, not a failure)
    const ok = j && j.week === wk && j.seeding && typeof j.seeding === "object" && (j.status === "open" || j.status === "final" || j.status === "none");
    if (ok) return null;
    const what = raw == null ? "is not published" : !j ? "can't be read" : j.status === "void" ? "is void" : "is published but not seeded";
    if (late) return { id: `bracket:void:${wk}`, remind: Infinity, text: `Producer Bracket week ${wk} ${what} after its deadline (${etTime(GENESIS_MS + wk * WEEK_MS)}): it was voided. Runbook: docs/games/ProducerBracket-RUNBOOK.md` };
    const h = Math.max(0, Math.ceil((GENESIS_MS + wk * WEEK_MS - now) / 3_600_000));
    return { id: `bracket:seed:${wk}`, remind: BRACKET_REMIND_MS, text: `Producer Bracket week ${wk} ${what}. It turns void at ${etTime(GENESIS_MS + wk * WEEK_MS)} (in about ${h} h). Runbook: docs/games/ProducerBracket-RUNBOOK.md` };
  };
  if (now >= seed + BRACKET_ALERT_AFTER_SEED_MS && now < start) return check(w, false);
  if (after) return check(weekOf(now), true);
  return null;
}

/** Old (non-kit) recorders the watchdog also times, until each one's kit switch. */
export const OLD_RECORDERS = [
  { id: "combo", branch: "games-data", index: "combo/index.json", field: "updated", targetMs: 3_600_000, vault: "combo/vault", until: Date.UTC(2026, 11, 31, 12) },
];
/** The payout close starts Monday 7 AM ET = 12 h after the week ends (Monday 00:00 UTC). */
export const CLOSE_START_AFTER_END_MS = 12 * 3_600_000;

export const weekOf = (ms) => Math.floor((ms - GENESIS_MS) / WEEK_MS);
export const weekEnd = (w) => GENESIS_MS + (w + 1) * WEEK_MS;

/**
 * Pure: the problems right now. `trees`: { [branch]: { list(folder) -> names, read(file) -> text | null } }.
 * `kitGames`: [{ slug, branch }]. `folders`: [{ id, branch, vault }] (vault = the folder holding W<n>.json).
 */
export function findProblems({ now, trees, kitGames, folders, oldRecorders = [] }) {
  const out = [];
  const lastEnded = weekOf(now) - 1;
  for (const o of oldRecorders) {
    if (now >= o.until) continue;
    const raw = trees[o.branch]?.read(o.index);
    let at = NaN; try { at = Date.parse(JSON.parse(raw ?? "null")?.[o.field]); } catch { at = NaN; }
    if (raw == null || !Number.isFinite(at)) out.push({ id: `old:${o.id}`, notice: true, text: `${o.id}: its ${o.index} can't be read yet` });
    else if (now - at > 2 * o.targetMs) out.push({ id: `stale:${o.id}`, text: `${o.id}: no ${o.id} recorder run has finished since ${new Date(at).toISOString()} (${Math.floor((now - at) / H)} h; over 2 x its ${o.targetMs / H} h target). Check its workflow and the Worker` });
    const names = new Set(trees[o.branch]?.list(o.vault) ?? []);
    if (now >= weekEnd(lastEnded) + CLOSE_START_AFTER_END_MS && names.has(`W${lastEnded - 1}.json`) && !names.has(`W${lastEnded}.json`)) {
      out.push({ id: `vault-early:${o.id}:W${lastEnded}`, text: `${o.id}: no vault file for week ${lastEnded} (paid last week) and the payout close has started (Mon 7 AM ET): check its recorder` });
    }
  }
  for (const g of kitGames) {
    const raw = trees[g.branch]?.read(`${g.slug}/health.json`);
    if (raw == null) { out.push({ id: `health:${g.slug}`, notice: true, text: `${g.slug}: no health.json yet (it appears after the first kit run with the recorder health file)` }); continue; }
    let h; try { h = JSON.parse(raw); } catch { h = null; }
    if (!h || !Number.isSafeInteger(h.at) || !Number.isSafeInteger(h.target)) { out.push({ id: `health:${g.slug}`, text: `${g.slug}: its health.json can't be read` }); continue; }
    if (now - h.at > 2 * h.target) out.push({ id: `stale:${g.slug}`, text: `${g.slug}: no kit run has finished since ${new Date(h.at).toISOString()} (${Math.floor((now - h.at) / H)} h; over 2 x its ${h.target / H} h target). Check the kit-games workflow and the Worker` });
  }
  const last = weekOf(now) - 1;                      // the newest week that has ended
  const due = weekEnd(last) + DEADLINE_AFTER_END_MS;
  if (now >= due - WARN_BEFORE_DEADLINE_MS) {
    for (const f of folders) {
      const names = new Set(trees[f.branch]?.list(f.vault) ?? []);
      if (names.has(`W${last - 1}.json`) && !names.has(`W${last}.json`)) {
        out.push({ id: `vault:${f.id}:W${last}`, text: `${f.id}: no vault file for week ${last} (paid last week), and its results deadline is ${new Date(due).toISOString()}: check its recorder` });
      }
    }
  }
  return out;
}

/** Pure: which problems email this run (a new one, or a reminder), and the state to keep. */
export function decide(problems, state, now) {
  const next = {}, email = [], notices = [];
  for (const p of problems) {
    if (p.notice) { notices.push(p.text); continue; }
    const was = state?.[p.id];
    const first = Number.isSafeInteger(was?.first) ? was.first : now;
    const lastMail = Number.isSafeInteger(was?.mailed) ? was.mailed : null;
    const mail = lastMail === null || now - lastMail >= (p.remind ?? REMIND_MS);
    next[p.id] = { first, mailed: mail ? now : lastMail };
    (mail ? email : notices).push(p.text + (lastMail !== null && mail ? ` (still, since ${new Date(first).toISOString()})` : ""));
  }
  return { email, notices, state: next };
}

/** The kit games and their data branches, from games/<slug>/game.json (a kit game has a GameModule recorder.ts). */
export function kitGamesFrom(root) {
  const out = [];
  for (const slug of fs.readdirSync(path.join(root, "games")).sort()) {
    const dir = path.join(root, "games", slug), rec = path.join(dir, "recorder.ts"), man = path.join(dir, "game.json");
    if (!fs.existsSync(rec) || !fs.existsSync(man) || !/GameModule/.test(fs.readFileSync(rec, "utf8"))) continue;
    const m = /^([a-z0-9-]+):([a-z0-9-]+)\/vault$/.exec(JSON.parse(fs.readFileSync(man, "utf8"))?.data?.vaultFolder ?? "");
    if (m && m[2] === slug) out.push({ slug, branch: m[1] });
  }
  return out;
}

function gitTree(repoUrl, branch, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const git = (...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  if (!fs.existsSync(path.join(dir, ".git"))) git("init", "-q");
  git("fetch", "-q", "--depth", "1", repoUrl, branch);
  return {
    list: (folder) => { try { return git("ls-tree", "--name-only", `FETCH_HEAD:${folder}`).split("\n").filter(Boolean); } catch { return []; } },
    read: (file) => { try { return git("show", `FETCH_HEAD:${file}`); } catch { return null; } },
  };
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const repo = `https://github.com/${process.env.GITHUB_REPOSITORY || "bawcejawn/KnodeGames2"}.git`;
  const tmp = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || "/tmp", "watch-rec-"));
  const trees = {};
  for (const b of ["games-data", "race-data"]) {
    try { trees[b] = gitTree(repo, b, path.join(tmp, b)); } catch (e) { console.log(`::warning title=Recorder watchdog::${b} couldn't be fetched this run (${e.message}); next run tries again`); }
  }
  const kitGames = kitGamesFrom(root);
  // Every game folder on games-data, plus Race's vault at race-data's root (old recorders included).
  const folders = [...(trees["games-data"]?.list("") ?? []).filter((n) => /^[a-z][a-z0-9-]{1,23}$/.test(n)).map((n) => ({ id: n, branch: "games-data", vault: `${n}/vault` })), { id: "race", branch: "race-data", vault: "vault" }];
  const now = Number(process.env.WATCH_NOW_MS || Date.now());   // the tests set a clock; the workflow never does
  const STATE = "watch-state.json";
  let all = {}; try { all = JSON.parse(fs.readFileSync(STATE, "utf8")); } catch { all = {}; }
  const testWeek = /^[0-9]{1,4}$/.test(process.env.WATCH_BRACKET_TEST_WEEK || "") ? Number(process.env.WATCH_BRACKET_TEST_WEEK) : null;
  const gd = trees["games-data"];
  const bp = gd ? bracketProblem({ now, read: gd.read, testWeek }) : null;
  const { email, notices, state } = decide([...findProblems({ now, trees, kitGames, folders, oldRecorders: OLD_RECORDERS }), ...(bp ? [bp] : [])], all.recorders, now);
  fs.writeFileSync(STATE, JSON.stringify({ ...all, recorders: state }, null, 2));
  for (const n of notices) console.log(`::notice title=Recorder watchdog::${n}`);
  for (const e of email) console.log(`::error title=Recorder watchdog::${e}`);
  console.log(`Recorder watchdog: ${kitGames.length} kit game(s), ${folders.length} vault folder(s) checked; ${email.length} alert(s), ${notices.length} notice(s).`);
  if (email.length) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.log(`::warning title=Recorder watchdog::stopped (${e.message})`); });
