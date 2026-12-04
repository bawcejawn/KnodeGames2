// Shared Game Kit: the recorder health file (claude/architecture/RECORDER-HEALTH-DESIGN-2026-12-02.md; RL1's alert
// gaps, REPLY-RL1-M953). Some problems that stop a game's week from moving on are only warnings (a warning sends no
// email). health.json keeps, for each such problem, when it was FIRST seen (carried from the published copy), so a
// problem older than the game's freshness target becomes one error, which fails the run and emails the owner. Nothing
// here holds or changes a result: it only alerts. Its `at` (this run's time) also lets the watchdog see a game whose
// runs stopped finishing (gap 4).
export const HEALTH_FILE = "health.json";
export const DEFAULT_FRESHNESS_HOURS = 3;            // the Ruler's lateness table today (3 h; 2 h 15 after #177)
export const MAX_OPEN = 50;
export const MAX_KEY = 120, MAX_TEXT = 300;
const H = 3_600_000, MIN = 60_000;

export type Health = { v: 1; at: number; target: number; open: Record<string, { first: number; text: string }> };

/** The warnings that mean a week can't move on (the ones that count toward the freshness target). Others (a file
 *  nearing its cap, a clock note) stay plain warnings. */
export const BLOCKING: RegExp[] = [
  /its inputs aren't readable yet/,                  // inputs unreadable (gap 1)
  /; it stays pending this run$/,                     // inputs held (gap 1)
  /the ruler's data couldn't be loaded this run/,     // ruler data not loaded (gap 1)
  /this run's ruler data ends at block/,              // stale or short ruler download
  /couldn't re-read every round/,                     // a final week that can't be checked
  /keeps its published result this run/,              // a round that can't be read
];
export const isBlocking = (text: string) => BLOCKING.some((r) => r.test(text));

/** A problem's key: its kind and week, not its full text, so a number that changes between runs (a block height, a
 *  count) doesn't restart the clock. */
export function problemKey(text: string): string {
  const w = /^(?:week|round) ([0-9A-Za-z:-]+):/.exec(text);
  const kind = text.replace(/^(?:week|round) [0-9A-Za-z:-]+: /, "").replace(/\([^)]*\)/g, "").replace(/[0-9]+/g, "#").replace(/\s+/g, " ").trim();
  return `${kind.slice(0, MAX_KEY - 16)}${w ? ` @${w[1].slice(0, 14)}` : ""}`;
}

/** A published health file read back, or null when it isn't the shape (then every problem starts this run). */
export function readHealth(raw: unknown): Health | null {
  const h = raw as any;
  if (!h || typeof h !== "object" || h.v !== 1 || !Number.isSafeInteger(h.at) || !h.open || typeof h.open !== "object" || Array.isArray(h.open)) return null;
  const open: Health["open"] = {};
  for (const [k, e] of Object.entries<any>(h.open)) if (e && Number.isSafeInteger(e.first) && typeof e.text === "string") open[k] = { first: e.first, text: e.text };
  return { v: 1, at: h.at, target: Number.isSafeInteger(h.target) ? h.target : DEFAULT_FRESHNESS_HOURS * H, open };
}

const dur = (ms: number) => { const m = Math.floor(ms / MIN); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };

/** This run's health file and the errors it adds. `warnings`: this run's warnings; only blocking ones are tracked. */
export function nextHealth(prev: Health | null, now: number, targetHours: number, warnings: string[]): { health: Health; errors: string[] } {
  const target = Math.round(targetHours * H);
  const open: Health["open"] = {};
  const errors: string[] = [];
  for (const text of warnings.filter(isBlocking)) {
    const k = problemKey(text);
    if (open[k] || Object.keys(open).length >= MAX_OPEN) continue;
    const was = prev?.open[k];
    const first = was && was.first <= now ? was.first : now;
    open[k] = { first, text: text.slice(0, MAX_TEXT) };
    if (now - first > target) errors.push(`${text.slice(0, MAX_TEXT)}: for ${dur(now - first)}, over this game's ${targetHours} h freshness target (first seen ${new Date(first).toISOString()}; recorder health)`);
  }
  return { health: { v: 1, at: now, target, open }, errors };
}
