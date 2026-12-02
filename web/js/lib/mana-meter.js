/* The free-Mana meter: how much of today's free first-pick Mana a wallet has left, read live from the Mana sponsor.
 * PROPOSED shared helper (Daily Card chat, Mon 30 Nov 2026): used by tonight's card only. mana.html and the game pages
 * are unchanged until UI Hub and Seed Sponsor agree on it (one meter on the site, never three).
 *
 * Source: the sponsor contract's read-only would_pay(account, rc_limit, game, games) (contracts/sponsor, proto
 * would_pay_result): left_today = the smaller of this wallet's daily cap left and everyone's daily budget left, in Mana
 * base units (8 decimals); left_this_week likewise for the week. The cap itself is get_config max_mana_per_account_day.
 * The sponsor counts by UTC day, so both reset at 00:00 UTC = 7 PM ET. Nothing here signs or sends anything. */

export const WOULD_PAY = 0xda1fd8f5;      // sponsor would_pay (the same entry point web/wallet.js asks before a send)
export const GET_CONFIG = 0xbc4fcdd4;     // sponsor get_config

/** would_pay arguments as protobuf bytes: account (field 1, 25 bytes), rc_limit (field 2), games (field 5, repeated). */
export function wouldPayArgs(accountBytes, rcLimit, games = []) {
  if (!(accountBytes instanceof Uint8Array) || accountBytes.length !== 25) throw new Error("account must be 25 bytes");
  const out = [0x0a, 25, ...accountBytes, 0x10];
  const push = (v) => { v = BigInt(v); do { let x = Number(v & 0x7fn); v >>= 7n; if (v > 0n) x |= 0x80; out.push(x); } while (v > 0n); };
  push(rcLimit);
  for (const g of games) if (Number.isSafeInteger(g) && g > 0) { out.push(0x28); push(g); }
  return new Uint8Array(out);
}

/** Decode the protobuf fields we need from bytes: varints by field number, strings for field 2. Unknown wire types stop. */
function fields(b) {
  const out = new Map();
  let i = 0;
  const vint = () => { let v = 0n, sh = 0n; for (let k = 0; k < 10; k++) { if (i >= b.length) return null; const x = b[i++]; v |= BigInt(x & 0x7f) << sh; sh += 7n; if (!(x & 0x80)) return v; } return null; };
  while (i < b.length) {
    const tag = vint(); if (tag === null) break;
    const f = Number(tag >> 3n), wt = Number(tag & 7n);
    if (wt === 0) { const v = vint(); if (v === null) break; out.set(f, v); }
    else if (wt === 2) { const n = vint(); if (n === null || i + Number(n) > b.length) break; out.set(f, b.subarray(i, i + Number(n))); i += Number(n); }
    else break;
  }
  return out;
}
/** would_pay_result → { ok, reason, leftToday, leftWeek, free } (BigInt base units). */
export function decodeWouldPay(bytes) {
  const f = fields(bytes instanceof Uint8Array ? bytes : new Uint8Array(0));
  const r = f.get(2);
  return {
    ok: f.get(1) === 1n,
    reason: r instanceof Uint8Array ? String.fromCharCode(...r) : "",
    leftToday: typeof f.get(3) === "bigint" ? f.get(3) : 0n,
    leftWeek: typeof f.get(4) === "bigint" ? f.get(4) : 0n,
    free: f.get(6) === 1n,
  };
}
/** get_config → the per-player daily cap (field 6, max_mana_per_account_day), BigInt base units, or null. */
export function decodeDailyCap(bytes) {
  const v = fields(bytes instanceof Uint8Array ? bytes : new Uint8Array(0)).get(6);
  return typeof v === "bigint" && v > 0n ? v : null;
}

/** Read the meter for an address. lib = koilib, provider = a koilib Provider. Returns { left, cap } in base units, or
 *  null when either read fails (the meter then shows no number; it never guesses one). rcLimit: the Mana one first
 *  pick asks for (deployment.json rcLimits), so would_pay answers for a real send. */
export async function readMeter(lib, provider, sponsor, address, rcLimit, games = []) {
  try {
    const acct = lib.utils.decodeBase58(address);
    const args = lib.utils.encodeBase64url(wouldPayArgs(acct, rcLimit, games));
    const [wp, cfg] = await Promise.all([
      provider.readContract({ contract_id: sponsor, entry_point: WOULD_PAY, args }),
      provider.readContract({ contract_id: sponsor, entry_point: GET_CONFIG, args: "" }),
    ]);
    const cap = decodeDailyCap(cfg && cfg.result ? lib.utils.decodeBase64url(cfg.result) : new Uint8Array(0));
    const w = decodeWouldPay(wp && wp.result ? lib.utils.decodeBase64url(wp.result) : new Uint8Array(0));
    if (cap === null) return null;
    return { left: w.leftToday < cap ? w.leftToday : cap, cap, reason: w.reason };
  } catch { return null; }
}
