/**
 * Audit AB-057 (Audit Bot QA audit of a8d0569, 16 Nov 2026): the hourly bot checked the code of the vault and the Desk
 * only. Race picks, Picks and the Mana sponsor can take new code from their own key at once (Race and the sponsor have
 * no timelock), so the bot now also checks, every hour, that each one still runs the code its deployment file records
 * (wasmSha256), and that its authorize switches haven't changed since the last run. Read-only: one metadata read each.
 */
import type { ContractMeta } from "./chaincheck.ts";
import { sha256OfMeta } from "./chaincheck.ts";

export type Watched = { name: string; file: string; address: string; sha: string };
const ADDRESS = /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/;
const SHA = /^[0-9a-f]{64}$/;

/** The three contracts the vault and Desk checks don't cover, from their deployment files on main. A file without an
 *  address or a fingerprint is skipped (and named in `missing`, so a broken file is reported, not silently ignored). */
export function watchedContracts(readJson: (file: string) => any): { list: Watched[]; missing: string[] } {
  const list: Watched[] = [], missing: string[] = [];
  for (const [name, file] of [["Race picks", "race-data/deployment.json"], ["Picks", "picks-data/deployment.json"], ["Mana sponsor", "sponsor-data/deployment.json"]]) {
    const d = readJson(file);
    const address = String(d?.contract ?? d?.address ?? ""), sha = String(d?.wasmSha256 ?? "").toLowerCase().replace(/^0x/, "");
    if (ADDRESS.test(address) && SHA.test(sha)) list.push({ name, file, address, sha });
    else missing.push(`${name} (${file})`);
  }
  return { list, missing };
}

const flagsOf = (m: ContractMeta) => `call=${m.call} tx=${m.tx} upload=${m.upload}`;

/**
 * Checks each watched contract once. `seen`: the switches last run (name → text); returns the new map. `alert(key, text)`
 * reports once per key (the hourly bot's ownerAlert). A metadata read that fails is logged and tried next hour; it is a
 * node's problem, not a sign of an upload.
 */
export async function codeWatch(list: Watched[], metadata: (contract: string) => Promise<ContractMeta>, seen: Record<string, string>,
  alert: (key: string, text: string) => void, log: (text: string) => void = () => {}): Promise<Record<string, string>> {
  const out: Record<string, string> = { ...seen };
  for (const c of list) {
    let m: ContractMeta;
    try { m = await metadata(c.address); } catch (e: any) { log(`  code watch: ${c.name}'s code couldn't be read this run (${String(e?.message ?? e).slice(0, 120)}); tried again next hour`); continue; }
    if (!m.exists) { alert(`code-watch:${c.address}:none`, `${c.name} ${c.address}: no contract found on chain. If you did not remove it, check it now.`); continue; }
    const sha = sha256OfMeta(m);
    if (sha !== c.sha) alert(`code-watch:${c.address}:${m.hash}`, `${c.name} ${c.address} runs code ${sha || m.hash}, not ${c.sha} as ${c.file} records (audit AB-057). If you did not upload it, the contract's key may be compromised. If you did, update wasmSha256 in ${c.file}.`);
    const f = flagsOf(m);
    if (seen[c.name] !== undefined && seen[c.name] !== f) alert(`code-watch:${c.address}:flags:${f}`, `${c.name} ${c.address}: its authorize switches changed (${seen[c.name]} → ${f}). If you did not change them, the contract's key may be compromised.`);
    out[c.name] = f;
  }
  return out;
}

// ═══════════════ H2: the Picks contract's timelocked owner steps, hourly (audit AB-057 follow-up) ═══════════════
// The code watch above sees an upload only once it has happened. The Picks contract's owner steps are announced first
// and wait 48 hours: a code upgrade (upgrade_hash/upgrade_eta), an owner handover (pending_owner/pending_owner_eta) and a
// new or changed game (list_pending). So the hourly bot emails the owner once for each new announcement, while there is
// still time to clear or cancel one he didn't make. Read-only: two reads on one node; a read that fails waits an hour.

