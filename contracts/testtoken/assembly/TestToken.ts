/**
 * TEST TOKEN: for the private test chain ONLY (tools/testchain-scenarios.ts). Never uploaded to mainnet; not in
 * contracts/hashes.json. It stands in for VHP (and could for KOIN) so the vault and desk can be stressed on a chain
 * that has no real VHP: the test chain's KOIN build (local-koinos 0.4.16) has no approve / allowance.
 *
 * KCS-4 behaviour, as mainnet's token contracts:
 *   - transfer(from, to, value): allowed if the caller IS `from`, or `from` approved the caller for at least `value`
 *     (the allowance is spent), or `from` authorizes it (its signature, when the user calls the token directly).
 *     A contract calling for a user who did NOT approve it is refused, like mainnet (checkAccountAuthority).
 *   - approve(owner, spender, value): the owner's authority; sets (not adds) the allowance.
 *   - mint(to, value): only this token's own key (the address that uploaded it). burn(from, value): `from`'s authority.
 */
import { System, Storage, Arrays, authority } from "@koinos/sdk-as";
import { kcs4 } from "@koinos/sdk-as";

const S_SUPPLY: u32 = 0;
const S_BALANCES: u32 = 1;
const S_ALLOWANCES: u32 = 2;

export const NAME = "Test VHP (test chain only)";
export const SYMBOL = "tVHP";
export const DECIMALS: u32 = 8;

export class TestToken {
  supply: Storage.Obj<kcs4.balance_of_result> = new Storage.Obj(System.getContractId(), S_SUPPLY, kcs4.balance_of_result.decode, kcs4.balance_of_result.encode, () => new kcs4.balance_of_result());
  balances: Storage.Map<Uint8Array, kcs4.balance_of_result> = new Storage.Map(System.getContractId(), S_BALANCES, kcs4.balance_of_result.decode, kcs4.balance_of_result.encode, () => new kcs4.balance_of_result());
  allowances: Storage.Map<Uint8Array, kcs4.allowance_result> = new Storage.Map(System.getContractId(), S_ALLOWANCES, kcs4.allowance_result.decode, kcs4.allowance_result.encode, () => new kcs4.allowance_result());

  name(_a: kcs4.name_arguments): kcs4.name_result { return new kcs4.name_result(NAME); }
  symbol(_a: kcs4.symbol_arguments): kcs4.symbol_result { return new kcs4.symbol_result(SYMBOL); }
  decimals(_a: kcs4.decimals_arguments): kcs4.decimals_result { return new kcs4.decimals_result(DECIMALS); }
  get_info(_a: kcs4.get_info_arguments): kcs4.get_info_result { return new kcs4.get_info_result(NAME, SYMBOL, DECIMALS); }
  total_supply(_a: kcs4.total_supply_arguments): kcs4.total_supply_result { return new kcs4.total_supply_result(this.supply.get()!.value); }

  balance_of(a: kcs4.balance_of_arguments): kcs4.balance_of_result { return new kcs4.balance_of_result(this.bal(a.owner)); }

  allowance(a: kcs4.allowance_arguments): kcs4.allowance_result { return new kcs4.allowance_result(this.allow(a.owner, a.spender)); }

  approve(a: kcs4.approve_arguments): kcs4.approve_result {
    System.require(a.owner.length == 25 && a.spender.length == 25, "TEST TOKEN: bad address");
    System.require(System.checkAccountAuthority(a.owner), "TEST TOKEN: owner has not authorized approve");
    this.allowances.put(this.akey(a.owner, a.spender), new kcs4.allowance_result(a.value));
    return new kcs4.approve_result();
  }

  transfer(a: kcs4.transfer_arguments): kcs4.transfer_result {
    System.require(a.from.length == 25 && a.to.length == 25, "TEST TOKEN: bad address");
    const caller = System.getCaller().caller;
    let ok = false;
    if (caller && caller.length > 0 && !Arrays.equal(caller, a.from)) {
      const k = this.akey(a.from, caller);
      const left = this.allow(a.from, caller);
      if (left >= a.value) { this.allowances.put(k, new kcs4.allowance_result(left - a.value)); ok = true; }
    }
    if (!ok) ok = System.checkAccountAuthority(a.from);
    System.require(ok, "TEST TOKEN: from has not authorized transfer");
    const f = this.bal(a.from);
    System.require(f >= a.value, "TEST TOKEN: insufficient balance");
    this.balances.put(a.from, new kcs4.balance_of_result(f - a.value));
    this.balances.put(a.to, new kcs4.balance_of_result(this.bal(a.to) + a.value));
    return new kcs4.transfer_result();
  }

  mint(a: kcs4.mint_arguments): kcs4.mint_result {
    System.require(a.to.length == 25, "TEST TOKEN: bad address");
    System.require(System.checkAuthority(authority.authorization_type.contract_call, System.getContractId()), "TEST TOKEN: only the token's own key can mint");
    const s = this.supply.get()!.value;
    System.require(s + a.value >= s, "TEST TOKEN: supply overflow");
    this.supply.put(new kcs4.balance_of_result(s + a.value));
    this.balances.put(a.to, new kcs4.balance_of_result(this.bal(a.to) + a.value));
    return new kcs4.mint_result();
  }

  burn(a: kcs4.burn_arguments): kcs4.burn_result {
    System.require(System.checkAccountAuthority(a.from), "TEST TOKEN: from has not authorized burn");
    const f = this.bal(a.from);
    System.require(f >= a.value, "TEST TOKEN: insufficient balance");
    this.balances.put(a.from, new kcs4.balance_of_result(f - a.value));
    this.supply.put(new kcs4.balance_of_result(this.supply.get()!.value - a.value));
    return new kcs4.burn_result();
  }

  private bal(who: Uint8Array): u64 { return this.balances.get(who)!.value; }
  private allow(owner: Uint8Array, spender: Uint8Array): u64 { return this.allowances.get(this.akey(owner, spender))!.value; }
  private akey(owner: Uint8Array, spender: Uint8Array): Uint8Array { const k = new Uint8Array(50); k.set(owner, 0); k.set(spender, 25); return k; }
}
