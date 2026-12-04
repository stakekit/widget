import { Effect, Match } from "effect";
import type { Connector } from "wagmi";

import type { WalletSwitchAccountInput } from "../../../wallet-commands";
import {
  WalletBlindSigningDisabledError,
  WalletBroadcastError,
  WalletCapabilityUnavailableError,
  WalletDecodeError,
  WalletSwitchError,
  WalletTransactionUnsupportedError,
} from "../../../wallet-errors";
import {
  decodeWalletBroadcastResult,
  type WalletSignTransactionInput,
} from "../../../wallet-transactions";
import {
  isLedgerLiveConnector,
  type ExtraProps as LedgerConnectorExtraProps,
} from "./ledger-live-connector-meta";

const requireLedgerConnector = (
  connector: Connector
): Effect.Effect<
  Connector & LedgerConnectorExtraProps,
  WalletCapabilityUnavailableError
> =>
  isLedgerLiveConnector(connector)
    ? Effect.succeed(connector)
    : Effect.fail(
        new WalletCapabilityUnavailableError({
          capability: "transaction",
          connectorId: connector.id,
        })
      );

/**
 * The device app each Ledger Live error names when it refuses a transaction
 * that needs blind signing (contract data) while that setting is off. Ledger
 * Live forwards the error's `name` and `message` through the Wallet API
 * unchanged.
 */
const blindSigningDisabledApps: Readonly<Record<string, string>> = {
  CeloAppPleaseEnableContractData: "Celo",
  EthAppPleaseEnableContractData: "Ethereum",
  SolAppPleaseEnableContractData: "Solana",
};

/**
 * Ledger Live 4.24's Solana signer (`hw-app-solana` `throwOnFailure`) throws a
 * plain `Error` with this message for BLIND_SIGNATURE_REQUIRED.
 */
const legacySolanaBlindSigningMessage =
  "Missing a parameter. Try enabling blind signature in the app";

/** The device app whose blind signing setting refused the transaction. */
const getBlindSigningDisabledApp = (cause: unknown): string | undefined => {
  if (!(cause instanceof Error)) return undefined;
  if (cause.message === legacySolanaBlindSigningMessage) return "Solana";
  return blindSigningDisabledApps[cause.name];
};

const signAndBroadcastError = (cause: unknown) => {
  const app = getBlindSigningDisabledApp(cause);
  return app === undefined
    ? new WalletBroadcastError({ cause, customMessage: null })
    : new WalletBlindSigningDisabledError({ app, cause });
};

export const makeLedgerWalletDriver = ({
  connector,
  currentAccountId,
}: {
  readonly connector: Connector;
  readonly currentAccountId: string | undefined;
}) => ({
  signTransaction: (input: WalletSignTransactionInput) =>
    Effect.gen(function* () {
      const ledgerConnector = yield* requireLedgerConnector(connector);
      if (!currentAccountId) {
        return yield* new WalletCapabilityUnavailableError({
          capability: "transaction",
          connectorId: connector.id,
        });
      }

      const prepared = yield* ledgerConnector
        .prepareTransaction({
          family: input.family,
          network: input.network,
          tx: input.tx,
        })
        .pipe(
          Effect.mapError((cause) =>
            Match.valueTags(cause, {
              LedgerLiveConverterLoadError: () =>
                new WalletDecodeError({ cause }),
              LedgerLiveTransactionRefusedError: () =>
                new WalletTransactionUnsupportedError({ cause }),
            })
          )
        );
      const deserializedTransaction = yield* Effect.try({
        try: () => ledgerConnector.deserializeTransaction(prepared),
        catch: (cause) => new WalletDecodeError({ cause }),
      });
      // The Ledger app or plugin a Yield transaction signs with, if it has one.
      const hwAppId =
        input.family === "yield"
          ? yield* Effect.tryPromise({
              try: () =>
                import("./ledger-hw-app-ids").then(({ getLedgerHwAppId }) =>
                  getLedgerHwAppId(input.txMeta.yieldId)
                ),
              catch: (cause) => new WalletDecodeError({ cause }),
            })
          : undefined;
      const signedTx = yield* Effect.tryPromise({
        try: () =>
          ledgerConnector.walletApiClient.transaction.signAndBroadcast(
            currentAccountId,
            deserializedTransaction,
            hwAppId === undefined ? undefined : { hwAppId }
          ),
        catch: signAndBroadcastError,
      });

      return yield* decodeWalletBroadcastResult(signedTx);
    }),
  switchAccount: ({ account }: WalletSwitchAccountInput) =>
    requireLedgerConnector(connector).pipe(
      Effect.flatMap((ledgerConnector) =>
        Effect.try({
          try: () => ledgerConnector.switchAccount(account),
          catch: (cause) =>
            new WalletSwitchError({
              cause,
              operation: "account",
              target: account.id,
            }),
        })
      )
    ),
});
