import { Effect } from "effect";

import { isWalletRejection } from "../../../wallet-cancellation.ts";
import {
  type WalletBroadcastError,
  WalletDecodeError,
  WalletRequestCancelledError,
  type WalletSigningError,
} from "../../../wallet-errors.ts";
import type { WalletEvmTransactionInput } from "../../../wallet-transactions.ts";
import type { WagmiActions } from "../../runtime/wagmi-actions.ts";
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

const declined =
  (operation: WalletRequestCancelledError["operation"]) =>
  <Failure extends WalletBroadcastError | WalletSigningError>(
    error: Failure
  ): Failure | WalletRequestCancelledError =>
    isWalletRejection(asEvmRejection(error.cause))
      ? new WalletRequestCancelledError({ operation })
      : error;

/** Signs through wagmi's current connection, for any EVM connector. */
export const makeWagmiSigner = (
  actions: Pick<
    WagmiActions,
    "sendEvmTransaction" | "signMessage" | "signTypedData"
  >
): WalletSigner => {
  const signTypedData: NonNullable<
    WalletSigner["signPermit"] & WalletSigner["signTypedData"]
  > = ({ typedData }) =>
    actions
      .signTypedData(typedData)
      .pipe(Effect.mapError(declined("typed-data")));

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
        .pipe(Effect.mapError(declined("transaction")));
    }),
    signMessage: ({ message }) =>
      actions
        .signMessage({ message })
        .pipe(Effect.mapError(declined("message"))),
    signTypedData,
    signPermit: signTypedData,
  };
};
