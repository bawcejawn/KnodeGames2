/**
 * v6.2 (D-1091): 32 games and a paged close. Up to 13 games (the question game included) a week closes in one send, as
 * in v6.1. With more, the first close_week fixes the week's whole split (the plan) and each send writes 8 games; the
 * last one closes the week. RL5 A-1 / A-2: a paged close gives exactly the one-send result; deposits, withdrawals and a
 * stopped game between pages change nothing in it; the books balance after every page; nothing that depends on the
 * week being closed runs before the last page. MockVM. Run: npm test
 */
import { Base58, MockVM, authority, chain, System, protocol } from "@koinos/sdk-as";
import { Kpred, testSetInitV6Rule, testSetSafeMode, testSetOneStepGames } from "../Kpred";
import { Tokens } from "../Tokens";
import { kpred } from "../proto/kpred";

const CONTRACT = Base58.decode("1DQzuCcTKacbs9GGScRTU1Hc8BsyARTPqe");
const OWNER = Base58.decode("1DQzuCcTKacbs9GGScRTU1Hc8BsyARTPqG");
const OPERATOR = Base58.decode("1DQzuCcTKacbs9GGScRTU1Hc8BsyARTPqK");
const SEED = Base58.decode("1DQzuCcTKacbs9GGScRTU1Hc8BsyARTPqP");
const A = Base58.decode("1PWeFG4pPtjZZoYvcmGb6mYhMYJjnkHrmz");
const B = Base58.decode("1HGh4rQvYYcm4fGiU1C7vQoSxnUiGa9Ah7");
const C = Base58.decode("12Y5vW6gk8GceH53YfRkRre2Rrcsgw7Naq");

const VHP: u64 = 100_000_000;
const KOIN_TAG: u8 = 1, VHP_TAG: u8 = 2, MANA_TAG: u8 = 3;
const GENESIS: u64 = 1000, WEEK: u64 = 1000;
const MS: u64 = 2800;
const CLOSE: u64 = 10, SETTLE: u64 = 100, LOCK: u64 = 50;
const LAST: u32 = 33;                  // games 2..33: 32 besides the question game

function at(h: u64): void {
  MockVM.commitTransaction();
  MockVM.setBlock(new protocol.block(new Uint8Array(0), new protocol.block_header(new Uint8Array(0), h, h * MS)));
  System.resetCache();
}
function as(acct: Uint8Array): void {
  MockVM.commitTransaction();
  MockVM.setAuthorities([new MockVM.MockAuthority(authority.authorization_type.contract_call, acct, true)]);
}
function nobody(): void { MockVM.commitTransaction(); MockVM.setAuthorities([]); }
function give(tag: u8, who: Uint8Array, amount: u64): void { Tokens.testSet(tag, who, Tokens.testGet(tag, who) + amount); }
function weekEnd(w: u64): u64 { return GENESIS + (w + 1) * WEEK; }

function setup(oneStep: i32): Kpred {
  MockVM.reset();
  MockVM.setContractId(CONTRACT);
  MockVM.setContractArguments(CONTRACT);
  MockVM.setEntryPoint(0);
  MockVM.setCaller(new chain.caller_data(new Uint8Array(0), chain.privilege.user_mode));
  MockVM.setContractMetadata(new chain.contract_metadata_object(new Uint8Array(0), false, false, false, false));
  MockVM.setHeadInfo(new chain.head_info(null, 0, 1));
  at(100);
  testSetInitV6Rule(1);
  testSetSafeMode(false);
  testSetOneStepGames(oneStep);
  const k = new Kpred();
  k.init(new kpred.init_arguments(OWNER, OPERATOR, SEED, GENESIS * MS, WEEK * MS, CLOSE * MS, SETTLE * MS, LOCK * MS, VHP, VHP));
  const all: Uint8Array[] = [A, B, C];
  for (let n = 0; n < all.length; n++) {
    give(VHP_TAG, all[n], 5000 * VHP);
    give(KOIN_TAG, all[n], 1000 * VHP);
    give(MANA_TAG, all[n], 1000 * VHP);
  }
  give(VHP_TAG, SEED, 5000 * VHP);
  give(MANA_TAG, CONTRACT, 1000 * VHP);
  return k;
}

/** Games 2..last (even: staked; odd or a multiple of 4: free prize; game 3 has 2-week seasons), stakes in the staked
 *  games, a seed. Every game earns from week 1. */
