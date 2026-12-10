/**
 * The real Transaction Workflow service over scripted collaborators: a wallet
 * whose state and signing a test sets, API operations, EVM RPC and Zama that
 * die on any call a test did not script, recorded tracking and domain events.
 * Ported from the old package's `transaction-workflow-test-kit.ts`.
 */
import { Effect, Layer, PubSub, Ref, Stream, SubscriptionRef } from "effect";

import type { WalletScopeKey } from "../../src/domain/wallet/wallet-scope.ts";
import {
  BorrowOperations,
  YieldOperations,
} from "../../src/services/api/operations.ts";
import {
  type WidgetDomainEvent,
  WidgetDomainEvents,
} from "../../src/services/events/widget-domain-events.ts";
import { EvmRpc } from "../../src/services/evm-rpc/evm-rpc.ts";
import { TrackingService } from "../../src/services/tracking/tracking-service.ts";
import type {
  AnyTrackEventProperties,
  TrackEventKey,
} from "../../src/services/tracking/types.ts";
import { TransactionWorkflowService } from "../../src/services/transaction-workflow/transaction-workflow-service.ts";
import { WalletService } from "../../src/services/wallet/wallet-service.ts";
import type { WalletState } from "../../src/services/wallet/wallet-state.ts";
import { RevealedBalances } from "../../src/services/zama/revealed-balances.ts";
import { ZamaService } from "../../src/services/zama/zama-service.ts";

const unexpected = <A>(method: string): Effect.Effect<A> =>
  Effect.die(`transaction workflow test kit: unexpected call to ${method}`);

/** A wallet connected as `scope`'s owner, through no particular connector. */
export const ownerWalletState = (scope: WalletScopeKey): WalletState => ({
  connection: {
    status: "connected",
    additionalAddresses: scope.additionalAddresses,
    address: scope.address,
    chain: {} as never,
    connector: {} as never,
    connectorChains: [],
    isLedgerLive: false,
    isLedgerLiveAccountPlaceholder: false,
    ledgerAccounts: [],
    network: scope.network,
  },
  ledger: { accounts: [], currentAccountId: undefined, disabledChains: [] },
});

/** The wallet requests a test scripts; any other dies naming it. */
export type ScriptedWallet = Partial<
  Pick<
    WalletService["Service"],
    | "logout"
    | "signMessage"
    | "signPermit"
    | "signTypedData"
    | "signTransaction"
    | "switchChain"
  >
>;

/** A wallet service whose state the test sets and whose requests it scripts. */
export const makeScriptedWallet = Effect.fn("makeScriptedWallet")(function* (
  initialState: WalletState,
  script: ScriptedWallet = {}
) {
  const state = yield* SubscriptionRef.make(initialState);
  const service = WalletService.of({
    addLedgerAccount: () => unexpected("addLedgerAccount"),
    connect: () => unexpected("connect"),
    connectionAttempt: Effect.succeed({ _tag: "Idle" }),
    connectionAttempts: Stream.succeed({ _tag: "Idle" }),
    availability: Stream.succeed(new Map()),
    connectors: Stream.succeed([]),
    detectAvailability: Effect.void,
    enabledNetworks: new Set(),
    externalProviderChainsEnabled: Stream.succeed(true),
    logout: unexpected("logout"),
    signMessage: () => unexpected("signMessage"),
    canSignPermit: Effect.succeed(true),
    signPermit: () => unexpected("signPermit"),
    signTypedData: () => unexpected("signTypedData"),
    signTransaction: () => unexpected("signTransaction"),
    state: SubscriptionRef.get(state),
    states: SubscriptionRef.changes(state),
    switchAccount: () => unexpected("switchAccount"),
    switchChain: () => unexpected("switchChain"),
    wagmiConfig: {} as WalletService["Service"]["wagmiConfig"],
    ...script,
  });
  return {
    layer: Layer.succeed(WalletService, service),
    setState: (next: WalletState) => SubscriptionRef.set(state, next),
  } as const;
});

/** Domain events as a page-wide hub, recording what was published. */
const makeDomainEvents = Effect.fn("makeDomainEvents")(function* () {
  const published = yield* Ref.make<ReadonlyArray<WidgetDomainEvent>>([]);
  const pubsub = yield* PubSub.unbounded<WidgetDomainEvent>();
  yield* Effect.addFinalizer(() => PubSub.shutdown(pubsub));
  return {
    layer: Layer.succeed(
      WidgetDomainEvents,
      WidgetDomainEvents.of({
        events: Stream.fromPubSub(pubsub),
        publish: (event) =>
          Ref.update(published, (current) => [...current, event]).pipe(
            Effect.andThen(PubSub.publish(pubsub, event)),
            Effect.asVoid
          ),
      })
    ),
    published: Ref.get(published),
  } as const;
});

