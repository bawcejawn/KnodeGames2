/* The pick basket (D-1094 / D-1095, owner): picks are collected on the page and nothing goes on chain until the player
 * presses Send. Pure rules only: no DOM, no wallet, no clock (every function takes the time it needs). The Daily Card
 * page uses it; any game page can.
 *
 * - At most 10 picks (MAX). At 10 the page asks for a send before more picks.
 * - A pick is one row: { key, game, round, choice, locksAt, label, shown }. key is unique per round
 *   (one pick per round), so choosing again flips it; tapping the same choice removes it.
 * - A pick whose round locks (or is within the last minute) is dropped before a send, with a note. It is never sent.
 * - Sponsored or not, one send takes up to 10 picks (Vault, 2 Dec: the sponsor takes 1 to 10 operations; its cap is
 *   4.5 Mana a send). If a basket still goes as 2 sends (more than 4 games), each says what went in, and nothing is
 *   dropped if the second send fails: what isn't confirmed stays in the basket.
 * - Saved per wallet in this browser (storage key per address). A broken or foreign entry reads as an empty basket. */

export const MAX = 10;
export const MAX_SPONSORED = 10;   // the sponsor takes 1 to 10 operations; its cap is 4.5 Mana a send (Vault, 2 Dec)
export const LOCK_MARGIN_MS = 60000;
export const KEY_PREFIX = "kg-pick-basket:v1:";
const ADDR = /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/;

export const basketKey = (address) => (typeof address === "string" && ADDR.test(address) ? KEY_PREFIX + address : null);

const okPick = (p) => p && typeof p.key === "string" && p.key.length > 0 && p.key.length < 80
  && Number.isSafeInteger(p.game) && p.game > 0 && (typeof p.round === "string" || Number.isSafeInteger(p.round))
  && typeof p.choice === "string" && p.choice.length > 0 && p.choice.length < 80 && Number.isFinite(p.locksAt);

/** Read a saved basket. Anything broken reads as empty; duplicates keep the first; never more than MAX. */
export function parse(text) {
  let j;
  try { j = typeof text === "string" ? JSON.parse(text) : text; } catch { return []; }
  if (!j || j.v !== 1 || !Array.isArray(j.picks)) return [];
  const seen = new Set(), out = [];
  for (const p of j.picks) {
    if (!okPick(p) || seen.has(p.key)) continue;
    seen.add(p.key);
    out.push({ key: p.key, game: p.game, round: p.round, choice: p.choice, locksAt: p.locksAt,
      label: typeof p.label === "string" ? p.label.slice(0, 120) : "", shown: typeof p.shown === "string" ? p.shown.slice(0, 40) : "" });
    if (out.length >= MAX) break;
  }
  return out;
}
export const serialize = (picks) => JSON.stringify({ v: 1, picks: parse({ v: 1, picks }) });

/** Choose: a new round adds a pick (unless the basket is full); the same round with another choice flips it; the same
 *  choice again removes it. Returns { picks, did: "added" | "flipped" | "removed" | "full" }. */
export function choose(picks, pick) {
  const list = parse({ v: 1, picks });
  if (!okPick(pick)) return { picks: list, did: "none" };
  const i = list.findIndex((p) => p.key === pick.key);
  if (i >= 0 && list[i].choice === pick.choice) return { picks: list.filter((_, k) => k !== i), did: "removed" };
  if (i >= 0) { const next = list.slice(); next[i] = { ...list[i], ...pick }; return { picks: next, did: "flipped" }; }
  if (list.length >= MAX) return { picks: list, did: "full" };
  return { picks: [...list, { label: "", shown: "", ...pick }], did: "added" };
}
export const remove = (picks, key) => parse({ v: 1, picks }).filter((p) => p.key !== key);
export const isFull = (picks) => parse({ v: 1, picks }).length >= MAX;

/** Drop picks whose round has locked (or locks within a minute). Returns { picks, dropped }. */
export function dropLocked(picks, now) {
  const list = parse({ v: 1, picks }), keep = [], dropped = [];
  for (const p of list) (p.locksAt - now >= LOCK_MARGIN_MS ? keep : dropped).push(p);
  return { picks: keep, dropped };
}

/** Split for sending: sponsored or not, one send takes up to 10 picks. */
export function batches(picks, sponsored) {
  const list = parse({ v: 1, picks }), size = sponsored ? MAX_SPONSORED : MAX, out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** After a send: keep only what the chain didn't confirm (confirmedKeys from the send's result). */