function world(k: Kpred, last: u32): void {
  at(110);
  as(OWNER);
  for (let id: u32 = 2; id <= last; id++)
    k.propose_game(new kpred.propose_game_arguments(id, "Game " + id.toString(), id % 2 == 0, id % 2 == 1 || id % 4 == 0, id == 3 ? 2 : 0));
  at(110 + LOCK + 10);
  as(OWNER);
  for (let id: u32 = 2; id <= last; id++) k.apply_game(new kpred.apply_game_arguments(id));
  at(200);
  as(A);
  k.deposit_vhp(new kpred.deposit_vhp_arguments(A, 10 * VHP));
  as(SEED);
  k.seed_deposit_vhp(new kpred.seed_deposit_vhp_arguments(500 * VHP));
  for (let id: u32 = 2; id <= last; id += 2) {
    as(B);
    k.deposit_to(new kpred.deposit_to_arguments(B, id, <u64>id * VHP, false));
    as(C);
    k.deposit_to(new kpred.deposit_to_arguments(C, id, <u64>(40 - id) * VHP, false));
  }
  MockVM.commitTransaction();
}

/** Close week w with as many sends as it takes; the books balance after every send. Returns the number of sends. */
let gPagesSeen: u32 = 0;
function closeAll(k: Kpred, w: u64): u32 {
  at(weekEnd(w) + CLOSE + 1);
  nobody();
  let sends: u32 = 0;
  let left: u32 = 1;
  while (left > 0) {
    left = k.close_week(new kpred.close_week_arguments(w)).pages_left;
    MockVM.commitTransaction();
    k.assertSolvent();
    sends++;
    if (left > 0) gPagesSeen++;
  }
  return sends;
}

const DUE: u64 = WEEK * 3 / 7;         // other games' results deadline after the week ends
/** No results were sealed for game `id`'s week w by the deadline: finalizing rolls its bucket over inside the game. */
function rollOver(k: Kpred, id: u32, w: u64): void {
  nobody();
  k.finalize_game_week(new kpred.finalize_game_week_arguments(id, w));
  MockVM.commitTransaction();
}

/** Everything a close writes, as one string: totals, the week, and every game's record and week. */
function snap(k: Kpred, w: u64, last: u32): string {
  const t = k.totals.get()!;
  let s = t.pots_outstanding.toString() + "," + t.games_rolled.toString() + "," + t.rolled_over.toString() + ","
    + t.fee_vhp.toString() + "," + t.total_gain.toString() + "," + t.weeks_closed.toString() + ";";
  const wk = k.get_week(new kpred.get_week_arguments(w)).week!;
  s += wk.closed.toString() + "," + wk.gain.toString() + "," + wk.fee_vhp.toString() + "," + wk.prizes.toString() + ","
    + wk.split.toString() + "," + wk.seed_part.toString() + "," + wk.settle_end.toString() + ";";
  for (let id: u32 = 1; id <= last; id++) {
    const r = k.get_game(new kpred.get_game_arguments(id, w));
    const g = r.game!, gw = r.week!;
    s += id.toString() + ":" + g.rolled.toString() + "," + g.prize_held.toString() + "," + gw.closed.toString() + ","
      + gw.bucket.toString() + "," + gw.prize.toString() + ";";
  }
  return s;
}

/** Weeks 0..3 with 70 VHP of rewards each; the snapshots after each close, joined. */
function run(oneStep: i32): string {
  const k = setup(oneStep);
  world(k, LAST);
  let all = "";
  for (let w: u64 = 0; w <= 3; w++) {
    give(VHP_TAG, CONTRACT, 70 * VHP);
    closeAll(k, w);
    all += snap(k, w, LAST) + "|";
    // Nobody answered the question game: finalizing rolls its bucket over, so the next close uses a rollover.
    const wk = k.get_week(new kpred.get_week_arguments(w)).week!;
    at(wk.settle_end / MS + 2);
    nobody();
    k.finalize_week(new kpred.finalize_week_arguments(w));
    MockVM.commitTransaction();
    if (w >= 1) {
      at(weekEnd(w) + DUE + 20);
      rollOver(k, 2, w);
      rollOver(k, 30, w);
    }
  }
  expect(k.get_game(new kpred.get_game_arguments(30, 0)).game!.rolled > 0).toBe(true);
  expect(k.get_game(new kpred.get_game_arguments(1, 0)).game!.rolled > 0 || k.totals.get()!.games_rolled > 0).toBe(true);
  return all;
}

let gK: Kpred | null = null;
let gWeek: u64 = 0;

