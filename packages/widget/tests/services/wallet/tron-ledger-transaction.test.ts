import { describe, expect, it } from "@effect/vitest";
import type { RawTronTransaction } from "@ledgerhq/wallet-api-core";
import { Result } from "effect";

import { convertTronLedgerTransaction } from "../../../src/services/wallet/internal/adapters/ledger/tron-ledger-transaction";

// `JSON.stringify` of the TronWeb 6.0.0 transactions `tron-native-staking`
// builds (transactionBuilder + alterTransaction, extension 300), built offline
// with a fixed block header. Base58 addresses below are TronWeb's own
// `address.fromHex` of the payload's hex addresses.
const owner = "TVMgJ28Zb7B6iFrBy2YvgoQ1CeTm5u8gXy";
const sr1 = "TDpt9adA6QidL1B1sy3D8NC717C6L5JxFo";
const sr2 = "TQopP5GM68QoqLzpz8YReDfSoCMkvwcZYd";
const receiver = "TVFKwzE8qeETLaZEHMx2tjEsdnujAgAWaA";

const payloads = {
  freezeEnergy:
    '{"visible":false,"txID":"59054aff5c63895f6b4b82c3382cd729cf2151da8c0bdfbbac9e4699ba15010c","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a5a083612560a34747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e467265657a6542616c616e63655632436f6e7472616374121e0a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc4421080ade204180170a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442","frozen_balance":10000000,"resource":"ENERGY"},"type_url":"type.googleapis.com/protocol.FreezeBalanceV2Contract"},"type":"FreezeBalanceV2Contract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
  freezeBandwidth:
    '{"visible":false,"txID":"107cb6428bf469ebe73a13af8cd4c6339fcc5f4c236d4c929d175b3179fa4333","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a58083612540a34747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e467265657a6542616c616e63655632436f6e7472616374121c0a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc44210c096b10270a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442","frozen_balance":5000000},"type_url":"type.googleapis.com/protocol.FreezeBalanceV2Contract"},"type":"FreezeBalanceV2Contract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
  unfreezeEnergy:
    '{"visible":false,"txID":"53c2d8249e828d6b12fdc0aa5dde81d21fa2d7662501ac03f1532635349bfca5","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a5c083712580a36747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e556e667265657a6542616c616e63655632436f6e7472616374121e0a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc44210c08db701180170a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442","unfreeze_balance":3000000,"resource":"ENERGY"},"type_url":"type.googleapis.com/protocol.UnfreezeBalanceV2Contract"},"type":"UnfreezeBalanceV2Contract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
  legacyUnfreezeBandwidth:
    '{"visible":false,"txID":"87b5cc015e91f89ffba2bdde790b28075b3b07c924c45ea3f175ef8adfa84d78","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a53080c124f0a34747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e556e667265657a6542616c616e6365436f6e747261637412170a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc44270a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442"},"type_url":"type.googleapis.com/protocol.UnfreezeBalanceContract"},"type":"UnfreezeBalanceContract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
  vote: '{"visible":false,"txID":"80713923276b54306bcbb1dd003d73dfa2484d8461bb11769900858414a6e38c","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a860108041281010a30747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e566f74655769746e657373436f6e7472616374124d0a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc44212190a15412a4d700c196a78f8ff7f0bf17d93fe6018396d2e100612190a1541a2c342b17aa0ae86abc8191498cd4633aa33a821100570a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442","votes":[{"vote_address":"412a4d700c196a78f8ff7f0bf17d93fe6018396d2e","vote_count":6},{"vote_address":"41a2c342b17aa0ae86abc8191498cd4633aa33a821","vote_count":5}]},"type_url":"type.googleapis.com/protocol.VoteWitnessContract"},"type":"VoteWitnessContract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
  claim:
    '{"visible":false,"txID":"e809d7b787d5d95fb58d4820f45e7f82963ab30ef9d44b952d9ebcd5a7cad185","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a53080d124f0a34747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e576974686472617742616c616e6365436f6e747261637412170a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc44270a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442"},"type_url":"type.googleapis.com/protocol.WithdrawBalanceContract"},"type":"WithdrawBalanceContract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
  withdraw:
    '{"visible":false,"txID":"680f0701686cfe78547e2ace6ca92ad8c9b1c44c12d2b40b3a765a76ce2af4ef","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a5a083812560a3b747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e5769746864726177457870697265556e667265657a65436f6e747261637412170a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc44270a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442"},"type_url":"type.googleapis.com/protocol.WithdrawExpireUnfreezeContract"},"type":"WithdrawExpireUnfreezeContract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
  undelegateEnergy:
    '{"visible":false,"txID":"11449504b339bfd4814bbfe90d3003e20fb4b14bfc5056b055c6f8d358f377b2","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a73083a126f0a37747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e556e44656c65676174655265736f75726365436f6e747261637412340a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc44210011880897a221541d376d829440505ea13c9d1c455317d51b62e4ab670a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442","receiver_address":"41d376d829440505ea13c9d1c455317d51b62e4ab6","balance":2000000,"resource":"ENERGY"},"type_url":"type.googleapis.com/protocol.UnDelegateResourceContract"},"type":"UnDelegateResourceContract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
} as const;

