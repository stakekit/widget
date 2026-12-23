import { ConnectorAlreadyConnectedError } from "@wagmi/core";
import {
  Context,
  Effect,
  Fiber,
  Layer,
  Option,
  Semaphore,
  Stream,
  SubscriptionRef,
} from "effect";
import type { Client, Transport } from "viem";

import type { EvmChainIds } from "../../domain/wallet/chain-ids.ts";
import { type WalletScopeOwner } from "../../domain/wallet/wallet-scope.ts";
import { makeScopedSerialOperations } from "../../shared/effect/scoped-serial-operations.ts";
import { WidgetConfigService } from "../config/widget-config.ts";
import { WidgetPersistence } from "../persistence/widget-persistence.ts";
import { ExternalProvider } from "./external-provider.ts";
import { areExternalProviderChainsEnabled } from "./internal/adapters/external-provider/index.ts";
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
import { makeNetworkSelection } from "./internal/runtime/network-selection.ts";
import type { WalletRoutingContext } from "./internal/runtime/router.ts";
import {
  canRouteWalletPermit,
  routeWalletAccountSwitch,
  routeWalletMessage,
  routeWalletPermit,
  routeWalletTransaction,
  routeWalletTypedData,
} from "./internal/runtime/router.ts";
import { makeWalletStateRuntime } from "./internal/runtime/state.ts";
import { WalletStorageCleanup } from "./internal/runtime/wallet-storage-cleanup.ts";
import { isWalletRejection } from "./wallet-cancellation.ts";
import type {
  WalletConnectInput,
  WalletOwnerCheckedInput,
  WalletSignBorrowTypedDataInput,
  WalletSignMessageInput,
  WalletSignPermitInput,
  WalletSwitchAccountInput,
} from "./wallet-commands.ts";
import { connectorChains } from "./wallet-connectors.ts";
import {
  type Chain,
  type ConnectorWithWalletDetails,
  walletAvailabilityKey,
} from "./wallet-descriptors.ts";
import {
  WalletIntegrationError,
  WalletNotAvailableError,
  type WalletOwnerMismatchError,
  WalletTestnetError,
} from "./wallet-errors.ts";
import { WalletModal, type WalletModalOpening } from "./wallet-modal.ts";
import { requireWalletOwner } from "./wallet-owner-check.ts";
import type { WalletSignTransactionInput } from "./wallet-transactions.ts";

type ConnectRequest = Readonly<{
  readonly connector: ConnectorWithWalletDetails;
  readonly initialChain?: number | undefined;
}>;

/** Picker outcome of a failed connect: dismissal, a wallet the user can put right, or failure. */
const connectionFailure = (cause: unknown) => {
  if (isWalletRejection(cause)) return "Idle";
  if (cause instanceof WalletNotAvailableError) return "WalletNotAvailable";
  if (cause instanceof WalletTestnetError) return "TestnetWallet";
  return "Failed";
};

