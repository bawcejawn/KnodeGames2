// =====================================================================
// Knode Mana sponsor v4, slice 3: the sponsor's own Mana decides (docs/capacity/SPONSOR-V4-SPEC.md, owner's design):
// - config.pace_pct: all sponsored sends together may spend at most this percent of the sponsor's live Mana an hour
//   (a refilling hourly allowance, recomputed from the live Mana);
// - config.reserve_mana: below it only withdrawals are paid ("withdrawals last").
// Withdrawals (the game's withdraw / withdraw_from) skip both. 0 = off for each (v3 behaviour). The test build stands
// in for get_account_rc (testSetMana on the sponsor's own address). Real signatures from fixtures.ts.
// =====================================================================

import { Base58, MockVM, Protobuf, Arrays, authority, chain, protocol, system_calls } from "@koinos/sdk-as";
import { Sponsor, PACE_USED_UP, AT_RESERVE, MAX_RESERVE_MANA, paceCap, bucketLeftOver, MS_PER_HOUR, testSetMana } from "../Sponsor";
import { sponsor } from "../proto/sponsor";
import { picks } from "./picks_proto";
import { F } from "./fixtures";

const SELF = Base58.decode(F.SELF);
const USER = Base58.decode(F.USER);
const GAME = Base58.decode("1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr");
const DESK = Base58.decode("1FKTpXBhhHEbu5vVchM8UsVbAvPArJsRmR");
const VHP = Base58.decode("12Y5vW6gk8GceH53YfRkRre2Rrcsgw7Naq");
const KOIN = Base58.decode("19GYjDBVXU7keLbYvMLazsGQn3GTWHjHkK");
const RACE = Base58.decode("1EN7xU8R9tQXjHvrX79qZvvvGkkKWVnB5K");
const PICKS = Base58.decode("1MbsVfNw6yzQqA8499d8KQj8qdLyRs8CzW");
const H1 = Base58.decode("1HsM33pF8DbXPr8Vsd4vD7hQgvZ1SHY3Vv");
const PICK: u32 = 0x8ce33c6c;
const WITHDRAW_FROM: u32 = 0x5b0aaef8;
const MANA: u64 = 100000000;
const T0: u64 = 1700003600000;
const NONE = new Uint8Array(0);