const refused = {
  transfer:
    '{"visible":false,"txID":"e809d7b787d5d95fb58d4820f45e7f82963ab30ef9d44b952d9ebcd5a7cad185","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a53080d124f0a34747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e576974686472617742616c616e6365436f6e747261637412170a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc44270a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442","to_address":"41d376d829440505ea13c9d1c455317d51b62e4ab6","amount":1000000},"type_url":"type.googleapis.com/protocol.TransferContract"},"type":"TransferContract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
  twoContracts:
    '{"visible":false,"txID":"e809d7b787d5d95fb58d4820f45e7f82963ab30ef9d44b952d9ebcd5a7cad185","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a53080d124f0a34747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e576974686472617742616c616e6365436f6e747261637412170a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc44270a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442"},"type_url":"type.googleapis.com/protocol.WithdrawBalanceContract"},"type":"WithdrawBalanceContract"},{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442"},"type_url":"type.googleapis.com/protocol.WithdrawExpireUnfreezeContract"},"type":"WithdrawExpireUnfreezeContract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
  memo: '{"visible":false,"txID":"59054aff5c63895f6b4b82c3382cd729cf2151da8c0bdfbbac9e4699ba15010c","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a5a083612560a34747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e467265657a6542616c616e63655632436f6e7472616374121e0a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc4421080ade204180170a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442","frozen_balance":10000000,"resource":"ENERGY"},"type_url":"type.googleapis.com/protocol.FreezeBalanceV2Contract"},"type":"FreezeBalanceV2Contract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000,"data":"7374616b656b6974"}}',
  legacyUnfreezeForOtherReceiver:
    '{"visible":false,"txID":"87b5cc015e91f89ffba2bdde790b28075b3b07c924c45ea3f175ef8adfa84d78","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a53080c124f0a34747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e556e667265657a6542616c616e6365436f6e747261637412170a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc44270a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"41d4aa52d964a2155ad8cebca6ddddf6a22b4cc442","receiver_address":"41d376d829440505ea13c9d1c455317d51b62e4ab6"},"type_url":"type.googleapis.com/protocol.UnfreezeBalanceContract"},"type":"UnfreezeBalanceContract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
  base58Addresses:
    '{"visible":true,"txID":"e809d7b787d5d95fb58d4820f45e7f82963ab30ef9d44b952d9ebcd5a7cad185","raw_data_hex":"0a022f662208a024594a1e8b549140e0d18e84a4345a53080d124f0a34747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e576974686472617742616c616e6365436f6e747261637412170a1541d4aa52d964a2155ad8cebca6ddddf6a22b4cc44270a0d5f883a434","raw_data":{"contract":[{"parameter":{"value":{"owner_address":"TVMgJ28Zb7B6iFrBy2YvgoQ1CeTm5u8gXy"},"type_url":"type.googleapis.com/protocol.WithdrawBalanceContract"},"type":"WithdrawBalanceContract"}],"ref_block_bytes":"2f66","ref_block_hash":"a024594a1e8b5491","expiration":1796378700000,"timestamp":1796378340000}}',
} as const;

const convert = (unsignedTransaction: string) =>
  convertTronLedgerTransaction({ network: "tron", unsignedTransaction });

// Expected values follow the backend's legacy `ledgerWalletApiCompatible`
// builders in `tron-native-staking.yield.ts`.
const cases: ReadonlyArray<[string, string, RawTronTransaction]> = [
  [
    "FreezeBalanceV2Contract (ENERGY) as freeze",
    payloads.freezeEnergy,
    {
      family: "tron",
      mode: "freeze",
      amount: "10000000",
      recipient: owner,
      resource: "ENERGY",
      votes: [],
    },
  ],
  [
    "FreezeBalanceV2Contract without resource as BANDWIDTH freeze",
    payloads.freezeBandwidth,
    {
      family: "tron",
      mode: "freeze",
      amount: "5000000",
      recipient: owner,
      resource: "BANDWIDTH",
      votes: [],
    },
  ],
  [
    "UnfreezeBalanceV2Contract as unfreeze",
    payloads.unfreezeEnergy,
    {
      family: "tron",
      mode: "unfreeze",
      amount: "3000000",
      recipient: owner,
      resource: "ENERGY",
      votes: [],
    },
  ],
  [
    "UnfreezeBalanceContract as legacyUnfreeze",
    payloads.legacyUnfreezeBandwidth,
    {
      family: "tron",
      mode: "legacyUnfreeze",
      amount: "0",
      recipient: "",
      resource: "BANDWIDTH",
      votes: [],
    },
  ],
  [
    "VoteWitnessContract as vote with the payload's own votes",
    payloads.vote,
    {
      family: "tron",
      mode: "vote",
      amount: "11",
      recipient: owner,
      votes: [
        { address: sr1, voteCount: 6 },
        { address: sr2, voteCount: 5 },
      ],
    },
  ],
  [
    "WithdrawBalanceContract as claimReward",
    payloads.claim,
    {
      family: "tron",
      mode: "claimReward",
      amount: "0",
      recipient: owner,
      votes: [],
    },
  ],
  [
    "WithdrawExpireUnfreezeContract as withdrawExpireUnfreeze",
    payloads.withdraw,
    {
      family: "tron",
      mode: "withdrawExpireUnfreeze",
      amount: "0",
      recipient: owner,
      votes: [],
    },
  ],
  [
    "UnDelegateResourceContract as unDelegateResource to the receiver",
    payloads.undelegateEnergy,
    {
      family: "tron",
      mode: "unDelegateResource",
      amount: "2000000",
      recipient: receiver,
      resource: "ENERGY",
      votes: [],
    },
  ],
];

describe("convertTronLedgerTransaction", () => {
  it.each(cases)("maps %s", (_name, payload, expected) => {
    expect(convert(payload)).toStrictEqual(Result.succeed(expected));
  });

  it.each(Object.entries(refused))("refuses %s", (_name, payload) => {
    expect(Result.isFailure(convert(payload))).toBe(true);
  });

  it("refuses a payload that is not a TronWeb transaction", () => {
    expect(Result.isFailure(convert("{}"))).toBe(true);
    expect(Result.isFailure(convert("not json"))).toBe(true);
  });
});
