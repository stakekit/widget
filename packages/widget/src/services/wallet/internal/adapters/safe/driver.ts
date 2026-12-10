import type { Connector } from "@wagmi/core";
import { Data, Effect, Schedule, type Schema } from "effect";
import type { Address, Hex } from "viem";

import {
  WalletBroadcastError,
  WalletCapabilityUnavailableError,
  WalletDecodeError,
} from "../../../wallet-errors.ts";
import {
  decodeWalletBroadcastResult,
  type WalletBroadcastResult,
} from "../../../wallet-transactions.ts";
import {
  decodeAndPrepareBorrowEvmTransaction,
  decodeAndPrepareEvmTransaction,
} from "../evm/transaction.ts";
import { isSafeConnector } from "./safe-connector-meta.ts";

class SafeConfirmationPendingError extends Data.TaggedError(
  "SafeConfirmationPendingError"
)<{
  readonly safeTxHash: string;
}> {}

export const makeSafeWalletDriver = ({
  confirmationRetries = 120,
  confirmationSchedule = Schedule.spaced("7 seconds"),
  connector,
}: {
  readonly confirmationRetries?: number;
  readonly confirmationSchedule?: ReturnType<typeof Schedule.spaced>;
  readonly connector: Connector;
}) => ({
  signTransaction: ({
    address,
    family,
    tx,
  }: {
    readonly address: Address;
    readonly family: "borrow" | "yield";
    readonly tx: string;
  }): Effect.Effect<
    WalletBroadcastResult,
    WalletBroadcastError | WalletCapabilityUnavailableError | WalletDecodeError
  > =>
    Effect.gen(function* () {
      if (!isSafeConnector(connector)) {
        return yield* new WalletCapabilityUnavailableError({
          capability: "transaction",
          connectorId: connector.id,
        });
      }

      const decode: Effect.Effect<
        {
          readonly data: Hex;
          readonly to: Address;
          readonly value?: Hex | undefined;
        },
        Schema.SchemaError
      > =
        family === "borrow"
          ? decodeAndPrepareBorrowEvmTransaction({ address, tx })
          : decodeAndPrepareEvmTransaction({ address, tx });
      const decodedTx = yield* decode.pipe(
        Effect.mapError((cause) => new WalletDecodeError({ cause }))
      );
      const response = yield* connector
        .sendTransactions({
          txs: [
            {
              data: decodedTx.data,
              to: decodedTx.to,
              value: decodedTx.value ?? "0",
            },
          ],
        })
        .pipe(
          Effect.mapError(
            (cause) => new WalletBroadcastError({ cause, customMessage: null })
          )
        );
      const signedTx = yield* Effect.gen(function* () {
        const status = yield* connector
          .getTxStatus(response.safeTxHash)
          .pipe(
            Effect.mapError(
              (cause) =>
                new WalletBroadcastError({ cause, customMessage: null })
            )
          );

        if (status.txHash && status.txStatus === connector.txStatus.SUCCESS) {
          return status.txHash;
        }

        if (
          status.txStatus === connector.txStatus.FAILED ||
          status.txStatus === connector.txStatus.CANCELLED
        ) {
          return yield* new WalletBroadcastError({
            cause: status,
            customMessage: null,
          });
        }

        return yield* new SafeConfirmationPendingError({
          safeTxHash: response.safeTxHash,
        });
      }).pipe(
        Effect.retry({
          schedule: confirmationSchedule,
          times: confirmationRetries,
          while: (error) => error._tag === "SafeConfirmationPendingError",
        }),
        Effect.mapError((error) =>
          error._tag === "SafeConfirmationPendingError"
            ? new WalletBroadcastError({ cause: error, customMessage: null })
            : error
        )
      );

      return yield* decodeWalletBroadcastResult(signedTx);
    }),
});
