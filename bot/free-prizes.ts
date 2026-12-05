/**
 * Free-prize switches: the owner turns each game's free 2 + 1 VHP prize on or off, from the NEXT vault week on
 * (owner, 2026-11-03, D-082). Every game is added to the vault with the free prize allowed (`game-add … --free`);
 * this switch decides whether the bot posts that week's free winners. A week whose switch is off gets no winners
 * posted, so the vault sends that game's free prize back to the pool when the week finalizes (Kpred finalize: an unwon
 * prize returns to the pool). The switch can only hold back a prize the vault already allows; it can never pay more.
 *
 * The file is free-prizes.json, the only file on the `prize-settings` branch (published like names-data, with the
 * owner's own git login):
 *
 *   { "v": 1, "games": { "2": [ { "from": 3, "on": true, "set": "2026-11-03T17:00:00.000Z" } ], … } }
 *
 * Each game has a list of changes. `from` is the first vault week it applies to, `set` when it was made. A change only
 * counts if it was made before week `from` started, so a change never reaches the week in progress or a past week.
 *
 * SEC-05 / AB-077 (Vault): `set` is written by whoever pushes the file, so it can be backdated. The hourly vault bot
 * therefore also records, in its sealed state (game-data/bot-state.json, `prizeSeen`), the first time it SAW each change.
 * A change counts only if it was also first seen before its week started (plus SEEN_GRACE_MS, one missed hourly run).
 * The changes published before this rule (TRUSTED, read from the branch on 1 Dec 2026) count by `set` alone. So a push
 * during a week can never switch that week's free prize off, whatever its `set` says. Publish a change by Sunday 22:00
 * UTC (5 PM ET) so the bot sees it before Monday 00:00 UTC.
 * A game with no change that counts follows its vault registration (free prize allowed = on). No file at all (the
 * branch doesn't exist yet): every game follows its registration, as before the switch existed.
 *
 *   npm run prizes -- list                     the switches now and for next week
 *   npm run prizes -- on  <game> [--send]      free prize on from next Monday 00:00 UTC
 *   npm run prizes -- off <game> [--send]      free prize off from next Monday 00:00 UTC
 *   … --send --from <week>                     optional: refuse unless the change is still for that week
 *
 * Without --send nothing is published (a preview). Nothing is published between Sunday 23:30 and Monday 00:30 UTC.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const BRANCH = "prize-settings";
export const FILE = "free-prizes.json";
/** Vault week 0 began Mon 19 Oct 2026 00:00 UTC; weeks are 7 days (the contract's genesis_time / week_length). */
export const GENESIS_MS = Date.UTC(2026, 9, 19);
export const WEEK_MS = 7 * 24 * 3_600_000;
/** The vault's game ids. Game 1 (Daily Questions) is on the switch from v6.1's rule week (D-136, owner 5 Nov): from then
 *  its free winners come from its results file like every game's, and the bot posts them only when the switch is on.
 *  Weeks before the rule week pay game 1's free prize the old way (settle and claim); the switch doesn't reach them. */
export const GAMES: Record<string, string> = {
  "1": "Daily Questions", "2": "Who Signs Block X", "3": "Survivor", "4": "Fantasy Producers", "6": "Block Golf", "7": "Producer Race",
  "8": "Combo Card", "9": "Producer Bracket", "13": "Last Node Standing", "16": "Over Under", "17": "Knode Games VS",
};
const MAX_CHANGES = 200;
const ISO_UTC = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/;
/** Repo Lens FP-3 / FP-4: no publishing within 30 minutes of Monday 00:00 UTC, so a slow PC clock or a preview and a
 *  send either side of midnight can't land a change in the wrong week. */
export const QUIET_MS = 30 * 60_000;
export function nearWeekEdge(now: number, genesis = GENESIS_MS, weekLen = WEEK_MS): boolean {
  const into = (now - genesis) % weekLen;
  return into < QUIET_MS || weekLen - into < QUIET_MS;
}

/** `seen` is never in the file (checkSwitches refuses it): the bot adds it in memory from its own state (withSeen). */
export type Change = { from: number; on: boolean; set: string; seen?: number };
export type Switches = { v: 1; games: Record<string, Change[]> };