const makeWalletService = Effect.fn("makeWalletService")(function* () {
  const modal = yield* WalletModal;
  const persistence = yield* WidgetPersistence;
  const storageCleanup = yield* WalletStorageCleanup;
  const connectionOperations = yield* makeScopedSerialOperations();
  const connectionAttempt = yield* SubscriptionRef.make<
    Readonly<{
      /**
       * `WalletNotAvailable`: the wallet's injected provider was missing.
       * `TestnetWallet`: its account is on a test network.
       */
      readonly _tag:
        | "Idle"
        | "Pending"
        | "Failed"
        | "WalletNotAvailable"
        | "TestnetWallet";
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
    use: (
      routing: WalletRoutingContext,
      owner: WalletScopeOwner
    ) => Effect.Effect<A, E>
  ) {
    const { routing } = yield* state.context;
    const owner = yield* requireWalletOwner(
      operation,
      routing.state,
      expectedOwner
    );
    return yield* use(routing, owner);
  });
  const { wagmiConfig } = bootstrap.controller;
  const clearAfterLogout = storageCleanup.clearOwnedStorage.pipe(
    Effect.catch((cause) =>
      Effect.logWarning("The wallet's storage was not cleared").pipe(
        Effect.annotateLogs({ cause })
      )
    ),
    Effect.andThen(modal.closeChain)
  );
  // It runs to its end, whatever fails: the disconnect unmounts the views
  // whose commands started the logout.
  const endConnection = Effect.suspend(() =>
    bootstrap.controller.actions.disconnect()
  ).pipe(
    // A wallet can be slow to answer: storage and dialogs then belong to
    // the one connected, or connecting, meanwhile.
    Effect.andThen(
      Effect.suspend(() =>
        wagmiConfig.state.status === "disconnected"
          ? clearAfterLogout
          : Effect.void
      )
    ),
    Effect.uninterruptible
  );
  let running: Effect.Effect<void> | undefined;
  const logout = Effect.gen(function* () {
    // The disconnect lets go of the wallet at once, so a wallet connected
    // while one runs came after it and needs its own.
    const shared =
      running !== undefined && wagmiConfig.state.current === null
        ? running
        : yield* Effect.cached(endConnection);
    running = shared;
    yield* shared.pipe(
      Effect.ensuring(
        Effect.sync(() => {
          if (running === shared) running = undefined;
        })
      )
    );
  });

  yield* bootstrap.prompts.pipe(Effect.forkScoped);

  const hostChoice = yield* Semaphore.make(1);
  const scope = yield* Effect.scope;
  // The host tells of the account chosen by publishing it, and words its own
  // failures. A user who closes the choice can reject the promise too. It runs
  // in the service's scope: the button pressed can go before the host answers.
  const connectHost = bootstrap.externalProviders
    ? new ExternalProvider(bootstrap.externalProviders).connect().pipe(
        Effect.catch((cause) =>
          Effect.logDebug("The host connected no account").pipe(
            Effect.annotateLogs({ cause })
          )
        ),
        hostChoice.withPermitsIfAvailable(1),
        Effect.forkIn(scope, { startImmediately: true }),
        Effect.flatMap(Fiber.join),
        Effect.asVoid
      )
    : Effect.void;

  // Request the host's initial chain only when supported.
  const connectionInput = Effect.fn("connectionInput")(function* ({
    connector,
    initialChain,
  }: ConnectRequest): Effect.fn.Return<WalletConnectInput> {
    if (initialChain === undefined) return { connector };
    const chains = yield* connectorChains(
      connector,
      bootstrap.controller.evmConfig.evmChains
    );
    return chains.some(({ id }) => id === initialChain)
      ? { connector, chainId: initialChain }
      : { connector };
  });

  return {
    ...(yield* makeNetworkSelection(state)),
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
      const connected = SubscriptionRef.set(connectionAttempt, {
        _tag: "Idle",
      }).pipe(Effect.andThen(modal.connectOpen.set(false)));
      // The wallet chosen is the one already connected: nothing to connect,
      // but on an unsupported network it still has to switch.
      const alreadyConnected = Effect.gen(function* () {
        // A wallet event passes through connecting before the network is known.
        const settled = yield* state.contexts.pipe(
          Stream.map((context) => context.state.connection.status),
          Stream.filter((status) => status !== "connecting"),
          Stream.runHead
        );
        yield* connected;
        if (Option.contains(settled, "unsupported")) {
          yield* modal.chainOpen.set(true);
        }
      });

      // Ending the picker opening interrupts the attempt: a dismissed wallet
      // prompt that settles later neither reports nor closes a newer picker.
      yield* connectionOperations.run(
        opening
          .run(
            bootstrap.controller.actions.connect(input).pipe(
              Effect.matchEffect({
                onFailure: (error) =>
                  error.cause instanceof ConnectorAlreadyConnectedError
                    ? alreadyConnected
                    : SubscriptionRef.set(connectionAttempt, {
                        _tag: connectionFailure(error.cause),
                        opening,
                      }),
                onSuccess: () => connected,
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
    /**
     * Asks a Raw External Provider to let the user choose an account, unless it
     * is already asking.
     */
    connectHost,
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
      return yield* withOwnerContext(
        "message",
        expectedOwner,
        (routing, owner) => routeWalletMessage(routing, { ...input, owner })
      );
    }),
    signTypedData: Effect.fn("signTypedData")(function* ({
      expectedOwner,
      ...input
    }: WalletOwnerCheckedInput<WalletSignBorrowTypedDataInput>) {
      return yield* withOwnerContext(
        "typed-data",
        expectedOwner,
        (routing, owner) => routeWalletTypedData(routing, { ...input, owner })
      );
    }),
    canSignPermit: withContext((routing) =>
      Effect.succeed(canRouteWalletPermit(routing))
    ),
    signPermit: Effect.fn("signPermit")(function* ({
      expectedOwner,
      ...input
    }: WalletOwnerCheckedInput<WalletSignPermitInput>) {
      return yield* withOwnerContext(
        "typed-data",
        expectedOwner,
        (routing, owner) => routeWalletPermit(routing, { ...input, owner })
      );
    }),
    signTransaction: Effect.fn("signTransaction")(function* ({
      expectedOwner,
      ...input
    }: WalletOwnerCheckedInput<WalletSignTransactionInput>) {
      return yield* withOwnerContext(
        "transaction",
        expectedOwner,
        (routing, owner) => routeWalletTransaction(routing, { ...input, owner })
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
