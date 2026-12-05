/**
 * Admin page v2 (owner "OK AS WRITTEN", 30 Nov 2026; claude/audit/ADMIN-V2-KEEP-MERGE-DROP.md): four doors instead of
 * 25 areas, the copies dropped, and the rare cards under "Show advanced".
 *
 * Nothing here changes what a card runs or how it is checked: actions.ts keeps every command and server.ts every
 * safety rule (preview first, the same values, CONFIRM_MAINNET for mainnet). This file only says where a card is shown.
 */
import type { Action } from "./actions.ts";

export const DOORS = [
  { id: "ok", title: "Is everything OK?", blurb: "Read-only. Nothing behind this door can change anything: press a card to look." },
  { id: "week", title: "This week's steps", blurb: "The dates and times you need this week, in ET, with the card to use at each." },
  { id: "change", title: "Change something", blurb: "Grouped by what you are changing. Every send is previewed first; the send button only takes the exact values you just previewed." },
  { id: "emergency", title: "Emergency", blurb: "Every stop switch in one place. Stopping is always allowed, at once." },
  { id: "advanced", title: "Show advanced", blurb: "Rare cards: contract upgrades, posting a week's results by hand, steps already done, and the testnet trials." },
] as const;
export type DoorId = (typeof DOORS)[number]["id"];

/** Door 3's groups, in the order the page shows them. */
export const GROUPS = [
  "Mana sponsor", "Games and the vault", "Picks contract", "Race picks", "Swap Desk", "Wallet names", "Vault money", "Owners and the bot wallet",
] as const;
export type Group = (typeof GROUPS)[number];

/**
 * Cards no longer shown (copies of another card, or steps that no longer apply). The tools themselves are untouched.
 * The copies: each check now has ONE card in "Is everything OK?". Golf stopped in the vault on 22 Nov: the general
 * "Stop a game", "Correct points" and "Void a week" cards take game 6. `t-sponsor-keys` makes new keys, which our rules
 * say never to run from a tool.
 */
export const DROPPED: Record<string, string> = {
  "picks-status": "copy of Picks contract status (kept: picks-status-p)",
  "picks-status-2": "copy of Picks contract status", "survivor-picks": "copy of Picks contract status", "combo-picks": "copy of Picks contract status",
  "race-status-2": "copy of Race picks status",
  "desk-status-2": "copy of Knode Swap status",
  "fantasy-vault": "copy of Vault: every game", "bracket-vault": "copy of Vault: every game", "lastnode-vault": "copy of Vault: every game",
  "overunder-vault": "copy of Vault: every game", "golf-games": "copy of Vault: every game",
  "vs-prizes": "copy of the free prizes list", "switches-prizes": "copy of the free prizes list",
  "game-status-2": "copy of the question game status",
  "sponsor-status-2": "copy of Mana sponsor status", "sponsor-watch-2": "copy of Mana sponsor usage alerts",
  "bot-mana": "merged into game-status (same command; its last line is the bot's Mana)",
  "golf-status": "Golf stopped in the vault (22 Nov)", "golf-prize-off": "Golf launch step (done; Golf stopped)",
  "golf-game-add": "Golf launch step (done; Golf stopped)", "golf-game-apply": "Golf launch step (done; Golf stopped)",
  "golf-game-stop": "the general Stop a game covers game 6", "golf-game-correct": "the general Correct points covers game 6",
  "golf-game-void": "the general Void a week covers game 6",
  "t-sponsor-keys": "makes new keys: never from a tool",
};

/** A new label where the card itself was merged or renamed. */
export const RELABEL: Record<string, string> = {
  "game-status": "Bot and question game status (last line = the bot's Mana)",
};

const ADVANCED_IDS = new Set(["sponsor-picks-limit", "sponsor-race-limit", "sponsor-site-limits"]);
const AREA_GROUP: Record<string, Group> = {
  sponsor: "Mana sponsor", vault: "Games and the vault", question: "Games and the vault", picks: "Picks contract",
  race: "Race picks", desk: "Swap Desk", names: "Wallet names",
};
/** Cards that sit in a door-3 group although they read only (the spec keeps them next to what they explain). */
const CHANGE_CHECKS: Record<string, Group> = { "sponsor-report": "Mana sponsor", "desk-key-status": "Swap Desk", "verify": "Games and the vault" };

