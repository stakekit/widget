import {
  getConnection,
  getConnectors,
  watchConnection,
  watchConnectors,
} from "@wagmi/core/actions";
import {
  Context,
  Effect,
  Layer,
  Queue,
  Schema,
  type Scope,
  Stream,
  SubscriptionRef,
} from "effect";

import type { WidgetPersistence } from "../../../persistence/widget-persistence.ts";
import { WalletModal } from "../../wallet-modal.ts";
import type { WalletCoreState } from "../../wallet-state.ts";
import { makeInitializeWallet } from "../runtime/initial-connection.ts";
import { makeWagmiActions } from "../runtime/wagmi-actions.ts";
import {
  type BuildWagmiConfigOptions,
  buildWagmiConfig,
  type WalletController,
} from "../runtime/wagmi-config.ts";
import { StellarWalletsKitPlatform } from "./stellar-wallets-kit-platform.ts";
import { ownWagmiConnections, WagmiOperations } from "./wagmi-operations.ts";
import { WalletConnectPresentationPlatform } from "./wallet-connect-presentation.ts";
import { WalletConnectProtocolPlatform } from "./wallet-connect-protocol.ts";

class WagmiPlatformError extends Schema.TaggedError<
  WagmiPlatformError,
  { readonly brand: unique symbol }
>()("WagmiPlatformError", {
  cause: Schema.Defect(),
  operation: Schema.Literals(["build-config", "observe-core"]),
}) {}

export type WagmiCoreObservation = {
  readonly current: Effect.Effect<WalletCoreState>;
  readonly states: Stream.Stream<WalletCoreState>;
};

type WagmiBuildConfigOptions = Omit<
  BuildWagmiConfigOptions,
  "persistPublicKey"
> & {
  readonly persistPublicKey: WidgetPersistence["Service"]["upsertStoredPublicKey"];
};

export type WagmiPlatformService = {
  readonly buildConfig: (
    options: WagmiBuildConfigOptions
  ) => Effect.Effect<WalletController, WagmiPlatformError, Scope.Scope>;
  /** Restores the wallet; returns the prompts to run once the service is up. */
  readonly initialize: (input: {
    readonly evmChains: WalletController["evmConfig"]["evmChains"];
    readonly hasExternalProvider: boolean;
    readonly isLedgerDappBrowser: boolean;
    readonly isMobileWallet: boolean;
    readonly lateListing: Effect.Effect<void>;
    readonly queryParamsInitChainId: number | undefined;
    readonly wagmiConfig: WalletController["wagmiConfig"];
  }) => Effect.Effect<Effect.Effect<void>, never, Scope.Scope>;
  readonly observeCore: (
    controller: WalletController
  ) => Effect.Effect<WagmiCoreObservation, WagmiPlatformError, Scope.Scope>;
};

/**
 * Subscribes, then emits the current snapshot and each published change; a
 * slow consumer sees only the latest value.
 */
const observeWagmiSnapshot = <A>(
  read: () => A,
  subscribe: (publish: (value: A) => void) => () => void
) =>
  Stream.callback<A, WagmiPlatformError>(
    (queue) =>
      Effect.acquireRelease(
        Effect.try({
          try: () => {
            const unsubscribe = subscribe((value) => {
              Queue.offerUnsafe(queue, value);
            });
            Queue.offerUnsafe(queue, read());
            return unsubscribe;
          },
          catch: (cause) =>
            WagmiPlatformError.make({ cause, operation: "observe-core" }),
        }),
        (unsubscribe) => Effect.sync(unsubscribe)
      ),
    { bufferSize: 1, strategy: "sliding" }
  );

const observeCore = Effect.fn("observeCore")(function* (
  controller: WalletController
) {
  const coreStates = Stream.zipLatestAll(
    observeWagmiSnapshot(
      () => getConnection(controller.wagmiConfig),
      (onChange) => watchConnection(controller.wagmiConfig, { onChange })
    ),
    observeWagmiSnapshot(
      () => getConnectors(controller.wagmiConfig),
      (onChange) => watchConnectors(controller.wagmiConfig, { onChange })
    )
  ).pipe(
    Stream.map(([connection, connectors]): WalletCoreState => ({
      connection,
      connectors,
    }))
  );
  const queue = yield* coreStates.pipe(
    Stream.toQueue({ capacity: 16, strategy: "sliding" })
  );
  const initial = yield* Queue.take(queue).pipe(
    Effect.mapError((cause) =>
      WagmiPlatformError.make({ cause, operation: "observe-core" })
    )
  );
  const state = yield* SubscriptionRef.make(initial);
  yield* Stream.fromQueue(queue).pipe(
    Stream.runForEach((next) => SubscriptionRef.set(state, next)),
    Effect.forkScoped({ startImmediately: true })
  );

  return {
    current: SubscriptionRef.get(state),
    states: SubscriptionRef.changes(state),
  } satisfies WagmiCoreObservation;
});

export class WagmiPlatform extends Context.Service<
  WagmiPlatform,
  WagmiPlatformService
>()(
  "@stakekit/widget/services/wallet/internal/platform/wagmi-platform/WagmiPlatform"
) {
  static readonly layer = Layer.effect(
    WagmiPlatform,
    Effect.gen(function* () {
      const initialize = yield* makeInitializeWallet;
      const buildActions = yield* makeWagmiActions;
      const stellarWalletsKitPlatform = yield* StellarWalletsKitPlatform;
      const walletConnectPresentationPlatform =
        yield* WalletConnectPresentationPlatform;
      const walletConnectProtocolPlatform =
        yield* WalletConnectProtocolPlatform;
      const walletModal = yield* WalletModal;
      const buildConfig = Effect.fn("buildConfig")(function* (
        options: WagmiBuildConfigOptions
      ) {
        const controller = yield* buildWagmiConfig(
          options,
          buildActions,
          stellarWalletsKitPlatform,
          walletConnectPresentationPlatform,
          walletConnectProtocolPlatform,
          walletModal
        ).pipe(
          Effect.mapError((cause) =>
            WagmiPlatformError.make({ cause, operation: "build-config" })
          )
        );
        yield* Effect.acquireRelease(
          Effect.sync(() => ownWagmiConnections(controller.wagmiConfig)),
          (unsubscribe) => Effect.sync(unsubscribe)
        );
        return controller;
      });
      return WagmiPlatform.of({
        buildConfig,
        initialize,
        observeCore,
      });
    })
  );

  static readonly defaultLayer = WagmiPlatform.layer.pipe(
    Layer.provide(
      Layer.mergeAll(WagmiOperations.layer, StellarWalletsKitPlatform.layer)
    )
  );
}
