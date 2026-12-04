import type { RawTronTransaction } from "@ledgerhq/wallet-api-core";
import { Result, Schema } from "effect";
import { hexToBytes } from "viem";

import { decodeWalletPayload } from "../decode-wallet-payload";
import { unsignedTronTransactionCodec } from "../tron/transaction";
import { encodeBase58Check } from "./base58check";
import type { ConvertToLedgerLiveTransaction } from "./ledger-live-conversion";

/** A TronWeb (`visible: false`) address: `41` followed by the 20-byte account id. */
const TronHexAddress = Schema.String.check(
  Schema.isPattern(/^41[0-9a-f]{40}$/u)
);

const Sun = Schema.Int.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER)
);

/** Protobuf JSON omits the default `BANDWIDTH`. */
const Resource = Schema.optionalKey(Schema.Literals(["BANDWIDTH", "ENERGY"]));

const contractCase = <
  const Type extends string,
  const Fields extends Schema.Struct.Fields,
>(
  type: Type,
  fields: Fields
) =>
  Schema.Struct({
    type: Schema.Literal(type),
    parameter: Schema.Struct({
      type_url: Schema.Literal(`type.googleapis.com/protocol.${type}`),
      value: Schema.Struct({ owner_address: TronHexAddress, ...fields }),
    }),
  });

const TronContract = Schema.Union([
  contractCase("FreezeBalanceV2Contract", {
    frozen_balance: Sun,
    resource: Resource,
  }),
  contractCase("UnfreezeBalanceV2Contract", {
    unfreeze_balance: Sun,
    resource: Resource,
  }),
  contractCase("UnfreezeBalanceContract", { resource: Resource }),
  contractCase("VoteWitnessContract", {
    votes: Schema.NonEmptyArray(
      Schema.Struct({ vote_address: TronHexAddress, vote_count: Sun })
    ),
  }),
  contractCase("WithdrawBalanceContract", {}),
  contractCase("WithdrawExpireUnfreezeContract", {}),
  contractCase("UnDelegateResourceContract", {
    receiver_address: TronHexAddress,
    balance: Sun,
    resource: Resource,
  }),
]);
type TronContract = typeof TronContract.Type;

const TronPayload = Schema.fromJsonString(unsignedTronTransactionCodec);

/**
 * Maps the one system contract of a TronWeb transaction onto the Ledger Live
 * Tron mode that rebuilds it. Ledger Live builds its own transaction from these
 * fields, so anything it could not reproduce is refused: other contracts,
 * several contracts, a memo, or contract fields the mode cannot carry
 * (e.g. a legacy unfreeze for another receiver).
 */
export const convertTronLedgerTransaction: ConvertToLedgerLiveTransaction = ({
  unsignedTransaction,
}) =>
  decodeWalletPayload(TronPayload, unsignedTransaction).pipe(
    Result.flatMap(({ raw_data }) => {
      if (raw_data.data !== undefined) {
        return Result.fail("Tron transactions with a memo are not supported");
      }
      if (raw_data.contract.length !== 1) {
        return Result.fail("Tron transaction must hold exactly one contract");
      }
      const contractType = raw_data.contract[0]?.type;

      return Schema.decodeUnknownResult(TronContract, {
        onExcessProperty: "error",
      })(raw_data.contract[0]).pipe(
        Result.mapError(
          () =>
            `Unsupported Tron contract: ${typeof contractType === "string" ? contractType : "unknown"}`
        )
      );
    }),
    Result.map(toLedgerTronTransaction)
  );

const toLedgerTronTransaction = ({
  type,
  parameter,
}: TronContract): RawTronTransaction => {
  const owner = toBase58Address(parameter.value.owner_address);

  switch (type) {
    case "FreezeBalanceV2Contract":
      return {
        family: "tron",
        mode: "freeze",
        amount: String(parameter.value.frozen_balance),
        recipient: owner,
        resource: parameter.value.resource ?? "BANDWIDTH",
        votes: [],
      };
    case "UnfreezeBalanceV2Contract":
      return {
        family: "tron",
        mode: "unfreeze",
        amount: String(parameter.value.unfreeze_balance),
        recipient: owner,
        resource: parameter.value.resource ?? "BANDWIDTH",
        votes: [],
      };
    case "UnfreezeBalanceContract":
      return {
        family: "tron",
        mode: "legacyUnfreeze",
        amount: "0",
        recipient: "",
        resource: parameter.value.resource ?? "BANDWIDTH",
        votes: [],
      };
    case "VoteWitnessContract":
      return {
        family: "tron",
        mode: "vote",
        amount: String(
          parameter.value.votes.reduce(
            (total, vote) => total + vote.vote_count,
            0
          )
        ),
        recipient: owner,
        votes: parameter.value.votes.map((vote) => ({
          address: toBase58Address(vote.vote_address),
          voteCount: vote.vote_count,
        })),
      };
    case "WithdrawBalanceContract":
      return {
        family: "tron",
        mode: "claimReward",
        amount: "0",
        recipient: owner,
        votes: [],
      };
    case "WithdrawExpireUnfreezeContract":
      return {
        family: "tron",
        mode: "withdrawExpireUnfreeze",
        amount: "0",
        recipient: owner,
        votes: [],
      };
    case "UnDelegateResourceContract":
      return {
        family: "tron",
        mode: "unDelegateResource",
        amount: String(parameter.value.balance),
        recipient: toBase58Address(parameter.value.receiver_address),
        resource: parameter.value.resource ?? "BANDWIDTH",
        votes: [],
      };
  }
};

const toBase58Address = (hexAddress: string): string =>
  encodeBase58Check(hexToBytes(`0x${hexAddress}`));