export function placeOf(a: Pick<Action, "id" | "area" | "kind" | "args" | "done">): { door: DoorId; group?: Group } | null {
  if (DROPPED[a.id]) return null;
  // "Games at a glance" uses its own six read-only cards on its own screen (until the per-game panels replace it).
  if (a.area === "glance") return null;
  if (a.area.startsWith("t-") || a.args.includes("--testnet")) return { door: "advanced" };
  if (a.done || a.kind === "upgrade" || a.kind === "weekly" || ADVANCED_IDS.has(a.id)) {
    // Picks' "clear the v2 upgrade announcement" stays with the Picks contract (the spec keeps it there).
    if (a.id === "picks-upgrade-clear") return { door: "change", group: "Picks contract" };
    return { door: "advanced" };
  }
  if (CHANGE_CHECKS[a.id]) return { door: "change", group: CHANGE_CHECKS[a.id] };
  if (a.kind === "check") return { door: "ok" };
  if (a.kind === "emergency") return { door: "emergency" };
  if (a.kind === "ownership") return { door: "change", group: a.area === "picks" ? "Picks contract" : "Owners and the bot wallet" };
  if (a.kind === "money") return { door: "change", group: a.area === "vault" ? "Vault money" : "Swap Desk" };
  const group = AREA_GROUP[a.area];
  if (!group) throw new Error(`admin v2: no door-3 group for ${a.id} (area ${a.area})`);
  return { door: "change", group };
}

/** The public facts for the Wallets and keys panel: contract and wallet addresses (public), and which key NAMES are in
 *  .env. A key's value is never sent to the page: keyNames() returns names and yes/no only. */
export const CONTRACTS = [
  { name: "Knode Vault (v6)", address: "1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr", owner: "owner wallet" },
  { name: "Knode Swap (Desk)", address: "1FKTpXBhhHEbu5vVchM8UsVbAvPArJsRmR", owner: "owner wallet" },
  { name: "Picks", address: "1LmgqBGctL9F2YkyjTXgieTXwnYHh8Y6Pm", owner: "cold wallet (since 3 Dec)" },
  { name: "Race picks", address: "1EN7xU8R9tQXjHvrX79qZvvvGkkKWVnB5K", owner: "cold wallet (since 4 Nov)" },
  { name: "Mana sponsor", address: "1ByDDSBUzy5zkRceELc54Jh8i41yNRoKt8", owner: "the sponsor wallet is the contract" },
] as const;
export const WALLETS = [
  { name: "Owner wallet", address: "1635QUrBNDp7WqmFkRvrkGwjJXTtFvH717", use: "owns the vault and the Desk" },
  { name: "Cold wallet", address: "1LMV8EcRFLFGRMFSC7rKw3eQ3PSzLRRFmd", use: "owns Race picks, and Picks (since 3 Dec). Its key is never put in .env: type it hidden in the PowerShell window on the day of a step (Read-Host -AsSecureString), then close the window." },
  { name: "Bot wallet", address: "1HsM33pF8DbXPr8Vsd4vD7hQgvZ1SHY3Vv", use: "posts each week's results (also a GitHub secret in the bot environment)" },
  { name: "Seed wallet", address: "1K8VV1utXfomeXHeifrwgLpBjUG6Ldkw2Z", use: "owns the vault's seed VHP" },
] as const;

/** Each .env slot the tools know, and whether it should be on this PC: "needed" for the everyday cards, "on the day"
 *  only for one step, "offline" never on this PC once its upload or deploy is done. Slot names only. */
export const KEY_SLOTS = [
  { name: "OWNER_WIF", expect: "needed", what: "owner wallet: vault, Desk and Picks settings, fees, hand-overs" },
  { name: "OPERATOR_WIF", expect: "needed", what: "bot wallet: weekly results and voids by hand" },
  { name: "SPONSOR_WIF", expect: "needed", what: "sponsor wallet: the sponsor's caps and on / off" },
  { name: "CONFIRM_MAINNET", expect: "needed", what: "must be yes for any mainnet send (not a key)" },
  { name: "SEED_WIF", expect: "on the day", what: "seed wallet: seed VHP and its withdrawal steps" },
  { name: "NEW_OWNER_WIF", expect: "on the day", what: "the new owner, only for an accept step" },
  { name: "PREVIOUS_OPERATOR_WIF", expect: "on the day", what: "the old bot wallet, only while changing the bot wallet" },
  { name: "CONTRACT_WIF", expect: "offline", what: "the vault contract's own key (deploy only)" },
  { name: "DESK_CONTRACT_WIF", expect: "offline", what: "the Desk contract's own key (deploy only)" },
  { name: "PICKS_WIF", expect: "offline", what: "the Picks contract's own key (upload only)" },
  { name: "RACE_WIF", expect: "offline", what: "the Race picks contract's own key (it can replace the code)" },
] as const;

/** Which KEY_SLOTS are set (non-empty) in a .env text. Returns slot names and yes/no only, never a value. */
export function keyNames(envText: string): { name: string; set: boolean; expect: string; what: string; warn: boolean }[] {
  const set = new Set<string>();
  for (const line of envText.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (m && m[2].replace(/\s+#.*$/, "").trim().replace(/^["']|["']$/g, "") !== "") set.add(m[1]);
  }
  return KEY_SLOTS.map((k) => {
    const isSet = set.has(k.name);
    return { name: k.name, set: isSet, expect: k.expect, what: k.what, warn: (k.expect === "offline" && isSet) || (k.expect === "needed" && !isSet) };
  });
}
