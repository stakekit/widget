/**
 * The real Transaction Workflow service over scripted collaborators: a wallet
 * whose state and signing a test sets, API operations, EVM RPC and Zama that
 * die on any call a test did not script, recorded tracking and domain events.
 * Ported from the old package's `transaction-workflow-test-kit.ts`.
 */
import type { Connector } from "@wagmi/core";
import { Effect, Layer, PubSub, Ref, Stream, SubscriptionRef } from "effect";

import type { DirectTransaction } from "../../src/domain/action/direct-transaction.ts";
import {
  type TransactionHash,
  TransactionWorkflowId,
} from "../../src/domain/identity/identifiers.ts";
import type { SKTrackEventDetail } from "../../src/domain/tracking/contract.ts";
import type { WalletScopeKey } from "../../src/domain/wallet/wallet-scope.ts";
import {
  BorrowOperations,
  YieldOperations,
} from "../../src/services/api/operations.ts";
import type { YieldResourceSource } from "../../src/services/api/resource-sources.ts";
import {
  type WidgetDomainEvent,
  WidgetDomainEvents,
} from "../../src/services/events/widget-domain-events.ts";
import { EvmRpc } from "../../src/services/evm-rpc/evm-rpc.ts";
import type { ExternalRequests } from "../../src/services/external-requests/external-requests.ts";
import { TrackingService } from "../../src/services/tracking/tracking-service.ts";
import {
  projectTransactionExecution,
  projectTransactionFailure,
} from "../../src/services/transaction-workflow/internal/execution.ts";
import {
  attachPreparedYieldAction,
  initializeTransactionWorkflow,
  skipCurrentTransactionWorkflowTransaction,
  updateCurrentTransactionWorkflowTransaction,
} from "../../src/services/transaction-workflow/internal/model.ts";
import type { TransactionExecution } from "../../src/services/transaction-workflow/transaction-execution.ts";
import {
  type ConfidentialTransactionWorkflowInput,
  type DirectTransactionRecord,
  makeTransactionSignError,
  TransactionAdvanceError,
  TransactionConfirmationError,
  type TransactionConfirmationOutcome,
  TransactionPrepareError,
  type TransactionSignFailureReason,
  TransactionSubmissionError,
  type TransactionSubmissionOutcome,
  type TransactionWorkflowInput,
  type YieldTransactionWorkflowInput,
} from "../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { TransactionWorkflowService } from "../../src/services/transaction-workflow/transaction-workflow-service.ts";
import { WalletService } from "../../src/services/wallet/wallet-service.ts";
import type { WalletState } from "../../src/services/wallet/wallet-state.ts";
import { RevealedBalances } from "../../src/services/zama/revealed-balances.ts";
import { ZamaService } from "../../src/services/zama/zama-service.ts";
import { workflowRequestLayers } from "./transaction-workflow-test-kit.ts";

const unexpected = <A>(method: string): Effect.Effect<A> =>
  Effect.die(`transaction workflow test kit: unexpected call to ${method}`);

