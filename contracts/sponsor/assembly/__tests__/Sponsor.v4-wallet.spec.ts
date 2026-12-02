// =====================================================================
// Knode Mana sponsor v4, slice 2: each wallet's refilling allowance (docs/capacity/SPONSOR-V4-SPEC.md, owner's design:
// "each wallet may use up to C Mana, refilled C/24 an hour"). config.wallet_mana = C (0 = off, v3 behaviour).
// The allowance refills evenly and continuously; a never-used wallet starts full. Real signatures from fixtures.ts.
// =====================================================================

import { Base58, MockVM, Protobuf, Arrays, authority, chain, protocol, system_calls } from "@koinos/sdk-as";
import { Sponsor, WALLET_USED_UP, MAX_WALLET_MANA, bucketLeft } from "../Sponsor";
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
const MANA: u64 = 100000000;
const HOUR: u64 = 3600000;
const DAY: u64 = 86400000;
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
/** A real player (10 VHP staked), so the free pool never decides these tests. */
function staked(): system_calls.exit_arguments {
  const r = new sponsor.game_get_player_result(new sponsor.game_player(10 * MANA, 0), 10 * MANA);
  return new system_calls.exit_arguments(0, new chain.result(Protobuf.encode(r, sponsor.game_get_player_result.encode)));
}

let NOW: u64 = T0;
function at(t: u64): void { NOW = t; MockVM.setHeadInfo(new chain.head_info(null, t, 0)); }
function pays(): bool {
  const t = new protocol.transaction();
  t.id = Arrays.fromHexString(F.TX1_ID);
  t.header = new protocol.transaction_header(NONE, MANA, NONE, NONE, SELF, USER);
  t.operations = [new protocol.operation(null, new protocol.call_contract_operation(PICKS, PICK, pickArgs(USER)))];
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

/** per tx 1, per player 10/day 60/week, everyone 100/day, free 50/day; C = walletMana. */
function config(walletMana: u64): sponsor.config {
  const c = new sponsor.config(true, GAME, DESK, [VHP, KOIN], MANA, 10 * MANA, 60 * MANA, 100 * MANA, VHP, MANA, 50 * MANA, RACE);
  c.allowed = [new sponsor.allowed_call(PICKS, PICK, true, picksTypes(), 2)];
  c.game_has_vault = true;
  c.wallet_mana = walletMana;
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
function start(walletMana: u64): void {
  MockVM.reset();
  MockVM.setContractId(SELF);
  at(T0);
  MockVM.commitTransaction();
  setConfig(config(walletMana));
}
function wouldPay(): sponsor.would_pay_result {
  MockVM.setCallContractResults(padReads([staked()]));
  return new Sponsor().would_pay(new sponsor.would_pay_arguments(USER, MANA, false, 0, []));
}

describe("v4 slice 2: each wallet's refilling allowance (C over 24 hours)", () => {
  it("wallet_mana 0 keeps v3: no allowance, only the daily cap stops the wallet", () => {
    start(0);
    for (let i = 0; i < 10; i++) paid();
    refused("SPONSOR: this player's daily sponsored mana is used up");
    expect(wouldPay().left_wallet).toBe(0);
  });
  it("C = 3: a new wallet starts full, three 1-Mana sends pass, the fourth is refused", () => {
    start(3 * MANA);
    expect(wouldPay().left_wallet).toBe(3 * MANA);
    paid(); paid(); paid();
    refused(WALLET_USED_UP);
  });
  it("it refills evenly: 8 hours give back C/3 (one send), not more", () => {
    start(3 * MANA);
    paid(); paid(); paid();
    at(T0 + 8 * HOUR - 1);
    refused(WALLET_USED_UP);              // a millisecond short of 1 Mana
    at(T0 + 8 * HOUR);
    paid();
    refused(WALLET_USED_UP);
  });
  it("after 24 hours (or more) it is full again, never above C", () => {
    start(3 * MANA);
    paid(); paid(); paid();
    at(T0 + 30 * DAY);
    expect(wouldPay().left_wallet).toBe(3 * MANA);
    paid(); paid(); paid();
    refused(WALLET_USED_UP);
  });
  it("lowering C caps what a wallet already holds", () => {
    start(3 * MANA);
    paid();                               // 2 left
    setConfig(config(MANA));              // C = 1
    expect(wouldPay().left_wallet).toBe(MANA);
    paid();
    refused(WALLET_USED_UP);
  });
  it("would_pay gives the same answer and reason as authorize", () => {
    start(2 * MANA);
    paid(); paid();
    const r = wouldPay();
    expect(r.ok).toBe(false);
    expect(r.left_wallet).toBe(0);
    expect(r.reason).toBe("this wallet's sponsored Mana is used up for now (it refills through the day)");
    at(T0 + 12 * HOUR);
    expect(wouldPay().ok).toBe(true);
  });
  it("set_config: wallet_mana is 0, or between the per-transaction cap and 1,000 Mana", () => {
    start(0);
    badConfig(config(MANA - 1), "SPONSOR: wallet Mana must be 0 or between the per-transaction cap and 1,000 Mana");
    badConfig(config(MAX_WALLET_MANA + 1), "SPONSOR: wallet Mana must be 0 or between the per-transaction cap and 1,000 Mana");
    setConfig(config(MANA));
    setConfig(config(MAX_WALLET_MANA));
    setConfig(config(60 * MANA));
    expect(new Sponsor().get_config(new sponsor.get_config_arguments()).wallet_mana).toBe(60 * MANA);
  });
  it("the refill sum is exact at the largest values (no overflow)", () => {
    const b = new sponsor.bucket(0, T0);
    expect(bucketLeft(MAX_WALLET_MANA, b, T0 + DAY - 1)).toBe((DAY - 1) * MAX_WALLET_MANA / DAY);
    expect(bucketLeft(MAX_WALLET_MANA, b, T0 + DAY)).toBe(MAX_WALLET_MANA);
    expect(bucketLeft(60 * MANA, new sponsor.bucket(0, 0), T0)).toBe(60 * MANA);    // never used: full
    expect(bucketLeft(60 * MANA, new sponsor.bucket(10 * MANA, T0), T0 - 5)).toBe(10 * MANA);   // clock behind: no refill
  });
});