export const weekOf = (t: number, genesis = GENESIS_MS, weekLen = WEEK_MS) => (t < genesis ? 0 : Math.floor((t - genesis) / weekLen));
export const weekStart = (w: number, genesis = GENESIS_MS, weekLen = WEEK_MS) => genesis + w * weekLen;
export const empty = (): Switches => ({ v: 1, games: {} });

/** Checks a switches file. Returns the reason it can't be used, or "". */
export function checkSwitches(s: any): string {
  if (!s || typeof s !== "object" || s.v !== 1 || !s.games || typeof s.games !== "object" || Array.isArray(s.games)) return "not a v1 switches file";
  for (const [id, list] of Object.entries(s.games)) {
    if (!/^[0-9]{1,3}$/.test(id)) return `bad game id ${id}`;
    if (!Array.isArray(list) || list.length > MAX_CHANGES) return `game ${id}: changes must be a list (at most ${MAX_CHANGES})`;
    let last = -1;
    for (const c of list as any[]) {
      // SEC-05: only these three fields; a file can't carry its own `seen`.
      if (c && typeof c === "object" && Object.keys(c).some((k) => k !== "from" && k !== "on" && k !== "set")) return `game ${id}: a change may only have from, on and set`;
      // Repo Lens FP-7: `set` is a strict UTC ISO time (read the same everywhere).
      if (!c || !Number.isInteger(c.from) || c.from < 0 || typeof c.on !== "boolean" || typeof c.set !== "string" || !ISO_UTC.test(c.set) || !Number.isFinite(Date.parse(c.set)))
        return `game ${id}: each change needs from (a week), on (true/false) and set (a time)`;
      if (c.from < last) return `game ${id}: changes must be in week order`;
      last = c.from;
    }
  }
  return "";
}

/**
 * Is game `game`'s free prize on for vault week `w`? null = no change counts: follow the vault registration.
 * A change counts only if it was set before its week started (never reaches a week in progress or past).
 */
export function switchFor(s: Switches | null, game: number, w: number, genesis = GENESIS_MS, weekLen = WEEK_MS): boolean | null {
  const list = s?.games?.[String(game)];
  if (!Array.isArray(list)) return null;
  let on: boolean | null = null;
  for (const c of list) {
    const start = weekStart(c.from, genesis, weekLen);
    if (c.from <= w && Date.parse(c.set) < start && (c.seen === undefined || c.seen < start + SEEN_GRACE_MS)) on = c.on;
  }
  return on;
}

// ═══════════════ SEC-05 / AB-077: when the bot first saw each change ═══════════════
/** One missed hourly run: a change the bot first sees up to 2 h after its week starts still counts. */
export const SEEN_GRACE_MS = 2 * 3_600_000;
export const changeKey = (game: string | number, c: { from: number; on: boolean; set: string }) => `${game}:${c.from}:${c.on}:${c.set}`;
/** The changes on prize-settings before SEC-05 (read from the branch, Tue 1 Dec 2026; Vault checked each against the
 *  owner's own steps). They count by `set` alone. Never add to this list: a new change is trusted by the bot's own clock. */
export const TRUSTED: ReadonlySet<string> = new Set([
  "1:4:true:2026-11-11T04:00:46.745Z",
  "3:3:false:2026-11-03T21:33:32.417Z",
  "4:3:false:2026-11-03T21:34:26.331Z",
  "6:3:false:2026-11-03T21:35:39.874Z",
  "8:3:false:2026-11-03T21:37:47.808Z",
  "9:4:false:2026-11-11T04:00:52.037Z",
  "9:5:true:2026-11-16T00:52:12.095Z",
  "13:3:false:2026-11-03T21:38:35.875Z",
  "13:7:true:2026-11-30T23:08:29.276Z",
  "16:6:false:2026-11-23T14:43:18.929Z",
]);

/**
 * The switches with each change's first-seen time attached, from the bot's own state `seen` (key → chain time, ms).
 * A change not in `seen` yet is recorded as seen `now`. Keys no longer in the file are kept for 26 weeks. A TRUSTED
 * change gets no `seen` (it counts by `set`). Returns a new object; the file is never changed.
 */
