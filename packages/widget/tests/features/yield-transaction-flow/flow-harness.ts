/**
 * A Widget-like world for Plays of the Yield flow (spec §5): a host drawing
 * a page per route (Earn's Stake button and the flow under one key on its
 * routes, by default), a memory Router, the reads a Review makes answered
 * at once, and Executions that never report unless a scenario provides its
 * own, such as `scriptedWorkflows`'.
 */
import type { Connector } from "@wagmi/core";
import { Effect, Layer, Option, Ref, Schema, Stream } from "effect";
import { Command, Component, Router, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import {
  type InstanceSeed,
  WidgetInstanceState,
} from "../../../src/app/widget-instance.ts";
import type { YieldAction } from "../../../src/domain/earn/action-models.ts";
import { ExternalRequest } from "../../../src/domain/earn/external-request.ts";
import { exactDecimal } from "../../../src/domain/finance/exact.ts";
import { Prices } from "../../../src/domain/finance/prices.ts";
import {
  ExternalRequestId,
  SignedTransactionPayload,
} from "../../../src/domain/identity/identifiers.ts";
import type { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import {
  CheckKycStatus,
  KycVerifications,
} from "../../../src/features/kyc/pages.ts";
import { PositionPageHeader } from "../../../src/features/portfolio/components/position-page-header.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import type { TransactionFlowTrail } from "../../../src/features/transaction-flow/views.ts";
import { WalletShareSchema } from "../../../src/features/wallet/components/wallet-key.ts";
import { WalletKey } from "../../../src/features/wallet/views.ts";
import {
  OpenLedgerLiveEarn,
  ReportDone,
  RefreshPositions,
} from "../../../src/features/yield-transaction-flow/components/complete-page.ts";
import {
  PlanConfidentialHandoff,
  PlanReviewConversion,
} from "../../../src/features/yield-transaction-flow/components/confidential-handoff.ts";
import {
  type PreviewYieldAction,
  reviewPageLayers,
} from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import {
  YieldFlowNoDeps,
  YieldFlowRoute,
} from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import { GasTokenBalances } from "../../../src/queries/gas-token-balances/gas-token-balances.ts";
import { ProjectCampaigns } from "../../../src/queries/project-campaigns/project-campaigns.ts";
import { TokenPrices } from "../../../src/queries/token-prices/token-prices.ts";
import { ValidatorsAtAddresses } from "../../../src/queries/validator-directory/validator-directory.ts";
import { YieldKycStatus } from "../../../src/queries/yield-insights/yield-insights.ts";
import { YieldOpportunity } from "../../../src/queries/yield-opportunity/yield-opportunity.ts";
import { YieldPositions } from "../../../src/queries/yield-positions/yield-positions.ts";
import { YieldProviders } from "../../../src/queries/yield-provider/yield-provider.ts";
import { WidgetConfigService } from "../../../src/services/config/widget-config.ts";
import { RichErrorService } from "../../../src/services/errors/rich-error-service.ts";
import { ExternalRequests } from "../../../src/services/external-requests/external-requests.ts";
import { GeoBlockService } from "../../../src/services/geoblocking.ts";
import { HostEvents } from "../../../src/services/host-events/host-events.ts";
import { ExternalNavigation } from "../../../src/services/navigation/external-navigation.ts";
import { TrackingService } from "../../../src/services/tracking/tracking-service.ts";
import { DirectTransactionLedgers } from "../../../src/services/transaction-workflow/direct-transaction-ledgers.ts";
import { TransactionExecutions } from "../../../src/services/transaction-workflow/transaction-executions.ts";
import {
  standaloneTranslator,
  WidgetTranslation,
} from "../../../src/services/translation/widget-translation.ts";
import {
  type WalletOutcomeUnknownError,
  WalletProposalPendingError,
  WalletRequestCancelledError,
} from "../../../src/services/wallet/wallet-errors.ts";
import type {
  WalletSignTransactionInput,
  WalletTransactionResult,
} from "../../../src/services/wallet/wallet-transactions.ts";
import { queryTestLayer } from "../../support/queries.ts";
import { testRouterLayer } from "../../support/router.ts";
import {
  makeTransactionWorkflowKit,
  ownerWalletState,
  type TransactionWorkflowKitOptions,
} from "../../support/transaction-workflow.ts";
import { walletPositions } from "../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../support/wallet.ts";
import { enterIntake, owner, previewedAction, stake } from "./fixtures.ts";

/** Earn's Review of the default stake. */
export const review = YieldFlowRoute.EarnReview({
  search: { intake: enterIntake() },
});

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: YieldFlowRoute },
  Pressed: { to: YieldFlowRoute },
});
type AppMessage = typeof AppMessage.Type;