/** What the Picks contract holds about its owner steps (the same mapping as bot/picks.ts readOwnerView). */
export type PicksView = { owner: string; pending: string | null; eta: number; upgradeHash: string | null; upgradeEta: number; announced: { id: number; name: string; eta: number }[] };
export function picksViewOf(cfg: any, pending: any[]): PicksView {
  const pend = ADDRESS.test(String(cfg?.pending_owner ?? "")) ? String(cfg.pending_owner) : null;
  const upEta = Number(cfg?.upgrade_eta ?? 0);
  return {
    owner: String(cfg?.owner ?? ""), pending: pend, eta: Number(cfg?.pending_owner_eta ?? 0),
    upgradeHash: cfg?.upgrade_hash && upEta > 0 ? String(cfg.upgrade_hash) : null, upgradeEta: upEta,
    announced: (pending ?? []).map((x: any) => ({ id: Number(x?.game?.id), name: String(x?.game?.name ?? ""), eta: Number(x?.eta ?? 0) })),
  };
}

const utc = (t: number) => (t > 0 ? new Date(t).toISOString().replace("T", " ").replace(/:\d\d\.\d+Z$/, " UTC") : "an unknown time");

/**
 * Emails (once per key, through the hourly bot's ownerAlert) every Picks owner step that is announced and waiting, and an
 * owner that differs from picks-data/deployment.json. `file`: that deployment file ("owner" is checked only when the file
 * records one; "nextOwner" is the handover a reviewed PR planned; "wasmSha256" is the code on chain now).
 */
export function picksWatch(v: PicksView, file: { owner?: string; nextOwner?: string; wasmSha256?: string } | null, alert: (key: string, text: string) => void): void {
  const fileOwner = ADDRESS.test(String(file?.owner ?? "")) ? String(file!.owner) : "";
  if (fileOwner && v.owner && v.owner !== fileOwner)
    alert(`picks-owner:${v.owner}`, `The Picks contract's owner on chain is ${v.owner}, not ${fileOwner} as picks-data/deployment.json records. If you did not hand it over, the Picks owner key may be compromised. If you did, record it: npm run picks -- owner-sync.`);
  if (v.pending) {
    const planned = v.pending === file?.nextOwner;
    alert(`picks-handover:${v.pending}:${v.eta}`, planned
      ? `Picks: the handover to ${v.pending} (the planned new owner) is proposed; it can be accepted from ${utc(v.eta)} for 7 days. Nothing to do if you proposed it.`
      : `Picks: a handover to ${v.pending} is proposed, and that is NOT the planned new owner (nextOwner in picks-data/deployment.json). It can be accepted from ${utc(v.eta)}. If you did not propose it, cancel it before then: npm run picks -- owner-cancel (dry run first), and treat the Picks owner key as compromised.`);
  }
  if (v.upgradeHash) {
    const known = v.upgradeHash.replace(/^0x(1220)?/, "").toLowerCase() === String(file?.wasmSha256 ?? "").toLowerCase();
    alert(`picks-upgrade:${v.upgradeHash}:${v.upgradeEta}`, `Picks: a code upgrade to ${v.upgradeHash}${known ? " (the code already on chain)" : ""} is announced; it can be uploaded from ${utc(v.upgradeEta)}. If you did not schedule it, clear it before then: npm run picks -- upgrade-clear (dry run first), and treat the Picks owner key as compromised.`);
  }
  for (const g of v.announced)
    alert(`picks-announce:${g.id}:${g.eta}`, `Picks: game ${g.id} (${g.name || "no name"}) is announced; anyone can apply it from ${utc(g.eta)}. If you did not announce it, the Picks owner key may be compromised: once it applies, switch it off at once with npm run picks -- pause ${g.id} (dry run first).`);
}
