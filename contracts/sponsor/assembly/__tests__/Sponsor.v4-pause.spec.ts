// =====================================================================
// Knode Mana sponsor v4, slice 4: (a) with the hourly pace on (pace_pct > 0) the fixed daily total (max_mana_per_day)
// no longer limits; the sponsor's own Mana does. (b) The owner's pause list: up to 100 wallets, each paused at most
// 30 days ahead (set_pause / clear_pause with the sponsor wallet's own key; get_pause to read). Real signatures from
// fixtures.ts.
// =====================================================================

import { Base58, MockVM, Protobuf, Arrays, Crypto, System, authority, chain, protocol, system_calls } from "@koinos/sdk-as";
import { Sponsor, PAUSED, MAX_PAUSE_MS, testSetMana } from "../Sponsor";
import { sponsor } from "../proto/sponsor";
import { picks } from "./picks_proto";
import { F } from "./fixtures";

const SELF = Base58.decode(F.SELF);
const USER = Base58.decode(F.USER);
const OTHER = Base58.decode(F.OTHER);
const GAME = Base58.decode("1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr");
const DESK = Base58.decode("1FKTpXBhhHEbu5vVchM8UsVbAvPArJsRmR");
const VHP = Base58.decode("12Y5vW6gk8GceH53YfRkRre2Rrcsgw7Naq");
const KOIN = Base58.decode("19GYjDBVXU7keLbYvMLazsGQn3GTWHjHkK");
const RACE = Base58.decode("1EN7xU8R9tQXjHvrX79qZvvvGkkKWVnB5K");
const PICKS = Base58.decode("1MbsVfNw6yzQqA8499d8KQj8qdLyRs8CzW");
const H1 = Base58.decode("1HsM33pF8DbXPr8Vsd4vD7hQgvZ1SHY3Vv");
const PICK: u32 = 0x8ce33c6c;
const MANA: u64 = 100000000;
const HOUR: u64 = 3600000;
const T0: u64 = 1700003600000;
const NONE = new Uint8Array(0);

function picksTypes(): Uint8Array { const b = new Uint8Array(6); b[0] = 3; b[1] = 1; b[2] = 1; b[3] = 0x13; b[4] = 1; b[5] = 0x13; return b; }
function one(p: Uint8Array): Uint8Array[] { const a = new Array<Uint8Array>(); a.push(p); return a; }
function pickArgs(player: Uint8Array): Uint8Array {
  return Protobuf.encode(new picks.pick_arguments(player, 2, 20000, one(H1), 0), picks.pick_arguments.encode);
}
function padReads(r: system_calls.exit_arguments[]): system_calls.exit_arguments[] {
  const out: system_calls.exit_arguments[] = [];
  for (let i = 0; i < r.length; i++) out.push(r[i]);
  for (let i = 0; i < 4; i++) out.push(new system_calls.exit_arguments(0, new chain.result()));
  return out;
}
function staked(): system_calls.exit_arguments {
  const r = new sponsor.game_get_player_result(new sponsor.game_player(10 * MANA, 0), 10 * MANA);
  return new system_calls.exit_arguments(0, new chain.result(Protobuf.encode(r, sponsor.game_get_player_result.encode)));
}
/** A valid (checksummed) address number i: 0x00, 20 bytes, then the double-sha256 checksum. */
function addr(i: u32): Uint8Array {
  const a = new Uint8Array(25);
  a[0] = 0; a[1] = 7; a[2] = <u8>(i & 0xff); a[3] = <u8>((i >> 8) & 0xff);
  const once = System.hash(Crypto.multicodec.sha2_256, a.subarray(0, 21))!;
  const twice = System.hash(Crypto.multicodec.sha2_256, once.subarray(2))!;
  for (let k = 0; k < 4; k++) a[21 + k] = twice[2 + k];
  return a;
}

function at(t: u64): void { MockVM.setHeadInfo(new chain.head_info(null, t, 0)); }
let WHO: Uint8Array = NONE;
let SIG: string = "";
function as_(who: Uint8Array, sig: string): void { WHO = who; SIG = sig; }
function pays(): bool {
  if (WHO.length == 0) as_(USER, F.SIG_USER_TX1);
  const t = new protocol.transaction();
  t.id = Arrays.fromHexString(F.TX1_ID);
  t.header = new protocol.transaction_header(NONE, MANA, NONE, NONE, SELF, WHO);
  t.operations = [new protocol.operation(null, new protocol.call_contract_operation(PICKS, PICK, pickArgs(WHO)))];
  t.signatures = [Arrays.fromHexString(SIG)];
  MockVM.setTransaction(t);
  MockVM.setCallContractResults(padReads([staked()]));
  return new Sponsor().authorize(new authority.authorize_arguments(authority.authorization_type.transaction_application)).value;
}
function paid(): void { expect(pays()).toBe(true); MockVM.commitTransaction(); }
function doPays(): void { pays(); }
function refused(message: string): void {
  expect(() => { doPays(); }).toThrow();
  expect(MockVM.getErrorMessage()).toBe(message);
  MockVM.rollbackTransaction();
}
function asOwner(): void { MockVM.setAuthorities([new MockVM.MockAuthority(authority.authorization_type.contract_call, SELF, true)]); }
function notOwner(): void { MockVM.setAuthorities([new MockVM.MockAuthority(authority.authorization_type.contract_call, SELF, false)]); }

