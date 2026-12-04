import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { describe, expect, it } from "@effect/vitest";
import type { RawPolkadotTransaction } from "@ledgerhq/wallet-api-core";
import { Result } from "effect";

import { convertPolkadotLedgerTransaction } from "../../../src/services/wallet/internal/adapters/ledger/polkadot-ledger-transaction";

// Polkadot Asset Hub (`statemint`, spec 2006000) runtime metadata from
// `state_getMetadata` on wss://polkadot-asset-hub-rpc.polkadot.io, the
// `metadataRpc` every txwrapper payload embeds; gzipped SCALE bytes. Staking
// lives on Asset Hub, which the Yield API's `polkadot` network RPCs point at.
const metadataRpc = `0x${gunzipSync(
  readFileSync(
    new URL(
      "../../fixtures/asset-hub-polkadot-metadata.scale.gz",
      import.meta.url
    )
  )
).toString("hex")}` as const;

const stash = "1PNtGSJ2VC7gGhEPqTbtj9mBEUcwM3SDL71WSqtRzSVxDkG";
const validatorA = "1mkmXsb3yPEMYPTnfvCnTJXMTxEsh5sRfD21tgmryszueHv";
const validatorB = "12A8eoJt5TaM2p5hBWNogBTHXhRrp38JdzK2XLXfHyKVrjp4";

// Built with `@substrate/txwrapper-substrate` 7.5 `methods.staking.*` and
// `enrichUnsignedTransaction` against Asset Hub as `substrate-validator-staking`
// does, for stash 1PNtG…DkG at nonce 7. Asset Hub's Staking pallet is index 89
// (0x59) and NominationPools 80 (0x50); only the call differs between payloads.
const callData = {
  // bond(2.5 DOT, Stash)
  bondStash: "0x59000700ba1dd20501",
  // bond(2.5 DOT, Staked)
  bondStaked: "0x59000700ba1dd20500",
  // bond(2.5 DOT, Account(validatorA))
  bondAccount:
    "0x59000700ba1dd205032222222222222222222222222222222222222222222222222222222222222222",
  // bondExtra(3 DOT)
  bondExtra: "0x59010700ac23fc06",
  // unbond(1.2 DOT)
  unbond: "0x590207007841cb02",
  // nominate([validatorA, validatorB])
  nominate:
    "0x590508002222222222222222222222222222222222222222222222222222222222222222003333333333333333333333333333333333333333333333333333333333333333",
  // chill()
  chill: "0x5906",
  // rebond(0.5 DOT)
  rebond: "0x59130700f2052a01",
  // withdrawUnbonded(2)
  withdrawUnbonded: "0x590302000000",
  // nominationPools.unbond(stash, 1000)
  poolUnbond:
    "0x5003001111111111111111111111111111111111111111111111111111111111111111a10f",
} as const;

const payload = (
  method: string,
  specName = "statemint",
  tip = "0x00000000000000000000000000000000"
) =>
  JSON.stringify({
    tx: {
      address: stash,
      blockHash:
        "0x45264c58386719a5d83a14e14bbc607abe688b001a31ab747ba7e928a6202c7c",
      blockNumber: "0x016db932",
      era: "0x2503",
      genesisHash:
        "0x68d56f15f85d3136970ec16946040bc1752654e906147f7e43e9d539d7c3de2f",
      metadataRpc,
      method,
      nonce: "0x00000007",
      signedExtensions: [
        "AuthorizeCall",
        "CheckNonZeroSender",
        "CheckSpecVersion",
        "CheckTxVersion",
        "CheckGenesis",
        "CheckMortality",
        "CheckNonce",
        "CheckWeight",
        "ChargeAssetTxPayment",
        "PrevalidateAttests",
        "CheckMetadataHash",
        "EthSetOrigin",
        "StorageWeightReclaim",
      ],
      specVersion: "0x001e9bf0",
      tip,
      transactionVersion: "0x0000000f",
      version: 4,
    },
    specName,
    specVersion: 2006000,
    metadataRpc,
  });

const convert = (unsignedTransaction: string) =>
  convertPolkadotLedgerTransaction({
    network: "polkadot",
    unsignedTransaction,
  });

describe("convertPolkadotLedgerTransaction", () => {
  it.each([
    [
      "a first bond paying rewards to the stash",
      callData.bondStash,
      { mode: "bond", amount: "25000000000", rewardDestination: "Stash" },
    ],
    [
      "a first bond restaking rewards",
      callData.bondStaked,
      { mode: "bond", amount: "25000000000", rewardDestination: "Staked" },
    ],
    [
      "bondExtra as a bond",
      callData.bondExtra,
      { mode: "bond", amount: "30000000000", rewardDestination: "Stash" },
    ],
    ["unbond", callData.unbond, { mode: "unbond", amount: "12000000000" }],
    [
      "nominate",
      callData.nominate,
      { mode: "nominate", amount: "0", validators: [validatorA, validatorB] },
    ],
    ["chill", callData.chill, { mode: "chill", amount: "0" }],
    ["rebond", callData.rebond, { mode: "rebond", amount: "5000000000" }],
    [
      "withdrawUnbonded with its slashing spans",
      callData.withdrawUnbonded,
      { mode: "withdrawUnbonded", amount: "0", numOfSlashingSpans: 2 },
    ],
  ] as const)("maps %s", (_, method, fields) => {
    expect(convert(payload(method))).toEqual(
      Result.succeed({
        family: "polkadot",
        recipient: stash,
        ...fields,
      } as RawPolkadotTransaction)
    );
  });

  it("accepts a zero tip", () => {
    expect(
      Result.isSuccess(convert(payload(callData.chill, "statemint", "0x00")))
    ).toBe(true);
  });

  it.each([
    ["a nomination pool call", payload(callData.poolUnbond)],
    ["a bond paying rewards to another account", payload(callData.bondAccount)],
    ["Kusama Asset Hub's payload", payload(callData.chill, "statemine")],
    // Ledger Live signs with the Asset Hub account (`assethub_polkadot`).
    ["a relay-chain payload", payload(callData.chill, "polkadot")],
    [
      // Ledger Live's Polkadot transaction has no tip field to carry it.
      "a payload tipping the block author",
      payload(
        callData.chill,
        "statemint",
        "0x00000000000000000000000000989680"
      ),
    ],
    ["a payload that is not JSON", "0x0706"],
  ])("refuses %s", (_, unsignedTransaction) => {
    expect(Result.isFailure(convert(unsignedTransaction))).toBe(true);
  });
});
