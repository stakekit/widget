import {
  type GatewayTransactionDetails,
  type SendTransactionsResponse,
  TransactionStatus,
} from "@safe-global/safe-apps-sdk";
import { Data, Effect, identity, Schedule, type Schema } from "effect";
import type { Address, Hex } from "viem";
import { createWalletClient, custom } from "viem";

import type { WalletScopeOwner } from "../../../../../domain/wallet/wallet-scope.ts";
import {
  WalletBroadcastError,
  WalletDecodeError,
  WalletSigningError,
} from "../../../wallet-errors.ts";
import { decodeWalletSignature } from "../../../wallet-transactions.ts";
import {
  decodeAndPrepareBorrowEvmTransaction,
  decodeAndPrepareEvmTransaction,
  requireEvmAccount,
} from "../evm/transaction.ts";
import {
  broadcastResult,
  requestWallet,
  signFailure,
} from "../transaction-signing.ts";
import { asWalletRejection } from "../wallet-decline.ts";
import type { WalletSigner } from "../wallet-signer.ts";

/** What the Safe app's frame answers when the user closes its dialog. */
const asSafeRejection = asWalletRejection(
  ({ message }) => message === "Transaction was rejected"
);

class SafeConfirmationPendingError extends Data.TaggedError(
  "SafeConfirmationPendingError"
)<{
  readonly safeTxHash: string;
}> {}

/** What the signer calls on the Safe Apps SDK's `txs`. */
export type SafeTransactions = {
  readonly getBySafeTxHash: (
    safeTxHash: string
  ) => Promise<Pick<GatewayTransactionDetails, "txHash" | "txStatus">>;
  readonly send: (input: {
    txs: Array<{ data: string; to: string; value: string }>;
  }) => Promise<SendTransactionsResponse>;
};

export const makeSafeSigner = ({
  confirmationRetries = 120,
  confirmationSchedule = Schedule.spaced("7 seconds"),
  getProvider,
  transactions,
}: {
  readonly confirmationRetries?: number;
  readonly confirmationSchedule?: ReturnType<typeof Schedule.spaced>;
  /** The Safe's EIP-1193 provider, for messages and typed data. */
  readonly getProvider: () => Promise<Parameters<typeof custom>[0]>;
  readonly transactions: SafeTransactions;
}): WalletSigner => {
  /** Waits until the Safe's owners approve and execute the proposal. */
  const confirmed = (safeTxHash: string) =>
    Effect.gen(function* () {
      const status = yield* requestWallet(
        "safe-transaction-status",
        () => transactions.getBySafeTxHash(safeTxHash),
        identity
      );

      if (status.txHash && status.txStatus === TransactionStatus.SUCCESS) {
        return status.txHash;
      }

      if (
        status.txStatus === TransactionStatus.FAILED ||
        status.txStatus === TransactionStatus.CANCELLED
      ) {
        return yield* new WalletBroadcastError({
          cause: status,
          customMessage: null,
        });
      }

      return yield* new SafeConfirmationPendingError({ safeTxHash });
    }).pipe(
      Effect.retry({
        schedule: confirmationSchedule,
        times: confirmationRetries,
        while: (error) => error instanceof SafeConfirmationPendingError,
      })
    );

  const sign = (
    operation: "message" | "typed-data",
    owner: WalletScopeOwner,
    request: (
      client: ReturnType<typeof createWalletClient>,
      account: Address
    ) => Promise<unknown>
  ) =>
    requireEvmAccount(owner.address).pipe(
      Effect.flatMap((account) =>
        requestWallet(
          `safe-${operation}`,
          () =>
            getProvider().then((provider) =>
              request(
                createWalletClient({ transport: custom(provider) }),
                account
              )
            ),
          asSafeRejection
        ).pipe(
          Effect.mapError(
            signFailure(
              operation,
              (cause) => new WalletSigningError({ cause, operation })
            )
          )
        )
      ),
      Effect.flatMap((signature) => decodeWalletSignature(signature, operation))
    );
  const signTypedData: NonNullable<
    WalletSigner["signPermit"] & WalletSigner["signTypedData"]
  > = ({ owner, typedData }) =>
    sign("typed-data", owner, (client, account) =>
      client.signTypedData({ ...typedData, account })
    );

  return {
    signTransaction: Effect.fn("signSafeTransaction")(function* ({
      family,
      owner,
      tx,
    }) {
      const address = yield* requireEvmAccount(owner.address);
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
      const { data, to, value } = yield* decode.pipe(
        Effect.mapError((cause) => new WalletDecodeError({ cause }))
      );

      return yield* broadcastResult(
        requestWallet(
          "safe-send-transactions",
          () => transactions.send({ txs: [{ data, to, value: value ?? "0" }] }),
          asSafeRejection
        ).pipe(Effect.flatMap(({ safeTxHash }) => confirmed(safeTxHash)))
      );
    }),
    signMessage: ({ message, owner }) =>
      sign("message", owner, (client, account) =>
        client.signMessage({ account, message })
      ),
    signTypedData,
    signPermit: signTypedData,
  };
};