/** A button that goes to `to`, as a tab or a list row would. */
export const link = (
  h: Html.H<AppMessage>,
  label: string,
  to: YieldFlowRoute
) => h.button.on("click", AppMessage.Pressed({ to })).children(label);

/** Shares a connected wallet with the flow. */
const TestWallet = Component.define({
  name: "Wallet",
  model: WalletShareSchema,
  message: UiSchema.TaggedEnum({ Never: {} }),
  shares: {
    key: WalletKey,
    value: ({ model }) => model,
    schema: WalletShareSchema,
  },
}).make({
  init: () => walletShare(connectedWallet()),
  update: ($) => $.model,
});

/**
 * A Widget-like host for `seed` with a connected wallet, drawing `page` for
 * the Router's route.
 */
export const routedApp = <R>(
  seed: InstanceSeed,
  page: (
    h: Html.H<AppMessage>,
    route: YieldFlowRoute
  ) => View.Content<AppMessage, R>
) => {
  const App = Html.component({
    name: "App",
    props: Schema.Struct({ route: YieldFlowRoute }),
    model: Schema.Struct({ route: YieldFlowRoute }),
    message: AppMessage,
  }).make({
    init: ($) => ({ route: $.props.route }),
    update: {
      ChangedRoute: (_, { route }) => ({ route }),
      Pressed: ($, { to }) =>
        $.run(Router.push(YieldFlowRoute, to).pipe(Command.asNoop)),
    },
    subscriptions: ({ model }) => [
      Router.subscription(YieldFlowRoute, model.route, (route) =>
        AppMessage.ChangedRoute({ route })
      ),
    ],
    view: (h, { route }) => page(h, route),
  });
  const translator = standaloneTranslator();
  return Component.provide(
    Component.provide(App, [
      { provider: WidgetInstanceState, props: () => ({ seed, translator }) },
      TestWallet,
      KycVerifications,
    ]),
    Layer.mergeAll(
      Layer.succeed(WidgetConfigService, seed.service),
      CheckKycStatus.layer,
      Layer.succeed(
        WidgetTranslation,
        WidgetTranslation.of({ translators: Stream.make(translator) })
      ),
      GeoBlockService.layer
    )
  );
};

/** The Commands a confidential vault's Review and Confirm run. */
type ConfidentialPlans = Layer.Layer<
  PlanReviewConversion | PlanConfidentialHandoff
>;

const noConfidentialPlans: ConfidentialPlans = Layer.mergeAll(
  PlanReviewConversion.toLayer(
    Effect.succeed(() => Effect.die("no confidential conversion"))
  ),
  PlanConfidentialHandoff.toLayer(
    Effect.succeed(() => Effect.die("no confidential handoff"))
  )
);

export type AppOptions = Readonly<{
  /** The Review the Stake button opens; Earn's by default. */
  start?: YieldFlowRoute;
  placement?: "page" | "pane";
  /** The Dashboard trail over Earn's flow; none by default. */
  trail?: TransactionFlowTrail | null;
  plans?: ConfidentialPlans;
  /** Keeps the flow drawn once it left, as a page's exit animation does. */
  exiting?: boolean;
}>;

/** The flow, previewing with `preview`. */
export const flowOf = (
  preview: Layer.Layer<PreviewYieldAction>,
  plans: ConfidentialPlans = noConfidentialPlans
) =>
  Component.provide(YieldFlowNoDeps, [
    preview,
    ...reviewPageLayers,
    OpenLedgerLiveEarn.layer,
    ReportDone.layer,
    RefreshPositions.layer,
    plans,
  ]);

/**
 * Earn's Stake button, which opens `start`'s Review, and the flow under one
 * key on its routes, previewing with `preview`. A position's own page is the
 * same button, and its flow runs under the position page's header, as in the
 * Dashboard.
 */
export const app = (
  preview: Layer.Layer<PreviewYieldAction>,
  seed: InstanceSeed,
  {
    start = review,
    placement = "page",
    trail = null,
    plans,
    exiting = false,
  }: AppOptions = {}
) => {
  const Flow = flowOf(preview, plans);
  return routedApp(seed, (h, route) => {
    const outside = route._tag === "Earn" || route._tag === "PositionDetails";
    return outside && !exiting
      ? link(h, "Stake", start)
      : h.div.children(
          outside && link(h, "Stake", start),
          "integrationId" in route.params &&
            PositionPageHeader(h, {
              key: "position-page-header",
              props: { back: "History", title: null },
            }),
          Flow(h, { key: "flow", props: { route, owner, placement, trail } })
        );
  });
};