function bytes(a: u8[]): Uint8Array { const b = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) b[i] = a[i]; return b; }
function picksTypes(): Uint8Array { const b = new Uint8Array(6); b[0] = 3; b[1] = 1; b[2] = 1; b[3] = 0x13; b[4] = 1; b[5] = 0x13; return b; }
function one(p: Uint8Array): Uint8Array[] { const a = new Array<Uint8Array>(); a.push(p); return a; }
function pickArgs(player: Uint8Array): Uint8Array {
  return Protobuf.encode(new picks.pick_arguments(player, 2, 20000, one(H1), 0), picks.pick_arguments.encode);
}
/** player (field 1), then varints: fields 2.. (as Sponsor.v3.spec.ts). */
function vaultArgs(player: Uint8Array, nums: u64[]): Uint8Array {
  const a: u8[] = [0x0a, 25]; for (let i = 0; i < 25; i++) a.push(player[i]);
  for (let i = 0; i < nums.length; i++) { a.push(<u8>(((i + 2) << 3) | 0)); let v = nums[i]; do { let b = <u8>(v & 0x7f); v >>= 7; if (v) b |= 0x80; a.push(b); } while (v); }
  return bytes(a);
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

let OPS: protocol.operation[] = [];
function pick(): void { OPS = [new protocol.operation(null, new protocol.call_contract_operation(PICKS, PICK, pickArgs(USER)))]; }
function withdraw(): void { OPS = [new protocol.operation(null, new protocol.call_contract_operation(GAME, WITHDRAW_FROM, vaultArgs(USER, [2, 4])))]; }
function at(t: u64): void { MockVM.setHeadInfo(new chain.head_info(null, t, 0)); }
function pays(): bool {
  const t = new protocol.transaction();
  t.id = Arrays.fromHexString(F.TX1_ID);
  t.header = new protocol.transaction_header(NONE, MANA, NONE, NONE, SELF, USER);
  t.operations = OPS;
  t.signatures = [Arrays.fromHexString(F.SIG_USER_TX1)];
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

/** per tx 1, per player 50/day 300/week, everyone 100/day, free 50/day; pace and reserve as given. */
function config(pace: u32, reserve: u64): sponsor.config {
  const c = new sponsor.config(true, GAME, DESK, [VHP, KOIN], MANA, 50 * MANA, 300 * MANA, 100 * MANA, VHP, MANA, 50 * MANA, RACE);
  c.allowed = [new sponsor.allowed_call(PICKS, PICK, true, picksTypes(), 2)];
  c.game_has_vault = true;
  c.pace_pct = pace;
  c.reserve_mana = reserve;
  return c;
}
function setConfig(c: sponsor.config): void { asOwner(); new Sponsor().set_config(new sponsor.set_config_arguments(c)); MockVM.commitTransaction(); }
let BAD: sponsor.config = new sponsor.config();
function setBad(): void { asOwner(); new Sponsor().set_config(new sponsor.set_config_arguments(BAD)); }
function badConfig(c: sponsor.config, message: string): void {
  BAD = c;
  expect(() => { setBad(); }).toThrow();
  expect(MockVM.getErrorMessage()).toBe(message);
  MockVM.rollbackTransaction();
}
function start(pace: u32, reserve: u64, sponsorMana: u64): void {
  MockVM.reset();
  MockVM.setContractId(SELF);
  at(T0);
  MockVM.commitTransaction();
  setConfig(config(pace, reserve));
  testSetMana(SELF, sponsorMana); MockVM.commitTransaction();
  pick();
}
function wouldPay(): sponsor.would_pay_result {
  MockVM.setCallContractResults(padReads([staked()]));
  return new Sponsor().would_pay(new sponsor.would_pay_arguments(USER, MANA, false, 0, []));
}

describe("v4 slice 3: the reserve (withdrawals last)", () => {
  it("reserve 0 keeps v3: a sponsor with almost no Mana still says yes (the chain decides)", () => {
    start(0, 0, MANA / 2);
    paid();
  });
  it("reserve 2,000: a pick that would take the sponsor below 2,000 Mana is refused; a withdrawal is paid", () => {
    start(0, 2000 * MANA, 2000 * MANA + MANA / 2);
    refused(AT_RESERVE);
    withdraw();
    paid();
  });
  it("reserve 2,000: with 2,001 Mana the pick is paid (exactly down to the reserve)", () => {
    start(0, 2000 * MANA, 2001 * MANA);
    paid();
  });
  it("below the reserve already: picks refused, withdrawals still paid", () => {
    start(0, 2000 * MANA, 500 * MANA);
    refused(AT_RESERVE);
    withdraw();
    paid();
  });
});

describe("v4 slice 3: the hourly pace (a share of the sponsor's live Mana)", () => {
  it("10% of 20 Mana = 2 Mana an hour: two 1-Mana sends pass, the third waits", () => {
    start(10, 0, 20 * MANA);
    paid(); paid();
    refused(PACE_USED_UP);
  });
  it("it refills within the hour: 30 minutes give back half (one send)", () => {
    start(10, 0, 20 * MANA);
    paid(); paid();
    at(T0 + MS_PER_HOUR / 2 - 1);
    refused(PACE_USED_UP);
    at(T0 + MS_PER_HOUR / 2);
    paid();
    refused(PACE_USED_UP);
  });
  it("a withdrawal is paid even when the pace is used up, and doesn't use the pace", () => {
    start(10, 0, 20 * MANA);
    paid(); paid();
    withdraw();
    paid(); paid();
    pick();
    refused(PACE_USED_UP);
  });
  it("the pace follows the sponsor's live Mana: when it falls, so does the hourly share", () => {
    start(10, 0, 100 * MANA);        // 10 an hour
    paid();
    testSetMana(SELF, 15 * MANA); MockVM.commitTransaction();   // now 1.5 an hour
    paid();                          // 9 left was capped to 1.5: this 1-Mana send fits
    refused(PACE_USED_UP);           // 0.5 left
  });
  it("would_pay gives the same reasons as authorize", () => {
    start(10, 2000 * MANA, 2000 * MANA);
    expect(wouldPay().reason).toBe("the sponsor's Mana is at its reserve, so only withdrawals are paid now");
    start(10, 0, 10 * MANA);         // 1 an hour
    paid();
    const r = wouldPay();
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("the sponsor's hourly pace is used up (more is free within the hour)");
  });
});

describe("v4 slice 3: settings and sums", () => {
  it("set_config: pace is 0 to 100 percent; the reserve is at most 100,000 Mana", () => {
    start(0, 0, 0);
    badConfig(config(101, 0), "SPONSOR: the hourly pace is a percent (0 to 100)");
    badConfig(config(0, MAX_RESERVE_MANA + 1), "SPONSOR: the reserve can't be above 100,000 Mana");
    setConfig(config(100, MAX_RESERVE_MANA));
    setConfig(config(10, 2000 * MANA));
    const c = new Sponsor().get_config(new sponsor.get_config_arguments());
    expect(c.pace_pct).toBe(10);
    expect(c.reserve_mana).toBe(2000 * MANA);
  });
  it("paceCap and the hourly refill are exact for huge Mana (no overflow)", () => {
    const big: u64 = 18000000000000000000;   // near the u64 top
    expect(paceCap(big, 10)).toBe(1800000000000000000);
    expect(paceCap(1999, 10)).toBe(199);
    const cap: u64 = 1000000000000000000;
    const b = new sponsor.bucket(0, T0);
    expect(bucketLeftOver(cap, b, T0 + MS_PER_HOUR / 2, MS_PER_HOUR)).toBe(cap / 2);
    expect(bucketLeftOver(cap, b, T0 + MS_PER_HOUR, MS_PER_HOUR)).toBe(cap);
  });
});
