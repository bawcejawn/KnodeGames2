/** What the admin page shows (GET /api/actions): plain data, no keys. Kept apart from server.ts so tests draw the page
 *  from exactly what the server sends. The patterns stay on the server, which checks them. */
import { ACTIONS, AREAS, KINDS } from "./actions.ts";
import { GAMES, VARIABLES, VARIABLES_URL, STANDARD_STEPS, LAUNCH, LAUNCH_AS_OF, OTHER_GAMES } from "./switches.ts";
import { DOORS, GROUPS, DROPPED, RELABEL, placeOf, CONTRACTS, WALLETS } from "./doors.ts";

export function buildCatalog(version: { branch: string; commit: string; date: string }) {
  return {
    version, areas: AREAS, kinds: KINDS,
    // Every game and every GitHub switch, for the "Games at a glance" and "All switches" screens.
    games: GAMES, otherGames: OTHER_GAMES, launchAsOf: LAUNCH_AS_OF, variables: VARIABLES, variablesUrl: VARIABLES_URL, standardSteps: STANDARD_STEPS, launch: LAUNCH,
    // Admin v2: four doors, door 3 grouped, copies dropped (doors.ts). A dropped card is not sent at all.
    doors: DOORS, groups: GROUPS, contracts: CONTRACTS, wallets: WALLETS,
    actions: ACTIONS.filter((a) => !DROPPED[a.id]).map(({ id, area, kind, label, what, when, signer, effect, timing, step, tool, params, sends, args, done }) => {
      const place = placeOf({ id, area, kind, args, done });
      return {
        id, area, kind, label: RELABEL[id] ?? label, what, when, signer, effect, timing, step, sends, done, door: place?.door, group: place?.group,
        testnet: args.includes("--testnet"), command: `npm run ${tool} -- ${args.join(" ")}`,
        params: (params ?? []).map(({ name, label, hint, choices, value }) => ({ name, label, hint, choices, value })),
      };
    }),
  };
}
