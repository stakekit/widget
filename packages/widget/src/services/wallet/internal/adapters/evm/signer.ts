import { Effect } from "effect";

import {
  isWalletRejection,
  someWalletError,
} from "../../../wallet-cancellation.ts";
import {
  type WalletBroadcastError,
  WalletDecodeError,
  WalletOutcomeUnknownError,
  WalletOwnerMismatchError,
  WalletRequestCancelledError,
  type WalletSigningError,
} from "../../../wallet-errors.ts";
import type { WalletEvmTransactionInput } from "../../../wallet-transactions.ts";
import type { WagmiActions } from "../../runtime/wagmi-actions.ts";
import { isExpiredWalletConnectRequest } from "../transaction-signing.ts";
import type { WalletSigner } from "../wallet-signer.ts";
import { asEvmRejection } from "./decline.ts";
import {
  decodeUnsignedEvmTransactionJson,
  requireEvmAccount,
  type unsignedEVMTransactionCodec,
} from "./transaction.ts";

const prepareEvmTransaction = (
  decodedTx: typeof unsignedEVMTransactionCodec.Type
): WalletEvmTransactionInput => {
  const transaction = {
    chainId: decodedTx.chainId,
    data: decodedTx.data,
    gas: decodedTx.gasLimit,
    to: decodedTx.to,
    ...(decodedTx.value === undefined ? {} : { value: decodedTx.value }),
  };

  return decodedTx.maxFeePerGas !== undefined
    ? {
        ...transaction,
        maxFeePerGas: decodedTx.maxFeePerGas,
        ...(decodedTx.maxPriorityFeePerGas === undefined
          ? {}
          : { maxPriorityFeePerGas: decodedTx.maxPriorityFeePerGas }),
        type: "eip1559" as const,
      }
    : {
        ...transaction,
        ...(decodedTx.gasPrice === undefined
          ? {}
          : { gasPrice: decodedTx.gasPrice }),
        type: "legacy" as const,
      };
};

export const decodeEvmTransaction = (
  tx: string
): Effect.Effect<WalletEvmTransactionInput, WalletDecodeError> =>
  decodeUnsignedEvmTransactionJson(tx).pipe(
    Effect.mapBoth({
      onFailure: (cause) => new WalletDecodeError({ cause }),
      onSuccess: prepareEvmTransaction,
    })
  );

/**
 * Borrow omits the quoted gas limit so the wallet estimates it at signing
 * time: the API quotes every step before earlier steps land, so its limit can
 * fall short once approvals and supplies change the position.
 */
export const decodeBorrowEvmTransaction = (tx: string) =>
  decodeEvmTransaction(tx).pipe(
    Effect.map(({ gas: _quotedGas, ...input }) => input)
  );

/** Wagmi's refusal to sign for an account its connection no longer has. */
const isAccountGone = (cause: unknown) =>
  someWalletError(
    cause,
    ({ name }) => name === "ConnectorAccountNotFoundError"
  );

const signingFailure =
  (operation: WalletRequestCancelledError["operation"]) =>
  <Failure extends WalletBroadcastError | WalletSigningError>(
    error: Failure
  ): Failure | WalletOwnerMismatchError | WalletRequestCancelledError => {
    if (isWalletRejection(asEvmRejection(error.cause))) {
      return new WalletRequestCancelledError({ operation });
    }
    return isAccountGone(error.cause)
      ? new WalletOwnerMismatchError({ operation, reason: "account-changed" })
      : error;
  };

/**
 * Signs through wagmi's current connection, for any EVM connector. Naming the
 * owner's account makes wagmi refuse a connection that has moved on.
 */
export const makeWagmiSigner = (
  actions: Pick<
    WagmiActions,
    "sendEvmTransaction" | "signMessage" | "signTypedData"
  >
): WalletSigner => {
  const signTypedData: NonNullable<
    WalletSigner["signPermit"] & WalletSigner["signTypedData"]
  > = ({ owner, typedData }) =>
    requireEvmAccount(owner.address).pipe(
      Effect.flatMap((account) =>
        actions
          .signTypedData({ ...typedData, account })
          .pipe(Effect.mapError(signingFailure("typed-data")))
      )
    );

  return {
    signTransaction: Effect.fn("signEvmTransaction")(function* ({
      family,
      owner,
      tx,
    }) {
      const account = yield* requireEvmAccount(owner.address);
      const input = yield* family === "borrow"
        ? decodeBorrowEvmTransaction(tx)
        : decodeEvmTransaction(tx);
      return yield* actions
        .sendEvmTransaction({ ...input, account })
        .pipe(
          Effect.mapError((error) =>
            isExpiredWalletConnectRequest(error.cause)
              ? new WalletOutcomeUnknownError({ cause: error.cause })
              : signingFailure("transaction")(error)
          )
        );
    }),
    signMessage: ({ message, owner }) =>
      requireEvmAccount(owner.address).pipe(
        Effect.flatMap((account) =>
          actions
            .signMessage({ account, message })
            .pipe(Effect.mapError(signingFailure("message")))
        )
      ),
    signTypedData,
    signPermit: signTypedData,
  };
};