/** Executions that never report: Steps stays on its first page. */
const pendingExecutions = Layer.succeed(
  TransactionExecutions,
  TransactionExecutions.of({
    run: () => Stream.never,
    retry: () => Effect.void,
    walletRequest: () => Stream.make("Unsent" as const),
  })
);

/** A query fetcher answering `value` for any args. */
export const answering = <A>(value: A) =>
  Effect.succeed(() => Effect.succeed(value));

/** The reads a Review and Complete make, answered at once. */
const flowQueries = Layer.mergeAll(
  YieldOpportunity.toLayer(answering(stake)),
  YieldProviders.toLayer(answering(new Map())),
  ProjectCampaigns.toLayer(answering([])),
  ValidatorsAtAddresses.toLayer(answering([])),
  YieldKycStatus.toLayer(Effect.succeed(() => Effect.die("no KYC read"))),
  GasTokenBalances.toLayer(
    answering([
      { token: stake.token, amount: exactDecimal("10"), availableYields: [] },
    ])
  ),
  TokenPrices.toLayer(answering(new Prices(new Map()))),
  YieldPositions.toLayer(answering(walletPositions([])))
);

/** The memory history a scenario moves through, as the back button would. */
export type TestHistory = Router.History & {
  readonly entries: () => ReadonlyArray<string>;
  readonly index: () => number;
};

/**
 * Runs a scenario's body in a Widget-like world: memory history, the flow's
 * services and the test host, with `pageQueries` answering the reads of the
 * pages a scenario draws besides the flow's (the query cache reads its
 * fetchers from here). Executions never report unless the body provides its
 * own `TransactionExecutions`. The body also reads the events tracked.
 */
export const scenarioOver =
  <Q>(pageQueries: Layer.Layer<Q>) =>
  <A, E, R>(
    body: (
      history: TestHistory,
      tracked: () => ReadonlyArray<string>
    ) => Effect.Effect<A, E, R>
  ) => {
    const history = Router.memoryHistory("/");
    const tracked: Array<string> = [];
    return body(history, () => tracked).pipe(
      Effect.provide(
        Layer.mergeAll(
          testRouterLayer({ routes: YieldFlowRoute, history }),
          queryTestLayer(Layer.merge(flowQueries, pageQueries)),
          pendingExecutions,
          DirectTransactionLedgers.layer,
          RichErrorService.layer,
          // The host lets the widget go on.
          HostEvents.layer(new EventTarget()),
          Layer.succeed(
            ExternalNavigation,
            ExternalNavigation.of({
              assign: () => Effect.void,
              openTab: () => Effect.void,
            })
          ),
          TrackEvent.layer.pipe(
            Layer.provideMerge(
              Layer.succeed(
                TrackingService,
                TrackingService.of({
                  trackEvent: ({ event }) =>
                    Effect.sync(() => tracked.push(event)),
                  trackPageView: () => Effect.void,
                })
              )
            )
          )
        ).pipe(Layer.provideMerge(TestHost.layer()))
      ),
      Effect.scoped
    );
  };

/** A scenario drawing only Earn's Stake button and the flow. */
export const scenario = scenarioOver(Layer.empty);

/** How the wallet answers a signature request. */
export type WalletAnswer = Effect.Effect<
  WalletTransactionResult,
  | WalletOutcomeUnknownError
  | WalletProposalPendingError
  | WalletRequestCancelledError
>;

/** The wallet signs, for the API to broadcast. */
export const signed: WalletAnswer = Effect.succeed({
  broadcasted: false,
  signedTx: SignedTransactionPayload.make("0xsigned"),
});

/** A host's wallet holds the transaction, to broadcast it later. */
export const heldByHost: WalletAnswer = Effect.succeed({
  externalId: ExternalRequestId.make("host-request"),
});

/** The Safe's owners have not approved the proposal when polling ends. */
export const proposed: WalletAnswer = Effect.fail(
  new WalletProposalPendingError()
);

/** The user turns the request down in the wallet. */
export const cancelled: WalletAnswer = Effect.fail(
  new WalletRequestCancelledError({ operation: "transaction" })
);

/**
 * Executions over the real Transaction Workflow service for `scope`'s
 * wallet, with the Yield API operations Review and Steps call: the wallet
 * answers each request with the next of `answers` (signing once they run
 * out), and the API confirms every transaction, unless `confirms` is false:
 * they then stay unconfirmed. A request the host holds is registered and
 * never settles. Records the wallet's
 * requests, the previews asked for (none are answered), the workflows
 * started and ended, and the Held Hashes registered.
 */
