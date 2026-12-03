// TEST TOKEN entry points (KCS-4 ids, as mainnet tokens and @koinos/sdk-as util/token.ts). Hand-written: no generator.
import { System, Protobuf, kcs4 } from "@koinos/sdk-as";
import { TestToken } from "./TestToken";

export function main(): i32 {
  const a = System.getArguments();
  const c = new TestToken();
  let ret = new Uint8Array(0);
  switch (a.entry_point) {
    case 0x82a3537f: ret = Protobuf.encode(c.name(Protobuf.decode<kcs4.name_arguments>(a.args, kcs4.name_arguments.decode)), kcs4.name_result.encode); break;
    case 0xb76a7ca1: ret = Protobuf.encode(c.symbol(Protobuf.decode<kcs4.symbol_arguments>(a.args, kcs4.symbol_arguments.decode)), kcs4.symbol_result.encode); break;
    case 0xee80fd2f: ret = Protobuf.encode(c.decimals(Protobuf.decode<kcs4.decimals_arguments>(a.args, kcs4.decimals_arguments.decode)), kcs4.decimals_result.encode); break;
    case 0xbd7f6850: ret = Protobuf.encode(c.get_info(Protobuf.decode<kcs4.get_info_arguments>(a.args, kcs4.get_info_arguments.decode)), kcs4.get_info_result.encode); break;
    case 0xb0da3934: ret = Protobuf.encode(c.total_supply(Protobuf.decode<kcs4.total_supply_arguments>(a.args, kcs4.total_supply_arguments.decode)), kcs4.total_supply_result.encode); break;
    case 0x5c721497: ret = Protobuf.encode(c.balance_of(Protobuf.decode<kcs4.balance_of_arguments>(a.args, kcs4.balance_of_arguments.decode)), kcs4.balance_of_result.encode); break;
    case 0x32f09fa1: ret = Protobuf.encode(c.allowance(Protobuf.decode<kcs4.allowance_arguments>(a.args, kcs4.allowance_arguments.decode)), kcs4.allowance_result.encode); break;
    case 0x74e21680: ret = Protobuf.encode(c.approve(Protobuf.decode<kcs4.approve_arguments>(a.args, kcs4.approve_arguments.decode)), kcs4.approve_result.encode); break;
    case 0x27f576ca: ret = Protobuf.encode(c.transfer(Protobuf.decode<kcs4.transfer_arguments>(a.args, kcs4.transfer_arguments.decode)), kcs4.transfer_result.encode); break;
    case 0xdc6f17bb: ret = Protobuf.encode(c.mint(Protobuf.decode<kcs4.mint_arguments>(a.args, kcs4.mint_arguments.decode)), kcs4.mint_result.encode); break;
    case 0x859facc5: ret = Protobuf.encode(c.burn(Protobuf.decode<kcs4.burn_arguments>(a.args, kcs4.burn_arguments.decode)), kcs4.burn_result.encode); break;
    default: System.revert("TEST TOKEN: unknown entry point");
  }
  System.exit(0, ret);
  return 0;
}

main();