/** per tx 1, per player `perWallet`/day 300/week, everyone `perDay`/day, free 2/day; pace as given. */
function config(perDay: u64, pace: u32, perWallet: u64 = 50 * MANA): sponsor.config {
  const c = new sponsor.config(true, GAME, DESK, [VHP, KOIN], MANA, perWallet, 300 * MANA, perDay, VHP, MANA, 2 * MANA, RACE);
  c.allowed = [new sponsor.allowed_call(PICKS, PICK, true, picksTypes(), 2)];
  c.game_has_vault = true;
  c.pace_pct = pace;
  return c;
}
function start(perDay: u64, pace: u32, perWallet: u64 = 50 * MANA): void {
  as_(USER, F.SIG_USER_TX1);
  MockVM.reset();
  MockVM.setContractId(SELF);
  at(T0);
  MockVM.commitTransaction();
  asOwner(); new Sponsor().set_config(new sponsor.set_config_arguments(config(perDay, pace, perWallet))); MockVM.commitTransaction();
  testSetMana(SELF, 1000000 * MANA); MockVM.commitTransaction();   // plenty: the pace is never the limit here
}
function pause(who: Uint8Array, until: u64): void { asOwner(); new Sponsor().set_pause(new sponsor.set_pause_arguments(who, until)); MockVM.commitTransaction(); }
function unpause(who: Uint8Array): void { asOwner(); new Sponsor().clear_pause(new sponsor.clear_pause_arguments(who)); MockVM.commitTransaction(); }
let BAD_WHO: Uint8Array = NONE; let BAD_UNTIL: u64 = 0;
function badPause(): void { new Sponsor().set_pause(new sponsor.set_pause_arguments(BAD_WHO, BAD_UNTIL)); }
function pauseRefused(who: Uint8Array, until: u64, message: string): void {
  BAD_WHO = who; BAD_UNTIL = until;
  expect(() => { badPause(); }).toThrow();
  expect(MockVM.getErrorMessage()).toBe(message);
  MockVM.rollbackTransaction();
}
function wouldPay(): sponsor.would_pay_result {
  MockVM.setCallContractResults(padReads([staked()]));
  return new Sponsor().would_pay(new sponsor.would_pay_arguments(USER, MANA, false, 0, []));
}

describe("v4 slice 4a: with the hourly pace on, the fixed daily total no longer limits", () => {
  it("pace off: everyone's daily total (3 Mana) stops the second wallet's second send", () => {
    start(3 * MANA, 0, 2 * MANA);       // each wallet 2 a day, everyone 3 a day
    paid(); paid();                     // USER: 2
    as_(OTHER, F.SIG_OTHER_TX1);
    paid();                             // OTHER: 1 (total 3)
    refused("SPONSOR: today's sponsored mana is used up");
  });
  it("pace on: the same daily total doesn't stop anyone; the totals are still counted", () => {
    start(3 * MANA, 10, 2 * MANA);
    paid(); paid();
    as_(OTHER, F.SIG_OTHER_TX1);
    paid(); paid();                     // total 4 > 3: paid
    expect(new Sponsor().get_total_usage(new sponsor.get_total_usage_arguments()).used_day).toBe(4 * MANA);
    refused("SPONSOR: this player's daily sponsored mana is used up");   // the wallet's own cap still holds
  });
});

describe("v4 slice 4b: the owner's pause list", () => {
  it("a paused wallet is refused until the pause ends, then paid", () => {
    start(100 * MANA, 0);
    pause(USER, T0 + HOUR);
    refused(PAUSED);
    expect(wouldPay().reason).toBe("this wallet is paused by the owner");
    expect(new Sponsor().get_pause(new sponsor.get_pause_arguments(USER)).until_ms).toBe(T0 + HOUR);
    at(T0 + HOUR);
    paid();
  });
  it("clear_pause lets the wallet in at once", () => {
    start(100 * MANA, 0);
    pause(USER, T0 + HOUR);
    refused(PAUSED);
    unpause(USER);
    paid();
    expect(new Sponsor().get_pause(new sponsor.get_pause_arguments(USER)).until_ms).toBe(0);
  });
  it("only the sponsor wallet's own key may pause or clear", () => {
    start(100 * MANA, 0);
    notOwner();
    pauseRefused(USER, T0 + HOUR, "SPONSOR: needs the sponsor wallet's own key");
  });
  it("a pause ends in the future, at most 30 days ahead", () => {
    start(100 * MANA, 0);
    asOwner();
    pauseRefused(USER, T0, "SPONSOR: a pause ends in the future, at most 30 days ahead");
    pauseRefused(USER, T0 + MAX_PAUSE_MS + 1, "SPONSOR: a pause ends in the future, at most 30 days ahead");
    pause(USER, T0 + MAX_PAUSE_MS);
    refused(PAUSED);
  });
  it("at most 100 wallets; re-pausing a listed wallet or clearing one frees no extra room by mistake", () => {
    start(100 * MANA, 0);
    for (let i: u32 = 0; i < 100; i++) pause(addr(i), T0 + HOUR);
    asOwner();
    pauseRefused(addr(100), T0 + HOUR, "SPONSOR: at most 100 wallets on the pause list (clear some first)");
    pause(addr(5), T0 + 2 * HOUR);            // already listed: changes the end, not the count
    unpause(addr(7));
    pause(addr(100), T0 + HOUR);              // room for exactly one
    asOwner();
    pauseRefused(addr(101), T0 + HOUR, "SPONSOR: at most 100 wallets on the pause list (clear some first)");
    unpause(addr(7));                         // not listed: no change to the count
    asOwner();
    pauseRefused(addr(101), T0 + HOUR, "SPONSOR: at most 100 wallets on the pause list (clear some first)");
  });
});
