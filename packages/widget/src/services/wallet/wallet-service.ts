import {
  Context,
  Duration,
  Effect,
  Layer,
  Option,
  Stream,
  SubscriptionRef,
} from "effect";
import type { Client, Transport } from "viem";

import type { EvmChainIds } from "../../domain/wallet/chain-ids.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
} from "../../domain/wallet/wallet-scope.ts";
import { makeScopedSerialOperations } from "../../shared/effect/scoped-serial-operations.ts";
import { WidgetConfigService } from "../config/widget-config.ts";
import { WidgetPersistence } from "../persistence/widget-persistence.ts";
import { ExternalProviderError } from "./external-provider.ts";
import { areExternalProviderChainsEnabled } from "./internal/adapters/external-provider/index.ts";
import { isLedgerLiveConnector } from "./internal/adapters/ledger/ledger-live-connector-meta.ts";
import { SolanaPlatform } from "./internal/platform/solana-platform.ts";
import { WagmiPlatform } from "./internal/platform/wagmi-platform.ts";
import { WalletConnectPresentationPlatform } from "./internal/platform/wallet-connect-presentation.ts";
import { WalletConnectProtocolPlatform } from "./internal/platform/wallet-connect-protocol.ts";
import { WalletEnvironment } from "./internal/platform/wallet-environment.ts";
import {
  bootstrapWallet,
  WalletBootstrapError,
} from "./internal/runtime/bootstrap.ts";
import { installExternalProviderSynchronization } from "./internal/runtime/external-provider-sync.ts";
import { makeWalletLifecyclePolicy } from "./internal/runtime/lifecycle.ts";
import type { WalletRoutingContext } from "./internal/runtime/router.ts";
import {
  canRouteWalletPermit,
  routeWalletAccountSwitch,
  routeWalletLedgerAccountRequest,
  routeWalletMessage,
  routeWalletPermit,
  routeWalletTransaction,
  routeWalletTypedData,
} from "./internal/runtime/router.ts";
import { makeWalletStateRuntime } from "./internal/runtime/state.ts";
import { WalletStorageCleanup } from "./internal/runtime/wallet-storage-cleanup.ts";
import {
  isWalletCancellation,
  isWalletRejection,
} from "./wallet-cancellation.ts";
import {
  sameWalletCommandIdentity,
  type WalletCommandIdentity,
  walletCommandIdentity,
} from "./wallet-command-identity.ts";
import type {
  WalletConnectInput,
  WalletOwnerCheckedInput,
  WalletSignBorrowTypedDataInput,
  WalletSignMessageInput,
  WalletSignPermitInput,
  WalletSwitchAccountInput,
  WalletSwitchChainInput,
} from "./wallet-commands.ts";
import { isConnectorWithFilteredChains } from "./wallet-connectors.ts";
import {
  type Chain,
  type ConnectorWithWalletDetails,
  walletAvailabilityKey,
} from "./wallet-descriptors.ts";
import {
  WalletBroadcastError,
  WalletIntegrationError,
  WalletNotAvailableError,
  WalletOwnerMismatchError,
  WalletRequestCancelledError,
  type WalletRuntimeInvariantError,
  WalletSigningError,
} from "./wallet-errors.ts";
import { WalletModal, type WalletModalOpening } from "./wallet-modal.ts";
import type { WalletSignTransactionInput } from "./wallet-transactions.ts";

type ConnectRequest = Readonly<{
  readonly connector: ConnectorWithWalletDetails;
  readonly initialChain?: number | undefined;
}>;

type AddLedgerAccountInput = Readonly<{
  readonly expected: WalletCommandIdentity;
  readonly targetChain?: Chain;
}>;

type AddLedgerAccountOutcome =
  | Readonly<{ readonly _tag: "Added" }>
  | Readonly<{ readonly _tag: "RejectedStale" }>;

/** Picker outcome of a failed connect: dismissal, missing wallet or failure. */
const connectionFailure = (cause: unknown) => {
  if (isWalletCancellation(cause)) return "Idle";
  if (cause instanceof WalletNotAvailableError) return "WalletNotAvailable";
  return "Failed";
};

/**
 * A signing command's failure as its caller should see it: a request the user
 * declined in the wallet is a cancellation, whichever wallet reported it. A
 * host provider reports its own outcome, so its errors stay errors.
 */