export const scriptedWorkflows = Effect.fn("scriptedWorkflows")(function* (
  answers: ReadonlyArray<WalletAnswer>,
  scope: WalletScopeKey = owner,
  {
    confirms = true,
    action = previewedAction(),
    connector,
    ...confidential
  }: Readonly<{
    confirms?: boolean;
    /** The action signed, which the API reads back with what it confirmed. */
    action?: YieldAction;
    /** The wallet's connector; one no reader looks at by default. */
    connector?: Connector;
  }> &
    Pick<TransactionWorkflowKitOptions, "evmRpc" | "zama"> = {}
) {
  const queued = yield* Ref.make(answers);
  const requests = yield* Ref.make<ReadonlyArray<string>>([]);
  const heldHashes = yield* Ref.make<ReadonlyArray<string>>([]);
  const previews = yield* Ref.make(0);
  const confirmed = yield* Ref.make<ReadonlyArray<string>>([]);
  const kit = yield* makeTransactionWorkflowKit({
    ...confidential,
    wallet: ownerWalletState(scope, connector),
    yieldResources: {
      getActivityAction: (id) =>
        Effect.map(Ref.get(confirmed), (ids) =>
          Option.some({
            ...action,
            id,
            status: "WAITING_FOR_NEXT" as const,
            transactions: action.transactions.map((transaction) =>
              ids.includes(transaction.id)
                ? { ...transaction, status: "CONFIRMED" as const }
                : transaction
            ),
          })
        ),
    },
    signing: {
      signTransaction: (input: WalletSignTransactionInput) =>
        Ref.update(requests, (ids) => [...ids, input.txMeta.txId]).pipe(
          Effect.andThen(
            Ref.modify(queued, ([next, ...rest]) => [next ?? signed, rest])
          ),
          Effect.flatten
        ),
    },
    externalRequests: ExternalRequests.of({
      awaitOutcome: () => Effect.never,
      refresh: Effect.void,
      snapshots: () => Stream.die("scriptedWorkflows: no snapshots"),
    }),
    yieldOperations: {
      reportExternalTransaction: ({ externalId }) =>
        Effect.succeed({
          error: null,
          explorerUrl: null,
          external: ExternalRequest.cases.Pending.make({ id: externalId }),
          hash: null,
          status: "WAITING_FOR_SIGNATURE",
        } as never),
      previewAction: () =>
        Ref.update(previews, (count) => count + 1).pipe(
          Effect.andThen(Effect.die("scriptedWorkflows: no preview"))
        ),
      submitSignedTransaction: () =>
        Effect.succeed({
          explorerUrl: null,
          hash: null,
          status: "BROADCASTED",
        } as never),
      submitTransactionHash: () =>
        Effect.succeed({
          explorerUrl: null,
          hash: null,
          status: "BROADCASTED",
        } as never),
      submitTransactionHashInBackground: ({ payload }) =>
        Ref.update(heldHashes, (hashes) => [...hashes, payload.hash]).pipe(
          Effect.as({
            explorerUrl: null,
            hash: payload.hash,
            status: "BROADCASTED",
          } as never)
        ),
      getTransactionStatus: ({ transactionId }) =>
        Ref.update(confirmed, (ids) =>
          confirms ? [...ids, transactionId] : ids
        ).pipe(
          Effect.as({
            explorerUrl: null,
            status: confirms ? "CONFIRMED" : "BROADCASTED",
          } as never)
        ),
    },
  });
  const workflows = (
    tag: "TransactionWorkflowStarted" | "TransactionWorkflowEnded"
  ) =>
    Effect.map(
      kit.published,
      (events) => events.filter((event) => event._tag === tag).length
    );
  return {
    /** `TransactionExecutions` and the operations the flow's Commands call. */
    services: yield* Layer.build(
      TransactionExecutions.layer.pipe(Layer.provideMerge(kit.layer))
    ),
    requests: Ref.get(requests),
    heldHashes: Ref.get(heldHashes),
    previews: Ref.get(previews),
    started: workflows("TransactionWorkflowStarted"),
    ended: workflows("TransactionWorkflowEnded"),
  } as const;
});

export const confirm = HtmlLocator.role("button", { name: "Confirm" });
export const stakeButton = HtmlLocator.role("button", { name: "Stake" });
export const steps = Locator.testId("yield-steps");
export const complete = Locator.testId("yield-complete");
