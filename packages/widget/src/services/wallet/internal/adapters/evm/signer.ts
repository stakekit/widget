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

/** Errors wagmi and viem raise before the wallet is asked, or read in what a node refused. */
const notSentErrors: ReadonlySet<string> = new Set([
  "AccountNotFoundError",
  "ChainMismatchError",
  "ChainNotFoundError",
  "ConnectorChainMismatchError",
  "ConnectorNotConnectedError",
  "ConnectorUnavailableReconnectingError",
  "ExecutionRevertedError",
  "FeeCapTooHighError",
  "FeeCapTooLowError",
  "InsufficientFundsError",
  "IntrinsicGasTooHighError",
  "IntrinsicGasTooLowError",
  "InvalidAddressError",
  "NonceMaxValueError",
  "NonceTooHighError",
  "ProviderNotFoundError",
  "TipAboveFeeCapError",
  "TransactionTypeNotSupportedError",
]);

/**
 * Codes that refuse the request itself: a malformed or unsupported one, one
 * over a limit or behind another still open, an unauthorized account, or a
 * chain the wallet is not on. An internal or a server error (-32603, -32000)
 * tells nothing, nor does a provider that disconnected (4900).
 */
const notSentCodes: ReadonlySet<string> = new Set([
  "-32700",
  "-32600",
  "-32601",
  "-32602",
  "-32002",
  "-32003",
  "-32004",
  "-32005",
  "4100",
  "4200",
  "4901",
  "4902",
]);

/**
 * Words for a balance that can't pay, whatever error they come in, and
 * WalletConnect's for having no session to send a request over.
 */
const notSentMessage =
  /insufficient funds|^No matching key\.|^Please call connect\(\) before/i;

/**
 * Whether the wallet surely sent nothing. A nonce already used is not such a
 * failure: viem reads a node's "already known" as one.
 */
const wasNotSent = (cause: unknown) =>
  someWalletError(
    cause,
    ({ code, message, name }) =>
      (name !== undefined && notSentErrors.has(name)) ||
      (code !== undefined && notSentCodes.has(String(code))) ||
      (message !== undefined && notSentMessage.test(message))
  );

/**
 * What became of a send that failed. Unless the user refused it or it surely
 * never left, the wallet may have sent it, so it is not asked again.
 */
const sendFailure = (error: WalletBroadcastError) => {
  const failure = signingFailure("transaction")(error);
  return failure === error && !wasNotSent(error.cause)
    ? new WalletOutcomeUnknownError({ cause: error.cause })
    : failure;
};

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
            error._tag === "WalletOutcomeUnknownError"
              ? error
              : sendFailure(error)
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
