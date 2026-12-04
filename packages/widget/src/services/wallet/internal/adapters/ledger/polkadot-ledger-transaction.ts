import type {
  RawPolkadotTransaction,
  RawTransaction,
} from "@ledgerhq/wallet-api-core";
import { TypeRegistry } from "@polkadot/types";
import type { Call } from "@polkadot/types/interfaces";
import type { Codec } from "@polkadot/types/types";
import { Result, Schema } from "effect";

import { decodeWalletPayload } from "../decode-wallet-payload";
import { substratePayloadCodec } from "../substrate/transaction";
import type { ConvertToLedgerLiveTransaction } from "./ledger-live-conversion";

const SubstratePayloadFromJson = Schema.fromJsonString(substratePayloadCodec);

/**
 * The Yield API's Polkadot payload is a txwrapper signing payload whose call is
 * SCALE-encoded against the runtime metadata it carries. Ledger Live rebuilds
 * the staking call from a mode and its fields, so only the `staking` calls it
 * has a mode for are mapped; anything else is refused. The payload carries no
 * fee, so Ledger Live estimates it.
 *
 * Decoding needs `@polkadot/types`, whose evaluation inflates a large network
 * registry. This module is reached only through a dynamic import, so hosts
 * that never submit a Polkadot transaction never pay for it.
 */
export const convertPolkadotLedgerTransaction: ConvertToLedgerLiveTransaction =
  ({ unsignedTransaction }) =>
    decodeWalletPayload(SubstratePayloadFromJson, unsignedTransaction).pipe(
      Result.flatMap(({ tx, specName }) => {
        // Only Asset Hub Polkadot (`statemint`): staking lives there, the Yield
        // API's `polkadot` network RPCs point at it, and Ledger Live signs with
        // the `assethub_polkadot` account, so a relay-chain call would be
        // rebuilt on Asset Hub.
        if (specName !== "statemint") {
          return Result.fail(`Unsupported Substrate chain: ${specName}`);
        }
        // Ledger Live's Polkadot transaction has no tip field to carry it.
        if (!/^0x0*$/.test(tx.tip)) {
          return Result.fail("Polkadot payload tips the block author");
        }

        return decodeCall(tx.metadataRpc, tx.method).pipe(
          Result.flatMap((call) => toLedgerTransaction(call, tx.address))
        );
      })
    );

const decodeCall = (
  metadataRpc: `0x${string}`,
  method: string
): Result.Result<Call, string> =>
  Result.try({
    try: () => {
      const registry = new TypeRegistry();
      registry.setMetadata(registry.createType("Metadata", metadataRpc));
      return registry.createType("Call", method);
    },
    catch: () => "Invalid Polkadot call",
  }).pipe(
    Result.filterOrFail(
      (call) => call.toHex() === method.toLowerCase(),
      () => "Polkadot call has trailing bytes"
    )
  );

const toLedgerTransaction = (
  call: Call,
  recipient: string
): Result.Result<RawTransaction, string> => {
  if (call.section !== "staking") {
    return Result.fail(
      `Unsupported Polkadot call: ${call.section}.${call.method}`
    );
  }
  const args = Object.fromEntries(call.argsEntries);
  const base = { family: "polkadot", recipient } as const;

  switch (call.method) {
    case "bond": {
      const payee = enumVariant(args.payee);
      // Ledger Live has no field for the Account destination's address.
      return payee === "Staked" ||
        payee === "Stash" ||
        payee === "Controller" ||
        payee === "None"
        ? Result.succeed({
            ...base,
            mode: "bond",
            amount: String(args.value),
            rewardDestination: payee,
          } satisfies RawPolkadotTransaction)
        : Result.fail(`Unsupported Polkadot reward destination: ${payee}`);
    }
    case "bondExtra":
      // Ledger Live bonds extra when the account is already bonded and then
      // ignores the destination; "Stash" only satisfies the schema.
      return Result.succeed({
        ...base,
        mode: "bond",
        amount: String(args.max_additional),
        rewardDestination: "Stash",
      });
    case "unbond":
    case "rebond":
      return Result.succeed({
        ...base,
        mode: call.method,
        amount: String(args.value),
      });
    case "nominate":
      return readValidatorTargets(args.targets).pipe(
        Result.map((validators): RawPolkadotTransaction => ({
          ...base,
          mode: "nominate",
          amount: "0",
          validators,
        }))
      );
    case "chill":
      return Result.succeed({ ...base, mode: "chill", amount: "0" });
    case "withdrawUnbonded":
      // Ledger Live withdraws everything unlocked; the amount is not sent.
      return Result.succeed({
        ...base,
        mode: "withdrawUnbonded",
        amount: "0",
        numOfSlashingSpans: Number(String(args.num_slashing_spans)),
      });
    default:
      return Result.fail(`Unsupported Polkadot call: staking.${call.method}`);
  }
};

/** The variant name of a SCALE enum codec, e.g. `Stash` or `Id`. */
const enumVariant = (codec: Codec | undefined): string | undefined =>
  codec !== undefined && "type" in codec && typeof codec.type === "string"
    ? codec.type
    : undefined;

/** `Vec<MultiAddress>` targets, accepted only as plain account ids. */
const readValidatorTargets = (
  targets: Codec | undefined
): Result.Result<string[], string> => {
  if (!Array.isArray(targets)) {
    return Result.fail("Polkadot nominate has no targets");
  }
  const validators = targets.flatMap((target: Codec) =>
    enumVariant(target) === "Id" && "value" in target
      ? [String(target.value)]
      : []
  );

  return validators.length === targets.length
    ? Result.succeed(validators)
    : Result.fail("Polkadot nominate targets are not account ids");
};
