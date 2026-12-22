import type { createConfig } from "@wagmi/core";
import { Effect, Schema } from "effect";
import type { Chain } from "viem";

import { connectorChains } from "../../wallet-connectors.ts";
import { configMeta as safeConfigMeta } from "../adapters/safe/safe-connector-meta.ts";
import { WagmiOperations } from "../platform/wagmi-operations.ts";

class WalletInitialConnectionError extends Schema.TaggedError<
  WalletInitialConnectionError,
  { readonly brand: unique symbol }
>()("WalletInitialConnectionError", {
  cause: Schema.Defect(),
  operation: Schema.Literals(["connect", "switch-chain"]),
}) {}

export type WalletInitialConnectionInput = {
  readonly evmChains: ReadonlyArray<Chain>;
  readonly hasExternalProvider: boolean;
  readonly isLedgerDappBrowser: boolean;
  readonly isMobileWallet: boolean;
  /** Ends once every wallet the page injects late is offered. */
  readonly lateListing: Effect.Effect<void>;
  readonly queryParamsInitChainId: number | undefined;
  readonly wagmiConfig: ReturnType<typeof createConfig>;
};

export const makeInitializeWallet = Effect.gen(function* () {
  const operations = yield* WagmiOperations;
  const recover = Effect.fn("recover")(function* (
    error: WalletInitialConnectionError
  ) {
    yield* Effect.logWarning("Initial wallet connection operation failed").pipe(
      Effect.annotateLogs({
        cause: error.cause,
        operation: error.operation,
      })
    );
  });

  /**
   * Restores the wallet, then returns the prompts the start leads to, for
   * the caller to run once the wallet service is up: a user may leave them
   * unanswered, and nothing waits for them.
   */
  return Effect.fn("initializeWallet")(function* ({
    evmChains,
    hasExternalProvider,
    isLedgerDappBrowser,
    isMobileWallet,
    lateListing,
    queryParamsInitChainId,
    wagmiConfig,
  }: WalletInitialConnectionInput) {
    const { connected, offered, settled } = yield* operations.restore(
      wagmiConfig,
      lateListing
    );

    const requestLinkedChain = Effect.gen(function* () {
      const { chainId, connections, current } = wagmiConfig.state;
      // wagmi keeps its default chain for a wallet on one it does not know.
      const connection =
        current === null ? undefined : connections.get(current);
      if (
        !queryParamsInitChainId ||
        (connection?.chainId ?? chainId) === queryParamsInitChainId
      )
        return;
      if (connection) {
        const chains = yield* connectorChains(connection.connector, evmChains);
        if (!chains.some(({ id }) => id === queryParamsInitChainId)) return;
      }
      yield* operations
        .switchChain(wagmiConfig, { chainId: queryParamsInitChainId })
        .pipe(
          Effect.mapError((error) =>
            WalletInitialConnectionError.make({
              cause: error.cause,
              operation: "switch-chain",
            })
          ),
          Effect.catch(recover)
        );
    });

    return Effect.gen(function* () {
      // A wallet app's browser or a Safe holds one wallet: the user's.
      const ownConnector =
        !connected &&
        !hasExternalProvider &&
        !isLedgerDappBrowser &&
        isMobileWallet
          ? offered.find(
              ({ id }) => id === "injected" || id === safeConfigMeta.id
            )
          : undefined;
      if (ownConnector) {
        yield* (
          operations
            // The linked chain is asked for once the wallet is accepted: this
            // one can still answer after another connected.
            .connect(wagmiConfig, { background: true, connector: ownConnector })
            .pipe(
              Effect.mapError((error) =>
                WalletInitialConnectionError.make({
                  cause: error.cause,
                  operation: "connect",
                })
              ),
              Effect.catch(recover),
              // The wallet used last can still answer first.
              Effect.raceFirst(
                settled.pipe(
                  Effect.flatMap((late) => (late ? Effect.void : Effect.never))
                )
              )
            )
        );
      }
      const asked = wagmiConfig.state.current !== null;
      yield* requestLinkedChain;
      // A wallet that answers after the start is asked too.
      if (!asked && (yield* settled)) yield* requestLinkedChain;
    });
  });
});