export function withSeen(s: Switches | null, seen: Record<string, number>, now: number): Switches | null {
  if (!s) return s;
  const live = new Set<string>();
  const games: Record<string, Change[]> = {};
  for (const [id, list] of Object.entries(s.games)) {
    games[id] = list.map((c) => {
      const key = changeKey(id, c);
      live.add(key);
      const base = { from: c.from, on: c.on, set: c.set };
      if (TRUSTED.has(key)) return base;
      if (typeof seen[key] !== "number") seen[key] = now;
      return { ...base, seen: seen[key] };
    });
  }
  // SEC-14 (RL1 low on #264): a change that left the file keeps its first-seen time, so deleting and re-adding it can't
  // restart its clock; the bot alerts once (goneChanges). Entries gone from the file for over 26 weeks are dropped.
  for (const k of Object.keys(seen)) if (!live.has(k) && now - seen[k] > KEEP_GONE_MS) delete seen[k];
  return { v: 1, games };
}

/** How long a removed change's first-seen time is kept (SEC-14). */
export const KEEP_GONE_MS = 26 * WEEK_MS;

/** SEC-14: changes the bot once saw that are no longer in the file (deleted by a push). Never TRUSTED ones. */
export function goneChanges(s: Switches | null, seen: Record<string, number>): string[] {
  const live = new Set<string>();
  for (const [id, list] of Object.entries(s?.games ?? {})) for (const c of list) live.add(changeKey(id, c));
  return Object.keys(seen).filter((k) => !live.has(k) && !TRUSTED.has(k)).sort();
}

/**
 * SEC-14 (Security, Audit-fix L-1): with a fresh bot state, every change already in the file is "first seen" at the
 * state's first run (`since`), so the bot can't tell whether a change that now doesn't count was in fact published in
 * time. True when game `game`'s weeks up to `w` depend on such a change: the bot then holds that week's free winners
 * (fail closed) and asks the owner, instead of guessing either way.
 */
export function unknownTiming(s: Switches | null, game: number, w: number, since: number | undefined, genesis = GENESIS_MS, weekLen = WEEK_MS): boolean {
  if (since === undefined) return false;
  for (const c of s?.games?.[String(game)] ?? []) {
    if (c.seen === undefined || c.from > w || c.seen > since) continue;     // trusted, later week, or seen after the start
    const start = weekStart(c.from, genesis, weekLen);
    if (Date.parse(c.set) < start && c.seen >= start + SEEN_GRACE_MS) return true;   // would count by set, not by seen
  }
  return false;
}

/**
 * Should the bot post free winners for a season ending in week `w`? Only if the switch is on (or unset) for every
 * week of that season (a switch turned on mid-season starts with the next season). `seasonWeeks` ≥ 1.
 */
export function prizeOn(s: Switches | null, game: number, w: number, seasonWeeks = 1, genesis = GENESIS_MS, weekLen = WEEK_MS): boolean {
  const n = Math.max(1, Math.floor(seasonWeeks) || 1);
  for (let x = Math.max(0, w - n + 1); x <= w; x++) if (switchFor(s, game, x, genesis, weekLen) === false) return false;
  return true;
}

/** The file with game `game` switched on or off from the week after `now`. A same-week earlier change is replaced. */
export function setSwitch(s: Switches, game: number, on: boolean, now: number): { next: Switches; from: number } {
  if (!GAMES[String(game)]) throw new Error(`Game ${game} isn't a vault game. Ids: ${Object.entries(GAMES).map(([i, n]) => `${i} ${n}`).join(", ")}.`);
  const from = weekOf(now) + 1;
  const list = (s.games[String(game)] ?? []).filter((c) => c.from < from);
  list.push({ from, on, set: new Date(now).toISOString() });
  return { next: { v: 1, games: { ...s.games, [String(game)]: list } }, from };
}

export const serialize = (s: Switches) => JSON.stringify(s, null, 1) + "\n";

