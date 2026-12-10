import type { Connector } from "@wagmi/core";
import { Effect } from "effect";

import type { WalletSwitchAccountInput } from "../../../wallet-commands.ts";
import {
  WalletBroadcastError,
  WalletCapabilityUnavailableError,
  WalletDecodeError,
  WalletSwitchError,
} from "../../../wallet-errors.ts";
import {
  decodeWalletBroadcastResult,
  type WalletSignTransactionInput,
} from "../../../wallet-transactions.ts";
import {
  isLedgerLiveConnector,
  type ExtraProps as LedgerConnectorExtraProps,
} from "./ledger-live-connector-meta.ts";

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
          ...(input.family === "yield" ? { txMeta: input.txMeta } : {}),
        })
        .pipe(Effect.mapError((cause) => new WalletDecodeError({ cause })));
      const deserializedTransaction = yield* Effect.try({
        try: () => ledgerConnector.deserializeTransaction(prepared),
        catch: (cause) => new WalletDecodeError({ cause }),
      });
      const signedTx = yield* Effect.tryPromise({
        try: () =>
          ledgerConnector.walletApiClient.transaction.signAndBroadcast(
            currentAccountId,
            deserializedTransaction,
            input.ledgerHwAppId ? { hwAppId: input.ledgerHwAppId } : undefined
          ),
        catch: (cause) =>
          new WalletBroadcastError({ cause, customMessage: null }),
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