describe("v6.2 paged close (D-1091, RL5 A-1/A-2)", () => {
  it("32 games: the paged close gives exactly the one-send result, week after week", () => {
    const one = run(1000);
    gPagesSeen = 0;
    const paged = run(13);
    expect(gPagesSeen > 0).toBe(true);
    expect(one == paged).toBe(true);
  });

  it("13 games close in one send (as v6.1); 32 take 5 sends of at most 8 games", () => {
    let k = setup(13);
    world(k, 13);
    give(VHP_TAG, CONTRACT, 70 * VHP);
    expect(closeAll(k, 0)).toBe(1);
    k = setup(13);
    world(k, LAST);
    give(VHP_TAG, CONTRACT, 70 * VHP);
    expect(closeAll(k, 0)).toBe(5);
  });

  it("between pages: the week is not closed, the next week and finalizing wait, and a finished close can't run again", () => {
    const k = setup(13);
    gK = k;
    world(k, LAST);
    give(VHP_TAG, CONTRACT, 70 * VHP);
    closeAll(k, 0);
    give(VHP_TAG, CONTRACT, 70 * VHP);
    at(weekEnd(1) + CLOSE + 1);
    nobody();
    expect(k.close_week(new kpred.close_week_arguments(1)).pages_left).toBe(4);
    MockVM.commitTransaction();
    k.assertSolvent();
    expect(k.get_week(new kpred.get_week_arguments(1)).week!.closed).toBe(false);
    expect(k.totals.get()!.weeks_closed).toBe(1);
    expect(k.get_game(new kpred.get_game_arguments(2, 1)).week!.closed).toBe(true);     // page 1: games 1..8
    expect(k.get_game(new kpred.get_game_arguments(20, 1)).week!.closed).toBe(false);   // a later page
    gWeek = 1;
    at(weekEnd(1) + CLOSE + 1 + SETTLE + 10);
    nobody();
    expect(() => { gK!.finalize_week(new kpred.finalize_week_arguments(gWeek)); }).toThrow();
    at(weekEnd(1) + DUE + 20);                    // game 2's week 1 is past its results deadline, and on page 1
    nobody();
    expect(() => { gK!.finalize_game_week(new kpred.finalize_game_week_arguments(2, gWeek)); }).toThrow();
    at(weekEnd(2) + CLOSE + 1);
    nobody();
    gWeek = 2;
    expect(() => { gK!.close_week(new kpred.close_week_arguments(gWeek)); }).toThrow();     // weeks close in order
    gWeek = 1;
    nobody();
    for (let i = 0; i < 4; i++) { k.close_week(new kpred.close_week_arguments(1)); MockVM.commitTransaction(); k.assertSolvent(); }
    expect(k.get_week(new kpred.get_week_arguments(1)).week!.closed).toBe(true);
    expect(k.totals.get()!.weeks_closed).toBe(2);
    rollOver(k, 2, 1);                             // now it can
    nobody();
    expect(() => { gK!.close_week(new kpred.close_week_arguments(gWeek)); }).toThrow();     // no page runs twice
  });

  it("a withdrawal, a deposit, a stopped game and an older week's rollover between pages leave the split unchanged (A-2)", () => {
    // Reference: week 2 closed in one send; game 30's week 1 rolls over right after.
    let k = setup(1000);
    world(k, LAST);
    for (let w: u64 = 0; w <= 1; w++) { give(VHP_TAG, CONTRACT, 70 * VHP); closeAll(k, w); }
    give(VHP_TAG, CONTRACT, 70 * VHP);
    closeAll(k, 2);
    rollOver(k, 30, 1);
    const ref = snap(k, 2, LAST);
    // Paged, with moves after the first page.
    k = setup(13);
    world(k, LAST);
    for (let w: u64 = 0; w <= 1; w++) { give(VHP_TAG, CONTRACT, 70 * VHP); closeAll(k, w); }
    give(VHP_TAG, CONTRACT, 70 * VHP);
    at(weekEnd(2) + CLOSE + 1);
    nobody();
    expect(k.close_week(new kpred.close_week_arguments(2)).pages_left).toBe(4);
    MockVM.commitTransaction();
    rollOver(k, 30, 1);                                                        // game 30 (a later page) gets a rollover
    as(B);
    k.withdraw_from(new kpred.withdraw_from_arguments(B, 28, 10 * VHP));
    as(C);
    k.deposit_to(new kpred.deposit_to_arguments(C, 32, 5 * VHP, false));
    as(OWNER);
    k.deactivate_game(new kpred.deactivate_game_arguments(26));
    MockVM.commitTransaction();
    k.assertSolvent();
    nobody();
    let left: u32 = 1;
    while (left > 0) { left = k.close_week(new kpred.close_week_arguments(2)).pages_left; MockVM.commitTransaction(); k.assertSolvent(); }
    expect(k.get_game(new kpred.get_game_arguments(30, 0)).game!.rolled > 0).toBe(true);
    // Everything but the totals line (stake moved) is the same, including game 30's new rollover.
    const got = snap(k, 2, LAST);
    expect(got.slice(got.indexOf(";")) == ref.slice(ref.indexOf(";"))).toBe(true);
  });

  it("the 33rd game is refused", () => {
    const k = setup(13);
    gK = k;
    world(k, LAST);
    at(300);
    as(OWNER);
    expect(() => { gK!.propose_game(new kpred.propose_game_arguments(34, "One too many", true, false, 0)); }).toThrow();
  });
});
