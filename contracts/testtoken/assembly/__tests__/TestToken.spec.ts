// TEST TOKEN (test chain only): KCS-4 rules the vault relies on, in the Koinos mock VM.
// Run: build contracts/picks' toolchain (npm ci there), then from this folder: node scripts/test.cjs
import { Base58, MockVM, System, authority, chain, kcs4 } from "@koinos/sdk-as";
import { TestToken } from "../TestToken";

const SELF = Base58.decode("1EDaCKVmBjUxLxgWCmDbRA8gWKkSQ6ByzY");
const A = Base58.decode("1HsM33pF8DbXPr8Vsd4vD7hQgvZ1SHY3Vv");
const B = Base58.decode("16ixK5DgvcojcZLvxyYWhHFcRXfhfrHbpL");
const VAULT = Base58.decode("1Mpmf2ERhjYpX7CCiM11WERuM4j17uT1sr");

function direct(): void { MockVM.setCaller(new chain.caller_data(new Uint8Array(0), chain.privilege.user_mode)); }
function fromContract(c: Uint8Array): void { MockVM.setCaller(new chain.caller_data(c, chain.privilege.user_mode)); }
function signedBy(a: Uint8Array): void { MockVM.setAuthorities([new MockVM.MockAuthority(authority.authorization_type.contract_call, a, true)]); }
function nobody(): void { MockVM.setAuthorities([]); }
function errorIs(m: string): void { expect(MockVM.getErrorMessage()).toBe(m); MockVM.rollbackTransaction(); }
function fresh(): TestToken {
  MockVM.reset(); MockVM.setContractId(SELF); MockVM.setContractArguments(new Uint8Array(0)); MockVM.setEntryPoint(0);
  MockVM.setContractMetadata(new chain.contract_metadata_object());   // users have no authorize override (as mainnet wallets)
  direct(); MockVM.commitTransaction(); return new TestToken();
}
let T: TestToken = changetype<TestToken>(0);   // set by fresh()
function bal(who: Uint8Array): u64 { return T.balance_of(new kcs4.balance_of_arguments(who)).value; }

describe("test token", () => {
  it("only the token's own key mints", () => {
    T = fresh();
    signedBy(A); expect(() => { T.mint(new kcs4.mint_arguments(A, 100)); }).toThrow(); errorIs("TEST TOKEN: only the token's own key can mint");
    signedBy(SELF); T.mint(new kcs4.mint_arguments(A, 100)); MockVM.commitTransaction();
    expect(bal(A)).toBe(100);
    expect(T.total_supply(new kcs4.total_supply_arguments()).value).toBe(100);
  });
  it("a direct transfer needs from's signature", () => {
    T = fresh(); signedBy(SELF); T.mint(new kcs4.mint_arguments(A, 100)); MockVM.commitTransaction();
    nobody(); expect(() => { T.transfer(new kcs4.transfer_arguments(A, B, 10)); }).toThrow(); errorIs("TEST TOKEN: from has not authorized transfer");
    signedBy(A); T.transfer(new kcs4.transfer_arguments(A, B, 10)); MockVM.commitTransaction();
    expect(bal(A)).toBe(90); expect(bal(B)).toBe(10);
    signedBy(A); expect(() => { T.transfer(new kcs4.transfer_arguments(A, B, 91)); }).toThrow(); errorIs("TEST TOKEN: insufficient balance");
  });
  it("a contract pulls a user's tokens only within an allowance (as mainnet), and spends it", () => {
    T = fresh(); signedBy(SELF); T.mint(new kcs4.mint_arguments(A, 100)); MockVM.commitTransaction();
    signedBy(A); fromContract(VAULT);
    expect(() => { T.transfer(new kcs4.transfer_arguments(A, VAULT, 30)); }).toThrow(); errorIs("TEST TOKEN: from has not authorized transfer");
    direct(); signedBy(A); T.approve(new kcs4.approve_arguments(A, VAULT, 30)); MockVM.commitTransaction();
    expect(T.allowance(new kcs4.allowance_arguments(A, VAULT)).value).toBe(30);
    fromContract(VAULT); nobody(); T.transfer(new kcs4.transfer_arguments(A, VAULT, 20)); MockVM.commitTransaction();
    expect(bal(VAULT)).toBe(20);
    expect(T.allowance(new kcs4.allowance_arguments(A, VAULT)).value).toBe(10);
    expect(() => { T.transfer(new kcs4.transfer_arguments(A, VAULT, 11)); }).toThrow(); errorIs("TEST TOKEN: from has not authorized transfer");
  });
  it("approve needs the owner's signature", () => {
    T = fresh(); direct(); signedBy(B);
    expect(() => { T.approve(new kcs4.approve_arguments(A, VAULT, 5)); }).toThrow(); errorIs("TEST TOKEN: owner has not authorized approve");
  });
});