// ═══════════════ reading it (the bot) and publishing it (the owner's PC) ═══════════════
function git(args: string[], input?: string): string {
  const p = spawnSync("git", args, { encoding: "utf8", input, maxBuffer: 16 * 1024 * 1024 });
  if (p.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${(p.stderr || "").trim()}`);
  return p.stdout;
}

/**
 * The switches from origin's prize-settings branch. { s: null } = the branch doesn't exist (follow registrations).
 * Throws if origin can't be reached or the file is unreadable or malformed: the bot then holds free winners (fail closed).
 */
export function readSwitches(): { s: Switches | null; base: string } {
  const heads = git(["ls-remote", "--heads", "origin", BRANCH]).trim();
  if (!heads) return { s: null, base: "" };
  git(["fetch", "-q", "origin", `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`]);
  const base = git(["rev-parse", `refs/remotes/origin/${BRANCH}`]).trim();
  const s = JSON.parse(git(["show", `${base}:${FILE}`]));
  const why = checkSwitches(s);
  if (why) throw new Error(`${BRANCH}/${FILE}: ${why}`);
  return { s, base };
}

function publish(s: Switches, base: string, what: string) {
  const blob = git(["hash-object", "-w", "--stdin"], serialize(s)).trim();
  const tree = git(["mktree"], `100644 blob ${blob}\t${FILE}\n`).trim();
  const who = { GIT_AUTHOR_NAME: "knode-prizes", GIT_AUTHOR_EMAIL: "knode-prizes@users.noreply.github.com", GIT_COMMITTER_NAME: "knode-prizes", GIT_COMMITTER_EMAIL: "knode-prizes@users.noreply.github.com" };
  const p = spawnSync("git", ["commit-tree", tree, ...(base ? ["-p", base] : []), "-m", `free prizes: ${what}`], { encoding: "utf8", input: "", env: { ...process.env, ...who } });
  if (p.status !== 0) throw new Error(`git commit-tree failed: ${p.stderr}`);
  const commit = p.stdout.trim();
  // A plain push: if someone published in between, it isn't a fast-forward and git refuses it (run the command again).
  git(["push", "-q", "origin", `${commit}:refs/heads/${BRANCH}`]);
  console.log(`Published to ${BRANCH} (${commit.slice(0, 8)}).`);
}

const day = (t: number) => new Date(t).toUTCString().slice(0, 16);
const state = (v: boolean | null) => (v === null ? "on (as registered)" : v ? "on" : "off");

export function listText(s: Switches | null, now: number): string {
  const w = weekOf(now);
  const lines = [`Vault week ${w} (from ${day(weekStart(w))}). Next week ${w + 1} starts ${day(weekStart(w + 1))} 00:00 UTC.`, ""];
  for (const [id, name] of Object.entries(GAMES))
    lines.push(`  ${id.padStart(2)} ${name.padEnd(20)} this week: ${state(switchFor(s, Number(id), w)).padEnd(18)} next week: ${state(switchFor(s, Number(id), w + 1))}`);
  lines.push("", "Only games added to the vault with the free prize (game-add … --free) can pay it; the switch holds it back when off.");
  if (!s) lines.push(`No ${BRANCH} branch yet: every game follows its vault registration.`);
  return lines.join("\n");
}

async function main(argv: string[]) {
  const send = argv.includes("--send");
  const fi = argv.indexOf("--from");
  const wantFrom = fi >= 0 ? Number(argv[fi + 1]) : null;
  const a = argv.filter((x, i) => x !== "--send" && x !== "--from" && !(fi >= 0 && i === fi + 1));
  const now = Date.now();
  if (a[0] === "list" || !a[0]) { console.log(listText(readSwitches().s, now)); return; }
  if (a[0] !== "on" && a[0] !== "off") { console.log("Commands: list · on <game> [--send] · off <game> [--send]"); process.exitCode = 1; return; }
  const game = Number(a[1]);
  if (!/^[0-9]{1,3}$/.test(a[1] ?? "")) throw new Error(`Usage: npm run prizes -- ${a[0]} <game id> [--send]`);
  const { s, base } = readSwitches();
  const { next, from } = setSwitch(s ?? empty(), game, a[0] === "on", now);
  const what = `${GAMES[String(game)]} (game ${game}) free prize ${a[0]} from week ${from}`;
  console.log(`${what}: starts ${day(weekStart(from))} 00:00 UTC (week ${from}). This week (${from - 1}) keeps ${state(switchFor(s, game, from - 1))}.`);
  if (nearWeekEdge(now)) throw new Error("It's within 30 minutes of Monday 00:00 UTC (the week change). Nothing published: try again after 00:30 UTC.");
  if (!send) { console.log("Preview only: nothing published. Add --send to publish."); return; }
  if (wantFrom !== null && wantFrom !== from) throw new Error(`The change would now start week ${from}, not week ${wantFrom} as previewed. Nothing published: preview again.`);
  publish(next, base, what);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exitCode = 1; });