const classifySigningFailure =
  (operation: WalletRequestCancelledError["operation"]) =>
  <E>(error: E): E | WalletRequestCancelledError => {
    const declined =
      (error instanceof WalletSigningError ||
        error instanceof WalletBroadcastError) &&
      !(error.cause instanceof ExternalProviderError) &&
      isWalletRejection(error.cause);
    return declined ? new WalletRequestCancelledError({ operation }) : error;
  };

const makeWalletService = Effect.fn("makeWalletService")(function* () {
  const modal = yield* WalletModal;
  const persistence = yield* WidgetPersistence;
  const storageCleanup = yield* WalletStorageCleanup;
  const accountOperations = yield* makeScopedSerialOperations();
  const connectionOperations = yield* makeScopedSerialOperations();
  const connectionAttempt = yield* SubscriptionRef.make<
    Readonly<{
      /** `WalletNotAvailable`: the wallet's injected provider was missing. */
      readonly _tag: "Idle" | "Pending" | "Failed" | "WalletNotAvailable";
      /** The picker opening this attempt reports for while it lasts. */
      readonly opening?: WalletModalOpening;
    }>
  >({ _tag: "Idle" });
  const currentConnectionAttempt = SubscriptionRef.get(connectionAttempt).pipe(
    Effect.map((attempt) => ({ _tag: attempt._tag }) as const)
  );
  const bootstrap = yield* bootstrapWallet;
  const state = yield* makeWalletStateRuntime({
    controller: bootstrap.controller,
    core: bootstrap.core,
    readStoredPublicKeys: persistence.readStoredPublicKeys,
  }).pipe(
    Effect.mapError((cause) =>
      WalletBootstrapError.make({ cause, stage: "wallet-state" })
    )
  );
  const lifecycle = yield* makeWalletLifecyclePolicy;
  const widgetConfig = yield* WidgetConfigService;

  yield* installExternalProviderSynchronization({ bootstrap, state });
  yield* state.contexts.pipe(
    Stream.runForEach((context) =>
      lifecycle.transition({
        actions: context.routing.actions,
        state: context.state.connection,
      })
    ),
    Effect.forkScoped({ startImmediately: true })
  );

  const connectors = state.contexts.pipe(
    Stream.map((context) => context.core.connectors),
    Stream.changesWith((left, right) => left === right)
  );
  /** Latest settled detection per injected wallet, by `walletAvailabilityKey`; lives as long as the wallet runtime. */
  const availability = yield* SubscriptionRef.make<
    ReadonlyMap<string, boolean>
  >(new Map());
  const detectionRequests = yield* SubscriptionRef.make(0);
  // Injected wallets are detected in the background as soon as connectors
  // exist, again when they change and whenever the picker asks. A new run
  // replaces the one in flight, so probes that never settle do not pile up.
  yield* Stream.zipLatest(
    connectors,
    SubscriptionRef.changes(detectionRequests)
  ).pipe(
    Stream.switchMap(([current]) =>
      Stream.fromEffect(
        Effect.forEach(
          current,
          (connector: ConnectorWithWalletDetails) => {
            const details = connector.walletDetails;
            const detection = details?.availability;
            if (!details || detection?._tag !== "Injected") return Effect.void;
            const key = walletAvailabilityKey(details);
            return detection.detect.pipe(
              Effect.flatMap((detected) =>
                SubscriptionRef.updateSome(availability, (results) =>
                  results.get(key) === detected
                    ? Option.none()
                    : Option.some(new Map(results).set(key, detected))
                )
              )
            );
          },
          { concurrency: "unbounded", discard: true }
        )
      )
    ),
    Stream.runDrain,
    Effect.forkScoped({ startImmediately: true })
  );

  const withContext = Effect.fn("withContext")(function* <A, E>(
    use: (routing: WalletRoutingContext) => Effect.Effect<A, E>
  ) {
    const context = yield* state.context;
    return yield* use(context.routing);
  });
  /**
   * Runs a signing command on one captured Wallet Command Context once it
   * belongs to the expected Wallet Scope Owner. Later Wallet State changes do
   * not reach the started command.
   */
  const withOwnerContext = Effect.fn("withOwnerContext")(function* <A, E>(
    operation: WalletOwnerMismatchError["operation"],
    expectedOwner: WalletScopeOwner,
    use: (routing: WalletRoutingContext) => Effect.Effect<A, E>
  ) {
    const { routing } = yield* state.context;
    const captured = routing.state;
    if (captured.status !== "connected") {
      return yield* new WalletOwnerMismatchError({
        operation,
        reason: "disconnected",
      });
    }
    if (captured.network !== expectedOwner.network) {
      return yield* new WalletOwnerMismatchError({
        operation,
        reason: "network-changed",
      });
    }
    if (!sameWalletScopeOwner(captured, expectedOwner)) {
      return yield* new WalletOwnerMismatchError({
        operation,
        reason: "account-changed",
      });
    }
    return yield* use(routing).pipe(
      Effect.mapError(classifySigningFailure(operation))
    );
  });
  // Once the wallet is disconnected the cleanup runs to its end: the
  // disconnect unmounts the views whose commands started the logout.
  const logout = yield* Effect.cachedWithTTL(
    Effect.uninterruptibleMask((restore) =>
      restore(withContext((routing) => routing.actions.disconnect())).pipe(
        Effect.andThen(
          storageCleanup.clearOwnedStorage.pipe(
            Effect.ensuring(modal.closeChain)
          )
        )
      )
    ),
    Duration.zero
  );

  // Request the host's initial chain only when supported. Family connectors
  // publish their own routing choices; otherwise use the enabled EVM chains.
  const connectionInput = Effect.fn("connectionInput")(function* ({
    connector,
    initialChain,
  }: ConnectRequest): Effect.fn.Return<WalletConnectInput> {
    if (initialChain === undefined) return { connector };
    const chains = isConnectorWithFilteredChains(connector)
      ? yield* Stream.runHead(connector.$filteredChains).pipe(
          Effect.map(Option.getOrUndefined)
        )
      : bootstrap.controller.evmConfig.evmChains;
    return chains?.some(({ id }) => id === initialChain)
      ? { connector, chainId: initialChain }
      : { connector };
  });

  return {
    addLedgerAccount: Effect.fn("addLedgerAccount")(function* (
      input: AddLedgerAccountInput
    ): Effect.fn.Return<
      AddLedgerAccountOutcome,
      WalletIntegrationError | WalletRuntimeInvariantError
    > {
      return yield* accountOperations.run(
        Effect.gen(function* () {
          const before = yield* state.context;
          const connection = before.state.connection;
          if (
            !sameWalletCommandIdentity(
              input.expected,
              walletCommandIdentity(connection)
            ) ||
            connection.status !== "connected" ||
            !isLedgerLiveConnector(connection.connector)
          ) {
            return { _tag: "RejectedStale" } as const;
          }

          const connectorUid = connection.connector.uid;
          const outcome = yield* routeWalletLedgerAccountRequest(
            before.routing,
            input.targetChain
          );
          if (outcome._tag === "RejectedUnavailable") {
            return { _tag: "RejectedStale" } as const;
          }

          const after = yield* state.context;
          if (
            after.state.connection.status !== "connected" ||
            !isLedgerLiveConnector(after.state.connection.connector) ||
            after.state.connection.connector.uid !== connectorUid
          ) {
            return { _tag: "RejectedStale" } as const;
          }

          yield* modal.closeChain;
          return { _tag: "Added" } as const;
        })
      );
    }),
    connect: Effect.fn("connect")(function* (request: ConnectRequest) {
      const input = yield* connectionInput(request);
      const opening = yield* modal.connectOpen.opening;
      const previous = yield* SubscriptionRef.get(connectionAttempt);
      if (previous._tag === "Pending" && previous.opening === opening) return;

      const pending = { _tag: "Pending", opening } as const;
      yield* SubscriptionRef.set(connectionAttempt, pending);
      yield* opening.onEnd(
        SubscriptionRef.update(connectionAttempt, (current) =>
          current.opening === opening ? { _tag: "Idle" as const } : current
        )
      );

      // Ending the picker opening interrupts the attempt: a dismissed wallet
      // prompt that settles later neither reports nor closes a newer picker.
      yield* connectionOperations.run(
        opening
          .run(
            bootstrap.controller.actions.connect(input).pipe(
              Effect.matchEffect({
                onFailure: (error) =>
                  SubscriptionRef.set(connectionAttempt, {
                    _tag: connectionFailure(error.cause),
                    opening,
                  }),
                onSuccess: () =>
                  SubscriptionRef.set(connectionAttempt, {
                    _tag: "Idle",
                  }).pipe(Effect.andThen(modal.connectOpen.set(false))),
              })
            )
          )
          .pipe(
            Effect.ensuring(
              SubscriptionRef.update(connectionAttempt, (current) =>
                current === pending ? { _tag: "Idle" as const } : current
              )
            )
          )
      );
    }),
    connectionAttempt: currentConnectionAttempt,
    /** Wallet connectors as they are added and replaced. */
    connectors,
    /** Latest settled detection per injected wallet, by `walletAvailabilityKey`, as results change. */
    availability: SubscriptionRef.changes(availability),
    /** Detects every injected wallet again, replacing a detection run in flight. */
    detectAvailability: SubscriptionRef.update(
      detectionRequests,
      (count) => count + 1
    ),
    connectionAttempts: SubscriptionRef.changes(connectionAttempt).pipe(
      Stream.map((attempt) => ({ _tag: attempt._tag }) as const)
    ),
    enabledNetworks: bootstrap.snapshot.enabledNetworks,
    /**
     * Whether the host's External Provider chains are enabled for the Widget.
     * External Provider presence is Wallet Topology, so a Widget bootstrapped
     * without one always reports true.
     */
    externalProviderChainsEnabled: bootstrap.externalProviders
      ? widgetConfig.values.pipe(
          Stream.map(
            ({ externalProviders }) =>
              externalProviders === undefined ||
              areExternalProviderChainsEnabled(
                bootstrap.controller.wagmiConfig.chains,
                externalProviders
              )
          ),
          Stream.changes
        )
      : Stream.succeed(true),
    logout,
    signMessage: Effect.fn("signMessage")(function* ({
      expectedOwner,
      ...input
    }: WalletOwnerCheckedInput<WalletSignMessageInput>) {
      return yield* withOwnerContext("message", expectedOwner, (routing) =>
        routeWalletMessage(routing, input)
      );
    }),
    signTypedData: Effect.fn("signTypedData")(function* ({
      expectedOwner,
      ...input
    }: WalletOwnerCheckedInput<WalletSignBorrowTypedDataInput>) {
      return yield* withOwnerContext("typed-data", expectedOwner, (routing) =>
        routeWalletTypedData(routing, input)
      );
    }),
    canSignPermit: withContext((routing) =>
      Effect.succeed(canRouteWalletPermit(routing))
    ),
    signPermit: Effect.fn("signPermit")(function* ({
      expectedOwner,
      ...input
    }: WalletOwnerCheckedInput<WalletSignPermitInput>) {
      return yield* withOwnerContext("typed-data", expectedOwner, (routing) =>
        routeWalletPermit(routing, input)
      );
    }),
    signTransaction: Effect.fn("signTransaction")(function* ({
      expectedOwner,
      ...input
    }: WalletOwnerCheckedInput<WalletSignTransactionInput>) {
      return yield* withOwnerContext("transaction", expectedOwner, (routing) =>
        routeWalletTransaction(routing, input)
      );
    }),
    state: state.context.pipe(Effect.map((context) => context.state)),
    states: state.contexts.pipe(Stream.map((context) => context.state)),
    switchAccount: Effect.fn("switchAccount")(function* (
      input: WalletSwitchAccountInput
    ) {
      return yield* withContext((routing) =>
        routeWalletAccountSwitch(routing, input)
      );
    }),
    switchChain: Effect.fn("switchChain")(function* (
      input: WalletSwitchChainInput
    ) {
      return yield* withContext((routing) =>
        routing.actions.switchChain(input)
      );
    }),
    /** The Wallet Runtime's chain metadata, independent of the connected account. */
    getEvmChain: (chainId: EvmChainIds) =>
      bootstrap.controller.wagmiConfig.chains.find(({ id }) => id === chainId),
    /** The configured RPC transport, not the connected wallet's signer. */
    getEvmClient: (
      chainId: EvmChainIds
    ): Effect.Effect<Client<Transport, Chain>, WalletIntegrationError> =>
      Effect.try({
        try: () =>
          bootstrap.controller.wagmiConfig.getClient<number>({ chainId }),
        catch: (cause) =>
          new WalletIntegrationError({
            cause,
            message: `Could not get the RPC client for chain ${chainId}`,
            operation: "evm-client",
          }),
      }),
  } as const;
});

export class WalletService extends Context.Service<WalletService>()(
  "@stakekit/widget/services/wallet/wallet-service/WalletService",
  {
    make: makeWalletService(),
  }
) {
  static readonly layer = Layer.effect(WalletService, WalletService.make);

  static readonly defaultLayer = WalletService.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        SolanaPlatform.layer,
        WagmiPlatform.defaultLayer,
        WalletEnvironment.layer,
        WalletStorageCleanup.layer
      ).pipe(
        Layer.provide(
          WalletConnectProtocolPlatform.layer.pipe(
            Layer.provideMerge(WalletConnectPresentationPlatform.layer)
          )
        )
      )
    )
  );
}