/** A wallet connected as `scope`'s owner, through no particular connector. */
export const ownerWalletState = (
  scope: WalletScopeKey,
  connector: Connector = {} as never
): WalletState => ({
  connection: {
    status: "connected",
    additionalAddresses: scope.additionalAddresses,
    address: scope.address,
    chain: {} as never,
    connector,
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
    | "selectNetwork"
  >
>;

/** A wallet service whose state the test sets and whose requests it scripts. */
export const makeScriptedWallet = Effect.fn("makeScriptedWallet")(function* (
  initialState: WalletState,
  script: ScriptedWallet = {}
) {
  const state = yield* SubscriptionRef.make(initialState);
  const service = WalletService.of({
    addAccount: () => unexpected("addAccount"),
    connect: () => unexpected("connect"),
    connectHost: unexpected("connectHost"),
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
    selectNetwork: () => unexpected("selectNetwork"),
    getEvmChain: () => undefined,
    getEvmClient: () => unexpected("getEvmClient"),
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

export type TransactionWorkflowKitOptions = Readonly<{
  wallet: WalletState;
  signing?: ScriptedWallet;
  yieldOperations?: Partial<YieldOperations["Service"]>;
  borrow?: Partial<BorrowOperations["Service"]>;
  evmRpc?: Partial<EvmRpc["Service"]>;
  /** The shared reconciliation an External Request is awaited through. */
  externalRequests?: ExternalRequests["Service"];
  /** Yield reads, such as the action read again before its next step. */
  yieldResources?: Partial<YieldResourceSource["Service"]>;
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
  const tracked = yield* Ref.make<ReadonlyArray<SKTrackEventDetail>>([]);
  const dependencies = Layer.mergeAll(
    events.layer,
    wallet.layer,
    Layer.succeed(
      TrackingService,
      TrackingService.of({
        trackEvent: (detail) =>
          Ref.update(tracked, (current) => [...current, detail]),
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
        reportExternalTransaction: () =>
          unexpected("YieldOperations.reportExternalTransaction"),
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
        findSender: () => Effect.succeed(null),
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
      TransactionWorkflowService.layer.pipe(
        Layer.provide([dependencies, workflowRequestLayers(options)])
      )
    ),
    setWalletState: wallet.setState,
    published: events.published,
    tracked: Ref.get(tracked),
  } as const;
});

/** A Flow Session with a real action, before running the wallet or after completion. */
export const executionFixture = (
  input: TransactionWorkflowInput,
  phase?: "signing" | "completed"
): TransactionExecution => {
  const initial = initializeTransactionWorkflow(input);
  if (!phase) return projectTransactionExecution(initial);
  return projectTransactionExecution({
    _tag: phase === "signing" ? "Signing" : "Completed",
    context: initial.context,
  });
};

const failureFields = {
  batchId: "batch",
  message: "internal",
  transactionId: null,
  workflowId: TransactionWorkflowId.make("w"),
};

/** Exercise the same translation of wallet and chain failures as the running workflow. */
export const executionFailures = {
  sign: (reason: TransactionSignFailureReason) =>
    projectTransactionFailure(
      makeTransactionSignError({
        batchId: failureFields.batchId,
        network: "ethereum",
        reason,
        transactionId: null,
        workflowId: failureFields.workflowId,
      })
    ),
  confirmation: (
    outcome: TransactionConfirmationOutcome,
    reason: string | null
  ) =>
    projectTransactionFailure(
      new TransactionConfirmationError({
        ...failureFields,
        network: "ethereum",
        outcome,
        reason,
      })
    ),
  submission: (
    outcome: TransactionSubmissionOutcome,
    reason: string | null = null
  ) =>
    projectTransactionFailure(
      new TransactionSubmissionError({
        ...failureFields,
        outcome,
        reason,
        refused: false,
      })
    ),
  advance: () =>
    projectTransactionFailure(new TransactionAdvanceError(failureFields)),
};

/** The confidential handoff with its recorded conversions and any action already prepared. */
export const confidentialExecutionFixture = (
  input: ConfidentialTransactionWorkflowInput,
  {
    recorded,
    prepared,
    progress,
  }: Readonly<{
    recorded?: ReadonlyMap<DirectTransaction["id"], DirectTransactionRecord>;
  }> &
    (
      | { readonly prepared?: never; readonly progress?: "rejected" }
      | Readonly<{
          prepared: YieldTransactionWorkflowInput;
          progress?:
            | "approvalSkipped"
            | {
                readonly broadcast: TransactionHash;
                readonly explorerUrl: string;
              }
            | { readonly unconfirmed: DirectTransaction["id"] }
            | { readonly finalize: YieldTransactionWorkflowInput | null };
        }>
    ) = {}
): TransactionExecution => {
  const initial = initializeTransactionWorkflow(input, recorded);
  if (progress === "rejected") {
    return projectTransactionExecution({
      _tag: "PrepareFailed",
      context: initial.context,
      error: new TransactionPrepareError({
        cause: null,
        message: "invalid",
        refused: null,
        retryable: false,
        workflowId: failureFields.workflowId,
      }),
    });
  }
  if (!prepared) return projectTransactionExecution(initial);
  const context = attachPreparedYieldAction({
    context: initial.context,
    prepared,
  });
  if (!progress)
    return projectTransactionExecution({ _tag: "Signing", context });
  if (progress === "approvalSkipped") {
    return projectTransactionExecution({
      _tag: "Signing",
      context: skipCurrentTransactionWorkflowTransaction(context),
    });
  }
  if ("broadcast" in progress) {
    return projectTransactionExecution({
      _tag: "Confirming",
      context: updateCurrentTransactionWorkflowTransaction({
        context,
        update: ({ source }) => ({
          source,
          state: {
            _tag: "Broadcast",
            hash: progress.broadcast,
            link: progress.explorerUrl,
            submitted: true,
          },
        }),
      }),
    });
  }
  if ("unconfirmed" in progress) {
    return projectTransactionExecution({
      _tag: "ConfirmationFailed",
      context,
      error: new TransactionConfirmationError({
        ...failureFields,
        batchId: "yield",
        message: "receipt unavailable",
        network: "ethereum",
        outcome: "Unconfirmed",
        reason: null,
        transactionId: progress.unconfirmed,
      }),
    });
  }
  const finalizing = {
    ...context,
    finalize: {
      done: false,
      position: prepared.transactions.length + input.conversion.length,
    },
  };
  return progress.finalize === null
    ? projectTransactionExecution({ _tag: "Preparing", context: finalizing })
    : projectTransactionExecution({
        _tag: "Signing",
        context: attachPreparedYieldAction({
          context: finalizing,
          prepared: progress.finalize,
        }),
      });
};
