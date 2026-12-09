/**
 * A Widget-like world for Plays of the Yield flow (spec §5): Earn's Stake
 * button and the flow under one key on its routes, a memory Router, the
 * reads a Review makes answered at once, and Executions that never report
 * unless a scenario provides its own.
 */
import { Effect, Layer, Schema, Stream } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { exactDecimal } from "#legacy/domain/finance/exact.ts";
import { Prices } from "#legacy/domain/finance/prices.ts";
import { GeoBlockService } from "#legacy/services/geoblocking.ts";
import { TrackingService } from "#legacy/services/tracking/tracking-service.ts";

import {
  type InstanceSeed,
  WidgetInstanceState,
} from "../../../src/app/widget-instance.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import { WalletShareSchema } from "../../../src/features/wallet/components/wallet-key.ts";
import { WalletKey } from "../../../src/features/wallet/views.ts";
import { OpenLedgerLiveEarn } from "../../../src/features/yield-transaction-flow/components/complete-page.ts";
import {
  PlanConfidentialHandoff,
  PlanReviewConversion,
} from "../../../src/features/yield-transaction-flow/components/confidential-handoff.ts";
import {
  type PreviewYieldAction,
  reviewPageLayers,
} from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import {
  FinishFlow,
  RetryExecution,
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
import { ExternalNavigation } from "../../../src/services/navigation/external-navigation.ts";
import { TransactionExecutions } from "../../../src/services/transaction-workflow/transaction-executions.ts";
import {
  standaloneTranslator,
  WidgetTranslation,
} from "../../../src/services/translation/widget-translation.ts";
import { queryTestLayer } from "../../support/queries.ts";
import { connectedWallet, walletShare } from "../../support/wallet.ts";
import { enterIntake, owner, stake } from "./fixtures.ts";

/** Earn's Review of the default stake. */
export const review = YieldFlowRoute.EarnReview({
  search: { intake: enterIntake() },
});

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: YieldFlowRoute },
  PressedStake: {},
});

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
 * Earn's Stake button, and the flow under one key on its routes, previewing
 * with `preview`.
 */
export const app = (
  preview: Layer.Layer<PreviewYieldAction>,
  seed: InstanceSeed
) => {
  const Flow = Component.provide(YieldFlowNoDeps, [
    preview,
    ...reviewPageLayers,
    RetryExecution.layer,
    FinishFlow.layer,
    OpenLedgerLiveEarn.layer,
    PlanReviewConversion.toLayer(
      Effect.succeed(() => Effect.die("no confidential conversion"))
    ),
    PlanConfidentialHandoff.toLayer(
      Effect.succeed(() => Effect.die("no confidential handoff"))
    ),
  ]);
  const App = Html.component({
    name: "App",
    props: Schema.Struct({ route: YieldFlowRoute }),
    model: Schema.Struct({ route: YieldFlowRoute }),
    message: AppMessage,
  }).make({
    init: ($) => ({ route: $.props.route }),
    update: {
      ChangedRoute: (_, { route }) => ({ route }),
      PressedStake: ($) =>
        $.run(Router.push(YieldFlowRoute, review).pipe(Command.asNoop)),
    },
    subscriptions: ({ model }) => [
      Router.subscription(YieldFlowRoute, model.route, (route) =>
        AppMessage.ChangedRoute({ route })
      ),
    ],
    view: (h, { route }) =>
      route._tag === "Earn"
        ? h.button.on("click", AppMessage.PressedStake()).children("Stake")
        : Flow(h, { key: "flow", props: { route, owner } }),
  });
  const translator = standaloneTranslator();
  return Component.provide(
    Component.provide(App, [
      { provider: WidgetInstanceState, props: () => ({ seed, translator }) },
      TestWallet,
    ]),
    Layer.mergeAll(
      Layer.succeed(WidgetConfigService, seed.service),
      Layer.succeed(
        WidgetTranslation,
        WidgetTranslation.of({ translators: Stream.make(translator) })
      ),
      GeoBlockService.layer
    )
  );
};

/** Executions that never report: Steps stays on its first page. */
const pendingExecutions = Layer.succeed(
  TransactionExecutions,
  TransactionExecutions.of({
    run: () => Stream.never,
    retry: () => Effect.void,
  })
);

const answering = <A>(value: A) => Effect.succeed(() => Effect.succeed(value));

/** The reads a Review and Complete make, answered at once. */
const queries = queryTestLayer(
  Layer.mergeAll(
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
    YieldPositions.toLayer(answering({ items: [] }))
  )
);

/** The memory history a scenario moves through, as the back button would. */
export type TestHistory = Router.History & {
  readonly entries: () => ReadonlyArray<string>;
};

/**
 * Runs `body` in a Widget-like world: memory history, the flow's services
 * and the test host. Executions never report unless `body` provides its own
 * `TransactionExecutions`.
 */
export const scenario = <A, E, R>(
  body: (history: TestHistory) => Effect.Effect<A, E, R>
) => {
  const history = Router.memoryHistory("/");
  return body(history).pipe(
    Effect.provide(
      Layer.mergeAll(
        Router.memory({ routes: YieldFlowRoute, history, restore: false }),
        queries,
        pendingExecutions,
        RichErrorService.layer,
        Layer.succeed(
          ExternalNavigation,
          ExternalNavigation.of({
            assign: () => Effect.void,
            openTab: () => Effect.void,
          })
        ),
        Layer.succeed(
          TrackingService,
          TrackingService.of({
            trackEvent: () => Effect.void,
            trackPageView: () => Effect.void,
          })
        ),
        TrackEvent.toLayer(Effect.succeed(() => Effect.void))
      ).pipe(Layer.provideMerge(TestHost.layer()))
    ),
    Effect.scoped
  );
};

export const confirm = HtmlLocator.role("button", { name: "Confirm" });
export const stakeButton = HtmlLocator.role("button", { name: "Stake" });
export const steps = Locator.testId("yield-steps");
export const complete = Locator.testId("yield-complete");