export type TrackedEvent = Readonly<{
  event: TrackEventKey;
  properties?: AnyTrackEventProperties;
}>;

export type TransactionWorkflowKitOptions = Readonly<{
  wallet: WalletState;
  signing?: ScriptedWallet;
  yieldOperations?: Partial<YieldOperations["Service"]>;
  borrow?: Partial<BorrowOperations["Service"]>;
  evmRpc?: Partial<EvmRpc["Service"]>;
  zama?: Partial<ZamaService["Service"]>;
}>;

/**
 * The Transaction Workflow service and everything it reads, as one Layer,
 * with the wallet's state setter and what was tracked and published.
 */
export const makeTransactionWorkflowKit = Effect.fn(
  "makeTransactionWorkflowKit"
)(function* (options: TransactionWorkflowKitOptions) {
  const events = yield* makeDomainEvents();
  const wallet = yield* makeScriptedWallet(options.wallet, options.signing);
  const tracked = yield* Ref.make<ReadonlyArray<TrackedEvent>>([]);
  const dependencies = Layer.mergeAll(
    events.layer,
    wallet.layer,
    Layer.succeed(
      TrackingService,
      TrackingService.of({
        trackEvent: (event, ...[properties]) =>
          Ref.update(tracked, (current) => [
            ...current,
            properties === undefined ? { event } : { event, properties },
          ]),
        trackPageView: () => Effect.void,
      })
    ),
    Layer.succeed(
      YieldOperations,
      YieldOperations.of({
        getTransactionStatus: () =>
          unexpected("YieldOperations.getTransactionStatus"),
        getYieldBalances: () => unexpected("YieldOperations.getYieldBalances"),
        previewAction: () => unexpected("YieldOperations.previewAction"),
        submitSignedTransaction: () =>
          unexpected("YieldOperations.submitSignedTransaction"),
        submitTransactionHash: () =>
          unexpected("YieldOperations.submitTransactionHash"),
        submitTransactionHashInBackground: () =>
          unexpected("YieldOperations.submitTransactionHashInBackground"),
        ...options.yieldOperations,
      })
    ),
    Layer.succeed(
      BorrowOperations,
      BorrowOperations.of({
        executeAction: () => unexpected("BorrowOperations.executeAction"),
        getAction: () => unexpected("BorrowOperations.getAction"),
        stepAction: () => unexpected("BorrowOperations.stepAction"),
        submitTransaction: () =>
          unexpected("BorrowOperations.submitTransaction"),
        submitTransactionInBackground: () =>
          unexpected("BorrowOperations.submitTransactionInBackground"),
        ...options.borrow,
      })
    ),
    Layer.succeed(
      EvmRpc,
      EvmRpc.of({
        awaitOutcome: () => unexpected("EvmRpc.awaitOutcome"),
        broadcast: () => unexpected("EvmRpc.broadcast"),
        estimateFee: () => unexpected("EvmRpc.estimateFee"),
        explorerUrl: () => null,
        prepare: () => unexpected("EvmRpc.prepare"),
        readAllowance: () => unexpected("EvmRpc.readAllowance"),
        ...options.evmRpc,
      })
    ),
    RevealedBalances.layer,
    Layer.succeed(
      ZamaService,
      ZamaService.of({
        // Every amount fits unless a case checks the balance.
        checkConfidentialBalance: () => Effect.void,
        planConversion: () => unexpected("ZamaService.planConversion"),
        countMissingOperatorGrants: () =>
          unexpected("ZamaService.countMissingOperatorGrants"),
        decryptCommand: () => unexpected("ZamaService.decryptCommand"),
        encryptCommand: () => unexpected("ZamaService.encryptCommand"),
        readUnwrapRequest: () => unexpected("ZamaService.readUnwrapRequest"),
        revealHandles: () => unexpected("ZamaService.revealHandles"),
        revealTokenBalance: () => unexpected("ZamaService.revealTokenBalance"),
        ...options.zama,
      })
    )
  );
  return {
    layer: Layer.merge(
      dependencies,
      TransactionWorkflowService.layer.pipe(Layer.provide(dependencies))
    ),
    setWalletState: wallet.setState,
    published: events.published,
    tracked: Ref.get(tracked),
  } as const;
});