export const afterSend = (picks, confirmedKeys) => {
  const done = new Set(confirmedKeys || []);
  return parse({ v: 1, picks }).filter((p) => !done.has(p.key));
};

// ── words ──
const plural = (n, one, many) => (n === 1 ? one : many);
export const sendButton = (n) => (n === 0 ? "Send my picks" : `Send my picks (${n} of ${MAX})`);
export const fullScreen = () => `Your ${MAX} picks are ready. Send them before you pick more.`;
export const waitingLine = (n) => `${n} ${plural(n, "pick is", "picks are")} waiting to send.`;
export const lockedLine = (p, fmt) => `${p.label || "A pick"}: locked at ${fmt(p.locksAt)}, not sent.`;
export const splitLine = (sizes) => (sizes.length > 1 ? `This goes as ${sizes.length} sends (${sizes.join(" + ")} picks). Each one says what went in.` : "");
/** Who pays this send's Mana (INBOX rule 16: say it before Send). Mirrors web/wallet.js: a KOIN Vault wallet decides
 *  itself (Knode's sponsor is never used, D-301); a Kondor wallet holding at least the sponsor's selfPayMin pays its own
 *  (sponsor v4, hasOwnMana); otherwise the sponsor pays while the wallet's free Mana for today lasts, then the player's
 *  own Mana. ownRc / selfPayMin / freeLeft are base-unit bigints or null (unknown). Returns "vault" | "own" | "sponsor". */
export function payerOf({ kind, ownRc = null, selfPayMin = null, freeLeft = null }) {
  if (kind === "vault") return "vault";
  if (kind !== "guest" && ownRc !== null && selfPayMin !== null && selfPayMin > 0n && ownRc >= selfPayMin) return "own";
  if (freeLeft !== null && freeLeft <= 0n && kind !== "guest") return "own";
  return "sponsor";
}
/** "This send: about 3.9 Mana · Knode's Mana sponsor pays · 28 of 40 free Mana left"
 *  "This send: about 3.9 Mana · your own Mana pays (you have about 31)" (whole Mana; one decimal for the send). */
export function manaLine(askedUnits, leftWhole, capWhole, payer = "sponsor", ownWhole = null) {
  const asked = typeof askedUnits === "bigint" ? Number(askedUnits) / 1e8 : null;
  const a = asked === null ? "" : `This send: about ${asked.toFixed(1)} Mana`;
  if (payer === "vault") return [a, "KOIN Vault decides how the Mana is paid (Knode's Mana sponsor isn't used)"].filter(Boolean).join(" · ");
  if (payer === "own") return [a, `your own Mana pays${ownWhole === null ? "" : ` (you have about ${ownWhole})`}`].filter(Boolean).join(" · ");
  const l = leftWhole === null || capWhole === null ? "" : `${leftWhole} of ${capWhole} free Mana left`;
  return [a, "Knode's Mana sponsor pays", l].filter(Boolean).join(" · ");
}

/** PR C: card-flow (web/card-flow.js, UI Hub #278) keeps one basket per wallet under `kg-basket:<game>:<wallet>`
 *  as [{ id, card, value, label, at }]. The Daily Card's old basket (`kg-pick-basket:v1:<wallet>`) is moved there
 *  once, so no waiting pick is lost (UI Hub's note on #288). Pure: returns the card-flow list (old picks first, no
 *  duplicate ids, at most MAX), keeping only the fields the Daily Card needs to send again. */
export const FLOW_GAME = "daily-card";
export const flowKey = (addr) => `kg-basket:${FLOW_GAME}:${String(addr || "")}`;
export function toFlow(oldPicks, existing = []) {
  const out = [], seen = new Set();
  const add = (p) => { if (!p || typeof p.id !== "string" || seen.has(p.id) || out.length >= MAX) return; seen.add(p.id); out.push(p); };
  for (const p of parse({ v: 1, picks: oldPicks })) {
    add({ id: p.key, value: p.choice, label: `${p.label}: ${p.shown}`, at: 0,
      card: { id: p.key, game: p.game, round: p.round, locksAt: p.locksAt, label: p.label, shown: p.shown } });
  }
  for (const p of Array.isArray(existing) ? existing : []) add(p);
  return out;
}