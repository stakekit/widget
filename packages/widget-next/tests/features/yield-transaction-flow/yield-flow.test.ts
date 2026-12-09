/**
 * The Yield flow's Review scenarios from the transaction-flow lifetimes
 * prototype (spec §5): Stories of the Flow Session's rules, and Plays of
 * the flow under a memory Router with fake queries and a fake preview.
 */
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Ref, Schema, Stream } from "effect";
import { TestClock } from "effect/testing";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, Story, TestHost } from "effect/ui/testing";

import { exactDecimal } from "#legacy/domain/finance/exact.ts";
import { Prices } from "#legacy/domain/finance/prices.ts";
import { WalletAddress } from "#legacy/domain/identity/identifiers.ts";
import { WalletScopeKey } from "#legacy/domain/wallet/wallet-scope.ts";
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
import { PlanConfidentialHandoff } from "../../../src/features/yield-transaction-flow/components/confidential-handoff.ts";
import {
  PreviewYieldAction,
  reviewPageLayers,
} from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import {
  FinishFlow,
  RetryExecution,
  YieldFlowMessage,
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
import { instanceSeed } from "../../support/instance-seed.ts";
import { queryTestLayer } from "../../support/queries.ts";
import { connectedWallet, walletShare } from "../../support/wallet.ts";
import {
  enterFlow,
  enterIntake,
  owner,
  previewedAction,
  stake,
  subject,
} from "./fixtures.ts";

const intake = enterFlow();
const review = YieldFlowRoute.EarnReview({
  search: { intake: enterIntake() },
});
const action = previewedAction();

describe("Flow Session", () => {
  it.effect("refuses a second confirmation while a Handoff is held", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, { route: review, owner });

      s.send(
        YieldFlowMessage.ConfirmedReview({ action, preparation: null, subject })
      ).expectExact(Router.Push);
      assert.deepStrictEqual(s.model.handoff, {
        _tag: "Waiting",
        id: 0,
        source: { _tag: "Action", action },
      });
      s.resolve(Router.Push, "navigated");

      s.send(
        YieldFlowMessage.ConfirmedReview({ action, preparation: null, subject })
      ).expectNone();
      assert.strictEqual(s.model.handoff?.id, 0);
      assert.strictEqual(s.model.nextHandoff, 1);
    })
  );

  it.effect("releases the Waiting Handoff when Steps is blocked", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, { route: review, owner });

      s.send(
        YieldFlowMessage.ConfirmedReview({ action, preparation: null, subject })
      );
      s.resolve(Router.Push, "blocked");

      assert.deepStrictEqual(s.model.handoff, null);
      s.send(
        YieldFlowMessage.ConfirmedReview({ action, preparation: null, subject })
      ).expectExact(Router.Push);
      assert.deepStrictEqual(s.model.handoff, {
        _tag: "Waiting",
        id: 1,
        source: { _tag: "Action", action },
      });
      s.resolve(Router.Push, "navigated");
    })
  );

  it.effect("runs the Handoff on Steps and starts clean back on Review", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, { route: review, owner });

      s.send(
        YieldFlowMessage.ConfirmedReview({ action, preparation: null, subject })
      );
      s.resolve(Router.Push, "navigated");
      s.send(
        YieldFlowMessage.ChangedRoute({ route: YieldFlowRoute.EarnSteps() })
      );
      assert.strictEqual(s.model.handoff?._tag, "Running");

      s.send(YieldFlowMessage.ChangedRoute({ route: review }));
      assert.isNull(s.model.handoff);
      assert.deepStrictEqual(s.model.intake, intake);
    })
  );

  it.effect("takes the new intake when another Start arrives at Review", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, { route: review, owner });
      s.send(
        YieldFlowMessage.ChangedRoute({
          route: YieldFlowRoute.EarnReview({
            search: { intake: enterIntake("2") },
          }),
        })
      );
      assert.deepStrictEqual(s.model.intake, enterFlow("2"));
    })
  );

  it.effect("leaves for Earn when mounted on Steps without a Session", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, {
        route: YieldFlowRoute.EarnSteps(),
        owner,
      });

      s.expectExact(Router.Replace);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        route: YieldFlowRoute.Earn(),
      });
      s.resolve(Router.Replace, "navigated");
    })
  );

  it.effect("leaves for Earn when Review has no intake", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, {
        route: YieldFlowRoute.EarnReview(),
        owner,
      });

      s.expectExact(Router.Replace).resolve(Router.Replace, "navigated");
    })
  );

  it.effect("leaves for Earn when another wallet is connected", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, {
        route: review,
        owner: new WalletScopeKey({
          address: WalletAddress.make(
            "0x0000000000000000000000000000000000000001"
          ),
          network: "ethereum",
        }),
      });

      s.expectExact(Router.Replace).resolve(Router.Replace, "navigated");
    })
  );
});

