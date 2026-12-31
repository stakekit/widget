import type { Account } from "@ledgerhq/wallet-api-client";
import {
  deserializeTransaction,
  RpcError,
  RpcErrorCode,
  ServerError,
  type WalletAPIClient,
} from "@ledgerhq/wallet-api-client";
import { Effect, Schema } from "effect";

import { WalletAddress } from "../../../../../domain/identity/identifiers.ts";
import {
  type WalletScopeOwner,
  sameWalletScopeOwner,
} from "../../../../../domain/wallet/wallet-scope.ts";
import {
  isWalletRejection,
  someWalletError,
} from "../../../wallet-cancellation.ts";
import {
  WalletDecodeError,
  type WalletIntegrationError,
  WalletOutcomeUnknownError,
  WalletOwnerMismatchError,
} from "../../../wallet-errors.ts";
import {
  broadcastResult,
  requestWallet,
  transactionUnavailable,
} from "../transaction-signing.ts";
import { asWalletRejection } from "../wallet-decline.ts";
import type { WalletSigner } from "../wallet-signer.ts";
import { configMeta } from "./ledger-live-connector-meta.ts";
import type { PrepareLedgerLiveTransaction } from "./prepare-ledger-live-transaction.ts";

/** Ledger Live's errors for a refusal on the device and a closed dialog. */
export const asLedgerRejection = asWalletRejection(
  ({ message, name }) =>
    name === "UserRefusedOnDevice" ||
    name === "TransactionRefusedOnDevice" ||
    message === "Signature interrupted by user" ||
    message === "Canceled by user"
);

/**
 * Ledger Live's errors for a device that could not sign and for a transaction
 * it did not hand to one. `InvalidTransactionError` and `SequenceNumberError`
 * are not among them: a broadcast can fail with those.
 */
const notSentErrors: ReadonlySet<string> = new Set([
  "CantOpenDevice",
  "CurrencyNotSupported",
  "DeviceHalted",
  "DisconnectedDevice",
  "DisconnectedDeviceDuringOperation",
  "EthAppPleaseEnableContractData",
  "EthAppTransactionSigningFailed",
  "FeeNotLoaded",
  "FirmwareOrAppUpdateRequired",
  "LockedDeviceError",
  "NotEnoughBalance",
  "NotEnoughBalanceFees",
  "NotEnoughBalanceInParentAccount",
  "NotEnoughGas",
  "NotEnoughSpendableBalance",
  "SolAppPleaseEnableContractData",
  "TransportError",
  "TransportStatusError",
  "UpdateYourApp",
  "WrongDeviceForAccount",
]);

/** How Ledger Live words a request it drops without a broadcast. */
const notSentMessage =
  /^(?:Account|Transaction) required$|^accountId .+ unknown$|^Account and transaction must be from the same family/;

/**
 * The Wallet API's codes for a request it refuses to handle. The one for
 * invalid parameters tells nothing: its server gives it to every value it
 * can't read, also one that a broadcast answered.
 */
const notSentCodes: ReadonlySet<number | string> = new Set<number | string>([
  RpcErrorCode.METHOD_NOT_FOUND,
  "ACCOUNT_NOT_FOUND",
  "CURRENCY_NOT_FOUND",
  "NOT_IMPLEMENTED_BY_WALLET",
  "PERMISSION_DENIED",
]);

/** Whether Ledger Live surely broadcast nothing. */
const wasNotSent = (cause: unknown) =>
  cause instanceof ServerError || cause instanceof RpcError
    ? notSentCodes.has(cause.getCode())
    : someWalletError(
        cause,
        ({ message, name }) =>
          (name !== undefined && notSentErrors.has(name)) ||
          (message !== undefined && notSentMessage.test(message))
      );

/**
 * Ledger Live signs and broadcasts in one request. Unless the user refused it
 * or it surely failed before the broadcast, the transaction may be sent, so it
 * is not asked again.
 */
const sendFailure = (error: WalletIntegrationError) =>
  isWalletRejection(error.cause) || wasNotSent(error.cause)
    ? error
    : new WalletOutcomeUnknownError({ cause: error.cause });

/** The account selected in the connector, and the Network it is used on. */
export type LedgerSelection = Readonly<{
  account: Pick<Account, "address" | "id" | "parentAccountId">;
  network: WalletScopeOwner["network"];
}>;

/**
 * Signs with the account selected when the command starts. Wallet State can
 * lag behind a switch, so it must still be the command's owner.
 */
export const makeLedgerSigner = ({
  prepareTransaction,
  selection,
  walletApiClient,
}: {
  readonly prepareTransaction: PrepareLedgerLiveTransaction;
  readonly selection: () => LedgerSelection | undefined;
  readonly walletApiClient: Pick<WalletAPIClient, "transaction">;
}): WalletSigner => ({
  signTransaction: Effect.fn("signLedgerTransaction")(function* ({
    owner,
    ...input
  }) {
    const selected = selection();
    if (!selected) return yield* transactionUnavailable(configMeta.id);
    const { account, network } = selected;
    const address = Schema.decodeSync(WalletAddress)(account.address);
    if (!sameWalletScopeOwner({ address, network }, owner)) {
      return yield* new WalletOwnerMismatchError({
        operation: "transaction",
        reason:
          network === owner.network ? "account-changed" : "network-changed",
      });
    }

    const prepared = yield* prepareTransaction({
      family: input.family,
      network: input.network,
      tx: input.tx,
      ...(input.family === "yield" ? { txMeta: input.txMeta } : {}),
    }).pipe(Effect.mapError((cause) => new WalletDecodeError({ cause })));
    const transaction = yield* Effect.try({
      try: () => deserializeTransaction(prepared),
      catch: (cause) => new WalletDecodeError({ cause }),
    });

    return yield* broadcastResult(
      requestWallet(
        "ledger-sign-and-broadcast",
        () =>
          walletApiClient.transaction.signAndBroadcast(
            // Token accounts sign through the account that holds them.
            account.parentAccountId ?? account.id,
            transaction,
            input.ledgerHwAppId ? { hwAppId: input.ledgerHwAppId } : undefined
          ),
        asLedgerRejection
      ).pipe(Effect.mapError(sendFailure))
    );
  }),
});
