// =====================================================================
// Knode Mana sponsor v4, slice 1: the "pays for itself" rule (docs/capacity/SPONSOR-V4-SPEC.md, owner's design).
// A payee that already has config.self_pay_mana or more Mana of its own is refused with OWN_MANA, so the website falls
// back to the wallet's own Mana. 0 keeps v3's behaviour. The test build stands in for get_account_rc (testSetMana),
// because the mock VM can't answer it. Real signatures from fixtures.ts, as in the other tests.
// =====================================================================

import { Base58, MockVM, Protobuf, Arrays, authority, chain, protocol, system_calls } from "@koinos/sdk-as";
import { Sponsor, OWN_MANA, testSetMana } from "../Sponsor";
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
function gamePlayer(stake: u64): system_calls.exit_arguments {
  const r = new sponsor.game_get_player_result(new sponsor.game_player(stake, 0), stake);
  return new system_calls.exit_arguments(0, new chain.result(Protobuf.encode(r, sponsor.game_get_player_result.encode)));
}

let OPS: protocol.operation[] = [];
let RC: u64 = MANA;
let READS: system_calls.exit_arguments[] = [];
function pick(): void { OPS = [new protocol.operation(null, new protocol.call_contract_operation(PICKS, PICK, pickArgs(USER)))]; }
function pays(): bool {
  const t = new protocol.transaction();
  t.id = Arrays.fromHexString(F.TX1_ID);
  t.header = new protocol.transaction_header(NONE, RC, NONE, NONE, SELF, USER);
  t.operations = OPS;
  t.signatures = [Arrays.fromHexString(F.SIG_USER_TX1)];
  MockVM.setTransaction(t);
  MockVM.setCallContractResults(padReads(READS));
  return new Sponsor().authorize(new authority.authorize_arguments(authority.authorization_type.transaction_application)).value;
}
function doPays(): void { pays(); }
function refused(message: string): void {
  expect(() => { doPays(); }).toThrow();
  expect(MockVM.getErrorMessage()).toBe(message);
  MockVM.rollbackTransaction();
}
function asOwner(): void { MockVM.setAuthorities([new MockVM.MockAuthority(authority.authorization_type.contract_call, SELF, true)]); }

/** per tx 1, per player 5/day 30/week, everyone 100/day, free 50/day; the Picks contract as free play. */
function config(selfPay: u64): sponsor.config {
  const c = new sponsor.config(true, GAME, DESK, [VHP, KOIN], MANA, 5 * MANA, 30 * MANA, 100 * MANA, VHP, MANA, 50 * MANA, RACE);
  c.allowed = [new sponsor.allowed_call(PICKS, PICK, true, picksTypes(), 2)];
  c.game_has_vault = true;
  c.self_pay_mana = selfPay;
  return c;
}
function setConfig(c: sponsor.config): void { asOwner(); new Sponsor().set_config(new sponsor.set_config_arguments(c)); }
let BAD: sponsor.config = new sponsor.config();
function setBad(): void { setConfig(BAD); }
function badConfig(c: sponsor.config, message: string): void {
  BAD = c;
  expect(() => { setBad(); }).toThrow();
  expect(MockVM.getErrorMessage()).toBe(message);
  MockVM.rollbackTransaction();
}
function start(selfPay: u64): void {
  MockVM.reset();
  MockVM.setContractId(SELF);
  MockVM.setHeadInfo(new chain.head_info(null, T0, 0));
  MockVM.commitTransaction();
  setConfig(config(selfPay)); MockVM.commitTransaction();
  RC = MANA;
  READS = [gamePlayer(0)];
  pick();
}
function wouldPay(): sponsor.would_pay_result {
  MockVM.setCallContractResults(padReads([gamePlayer(0)]));
  return new Sponsor().would_pay(new sponsor.would_pay_arguments(USER, MANA, false, 0, []));
}

describe("v4 slice 1: a wallet with enough Mana of its own pays for itself", () => {
  it("self_pay_mana 0 keeps v3: a wallet with plenty of Mana is still paid", () => {
    start(0);
    testSetMana(USER, 500 * MANA);
    expect(pays()).toBe(true);
  });
  it("at 25: a wallet with 25 Mana or more is refused with OWN_MANA", () => {
    start(25 * MANA);
    testSetMana(USER, 25 * MANA);
    refused(OWN_MANA);
    testSetMana(USER, 400 * MANA);
    refused(OWN_MANA);
  });
  it("at 25: a wallet just under 25 Mana, or with none, is paid", () => {
    start(25 * MANA);
    testSetMana(USER, 25 * MANA - 1);
    expect(pays()).toBe(true);
    MockVM.rollbackTransaction();
    testSetMana(USER, 0);
    expect(pays()).toBe(true);
  });
  it("the rule applies to real players too (a stake doesn't change who pays)", () => {
    start(25 * MANA);
    READS = [gamePlayer(10 * MANA)];
    testSetMana(USER, 30 * MANA);
    refused(OWN_MANA);
  });
  it("a refused wallet uses none of its own caps or the totals", () => {
    start(25 * MANA);
    testSetMana(USER, 30 * MANA);
    refused(OWN_MANA);
    const u = new Sponsor().get_usage(new sponsor.get_usage_arguments(USER));
    expect(u.used_day).toBe(0);
    expect(new Sponsor().get_total_usage(new sponsor.get_total_usage_arguments()).used_day).toBe(0);
  });
  it("would_pay gives the same answer as authorize, in words the page can show", () => {
    start(25 * MANA);
    testSetMana(USER, 30 * MANA);
    let r = wouldPay();
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("this wallet has its own Mana, so it pays for itself");
    testSetMana(USER, 2 * MANA);
    r = wouldPay();
    expect(r.ok).toBe(true);
  });
  it("set_config: self_pay_mana is 0, or between the per-transaction cap and 5,000 Mana", () => {
    start(0);
    badConfig(config(MANA - 1), "SPONSOR: self-pay Mana must be 0 or between the per-transaction cap and 5,000 Mana");
    badConfig(config(5000 * MANA + 1), "SPONSOR: self-pay Mana must be 0 or between the per-transaction cap and 5,000 Mana");
    setConfig(config(MANA)); MockVM.commitTransaction();
    setConfig(config(5000 * MANA)); MockVM.commitTransaction();
    setConfig(config(25 * MANA)); MockVM.commitTransaction();
    expect(new Sponsor().get_config(new sponsor.get_config_arguments()).self_pay_mana).toBe(25 * MANA);
  });
});