type PreviewCounts = Readonly<{ started: number; interrupted: number }>;

/** A preview that takes a second, counting starts and interruptions. */
const previewFake = (counts: Ref.Ref<PreviewCounts>) =>
  PreviewYieldAction.toLayer(
    Effect.succeed(() =>
      Ref.update(counts, (c) => ({ ...c, started: c.started + 1 })).pipe(
        Effect.andThen(Effect.sleep("1 second")),
        Effect.as({ _tag: "Previewed" as const, action }),
        Effect.onInterrupt(() =>
          Ref.update(counts, (c) => ({ ...c, interrupted: c.interrupted + 1 }))
        )
      )
    )
  );

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: YieldFlowRoute },
  PressedStake: {},
});

/** Earn's Stake button, and the flow under one key on its routes. */
const app = (counts: Ref.Ref<PreviewCounts>, seed: InstanceSeed) => {
  const Flow = Component.provide(YieldFlowNoDeps, [
    previewFake(counts),
    ...reviewPageLayers,
    RetryExecution.layer,
    FinishFlow.layer,
    OpenLedgerLiveEarn.layer,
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

/** Executions that never report: Steps stays on its first page. */
const pendingExecutions = Layer.succeed(
  TransactionExecutions,
  TransactionExecutions.of({
    run: () => Stream.never,
    retry: () => Effect.void,
  })
);

const answering = <A>(value: A) => Effect.succeed(() => Effect.succeed(value));

/** The reads a Review makes, answered at once. */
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

/** A Widget-like world per scenario: memory history, services, host. */
const scenario = <A, E, R>(
  body: (
    history: ReturnType<typeof Router.memoryHistory>,
    counts: Ref.Ref<PreviewCounts>
  ) => Effect.Effect<A, E, R>
) => {
  const history = Router.memoryHistory("/");
  return Effect.gen(function* () {
    const counts = yield* Ref.make<PreviewCounts>({
      started: 0,
      interrupted: 0,
    });
    return yield* body(history, counts);
  }).pipe(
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

const confirm = HtmlLocator.role("button", { name: "Confirm" });
const stakeButton = HtmlLocator.role("button", { name: "Stake" });
const steps = Locator.testId("yield-steps");

describe("Yield flow", () => {
  it.effect("leaving Review interrupts its preview", () =>
    scenario((history, counts) =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key" });
        const play = yield* HtmlPlay.make(
          app(counts, seed),
          Router.props(YieldFlowRoute)
        );
        yield* play.click(stakeButton);
        yield* TestHost.settle;
        assert.deepStrictEqual(yield* Ref.get(counts), {
          started: 1,
          interrupted: 0,
        });

        history.go(-1);
        yield* play.expect(stakeButton).toHaveCount(1);
        assert.deepStrictEqual(yield* Ref.get(counts), {
          started: 1,
          interrupted: 1,
        });
      })
    )
  );

  it.effect("confirming hands off once and opens Steps", () =>
    scenario((history, counts) =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key" });
        const play = yield* HtmlPlay.make(
          app(counts, seed),
          Router.props(YieldFlowRoute)
        );
        yield* play.click(stakeButton);
        yield* TestHost.settle;
        yield* TestClock.adjust("1 second");
        yield* play.expect(confirm).toBeDisabled(false);
        yield* play.click(confirm);

        yield* play.expect(steps).toHaveCount(1);
        assert.deepStrictEqual(history.entries(), [
          "/",
          YieldFlowRoute.print(review),
          "/steps",
        ]);
      })
    )
  );

  it.effect(
    "Back from Steps starts Review clean, and Forward into Steps leaves for Earn",
    () =>
      scenario((history, counts) =>
        Effect.gen(function* () {
          const seed = yield* instanceSeed({ apiKey: "key" });
          const play = yield* HtmlPlay.make(
            app(counts, seed),
            Router.props(YieldFlowRoute)
          );
          yield* play.click(stakeButton);
          yield* TestHost.settle;
          yield* TestClock.adjust("1 second");
          yield* play.click(confirm);
          yield* play.expect(steps).toHaveCount(1);

          // Back to Review: a fresh preview, and no Handoff left to run.
          history.go(-1);
          yield* play.expect(confirm).toHaveCount(1);
          yield* TestHost.settle;
          assert.strictEqual((yield* Ref.get(counts)).started, 2);

          // Forward into the ended Steps: nothing to run, so Earn.
          history.go(1);
          yield* play.expect(stakeButton).toHaveCount(1);
          assert.strictEqual(history.entries().at(-1), "/");
        })
      )
  );
});
