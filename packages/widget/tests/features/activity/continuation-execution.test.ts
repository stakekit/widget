/**
 * The Yield Action Continuation (spec §5) through the real Transaction
 * Workflow: Plays of an action's details as Activity opens them, under a
 * memory Router, the flow inside them running a wallet each scenario
 * scripts. Closes Review's two Activity-continuation cases (a fresh action
 * hands off, an expired one is refused) and the continuation cases of the
 * old `yield-flow-operations.test.ts`.
 */
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Duration, Effect, Layer, Ref, Schema } from "effect";
import { Reactivity } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import type { YieldAction } from "../../../src/domain/earn/action-models.ts";
import {
  ActionId,
  TransactionHash,
  TransactionId,
} from "../../../src/domain/identity/identifiers.ts";
import { ActivityActionPage } from "../../../src/features/activity/components/action-page.ts";
import { ActivityFilter } from "../../../src/features/activity/pages.ts";
import { YieldFlowRoute } from "../../../src/features/yield-transaction-flow/views.ts";
import {
  ActivityAction,
  ActivityCount,
  ActivityHistory,
  BorrowActivityAction,
} from "../../../src/queries/activity-history/activity-history.ts";
import { BorrowIntegrations } from "../../../src/queries/borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../../../src/queries/borrow-markets/borrow-markets.ts";
import { resourceInvalidationKeys } from "../../../src/services/resource-invalidation.ts";
import { walletScopeFromState } from "../../../src/services/wallet/wallet-scope-adapter.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../fixtures/index.ts";
import { pendingExternalRequestsStub } from "../../support/external-requests.ts";
import { instanceSeed } from "../../support/instance-seed.ts";
import { connectedWallet } from "../../support/wallet.ts";
import { stake } from "../yield-transaction-flow/fixtures.ts";
import {
  answering,
  cancelled,
  complete,
  heldByHost,
  link,
  routedApp,
  scenarioOver,
  scriptedWorkflows,
  signed,
  steps,
  type WalletAnswer,
} from "../yield-transaction-flow/flow-harness.ts";

/** The Wallet Scope of the wallet the harness connects. */
const scope = walletScopeFromState(connectedWallet())!;
const actionId = ActionId.make("waiting-stake");
const details = YieldFlowRoute.ActivityAction({ params: { actionId } });

/** How long an action waits for its next transaction (a week). */
const continuationWindow = Duration.hours(168);

/**
 * A stake of the wallet's, created at the test clock's start, whose approval
 * confirmed and whose stake waits for a signature.
 */
const waitingStake: YieldAction = yieldApiActionFixture({
  id: actionId,
  address: scope.address,
  yieldId: stake.id,
  status: "WAITING_FOR_NEXT",
  amount: "1",
  createdAt: DateTime.makeUnsafe(0),
  transactions: [
    yieldApiTransactionFixture({
      id: "transaction-0",
      type: "APPROVAL",
      status: "CONFIRMED",
      stepIndex: 0,
      hash: Schema.decodeSync(TransactionHash)(
        "0x03fa9b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7ee314"
      ),
    }),
    yieldApiTransactionFixture({
      id: "transaction-1",
      type: "STAKE",
      status: "WAITING_FOR_SIGNATURE",
      stepIndex: 1,
      unsignedTransaction: "unsigned-1",
      gasEstimate: JSON.stringify({ amount: "0.001", token: stake.token }),
    }),
  ],
});

const unread = (query: string) =>
  Effect.succeed(() => Effect.die(`no ${query} read`));

/** `waitingStake` paid to `receiverAddress`. */
const paidTo = (receiverAddress: string): YieldAction => ({
  ...waitingStake,
  rawArguments: { amount: "1", receiverAddress },
});

/** The wallet's Activity, for a scenario: one feed holding what `feed` does. */
const activityReading = (feed: Effect.Effect<YieldAction>) =>
  Layer.mergeAll(
    ActivityCount.toLayer(answering({ yield: 1, borrow: 0 })),
    ActivityHistory.toLayer(
      Effect.succeed(() =>
        Effect.map(feed, (action) => ({
          actions: [{ _tag: "yield" as const, action }],
          total: 1,
          borrowUnavailable: false,
          next: null,
        }))
      )
    ),
    ActivityAction.toLayer(unread("ActivityAction")),
    BorrowActivityAction.toLayer(unread("BorrowActivityAction")),
    BorrowMarkets.toLayer(unread("BorrowMarkets")),
    BorrowIntegrations.toLayer(unread("BorrowIntegrations"))
  );

const activityOf = (action: YieldAction) =>
  activityReading(Effect.succeed(action));

const ActionPage = Component.provide(ActivityActionPage, [ActivityFilter]);

/** A scenario whose wallet's Activity holds `waitingStake`. */
const activityScenario = scenarioOver(activityOf(waitingStake));

/**
 * Activity's world over the real Transaction Workflow, the wallet answering
 * with `answers`: Earn links to Activity, Activity to the waiting stake's
 * details, which run its continuation through its Steps and Complete.
 */
const openWaitingStake = Effect.fn("openWaitingStake")(function* (
  answers: ReadonlyArray<WalletAnswer> = [],
  placement: "page" | "pane" = "page",
  action: YieldAction = waitingStake
) {
  const workflows = yield* scriptedWorkflows(answers, scope, { action });
  const external = yield* pendingExternalRequestsStub();
  const seed = yield* instanceSeed({ apiKey: "key" });
  const play = yield* HtmlPlay.make(
    routedApp(seed, (h, route) => {
      switch (route._tag) {
        case "ActivityAction":
        case "ActivityActionSteps":
        case "ActivityActionComplete":
          return ActionPage(h, {
            key: `activity:${route.params.actionId}`,
            props: {
              target: { _tag: "yield", actionId: route.params.actionId },
              route,
              owner: scope,
              placement,
            },
          });
        case "Activity":
          return link(h, "Open action", details);
        default:
          return link(h, "Activity", YieldFlowRoute.Activity());
      }
    }),
    Router.props(YieldFlowRoute)
  ).pipe(Effect.provide(workflows.services), Effect.provide(external.layer));
  yield* play.click(activityLink);
  yield* play.click(openAction);
  yield* play.expect(receipt).toHaveCount(1);
  return { play, ...workflows } as const;
});

const activityLink = HtmlLocator.role("button", { name: "Activity" });
const openAction = HtmlLocator.role("button", { name: "Open action" });
const receipt = Locator.testId("activity-details-receipt");
const continueButton = HtmlLocator.role("button", { name: "Continue" });
const leave = HtmlLocator.role("button", { name: "Leave" });
const retry = HtmlLocator.role("button", { name: "Try again" });
const confirmLeave = Locator.inside(
  HtmlLocator.role("alertdialog"),
  HtmlLocator.role("button", { name: "Leave" })
);

describe("Continuing an Activity action", () => {
  it.effect.each(["page", "pane"] as const)(
    "hands a fresh action off from the receipt to Complete once, signing only what waits (%s)",
    (placement) =>
      activityScenario((history) =>
        Effect.gen(function* () {
          const { play, requests, previews, started } = yield* openWaitingStake(
            [],
            placement
          );

          yield* play.click(Locator.inside(receipt, continueButton));
          yield* play.expect(complete).toHaveCount(1);
          yield* play.expect(receipt).toBeAbsent();
          // The action itself runs: nothing is previewed, the confirmed
          // approval is not asked for again.
          assert.deepStrictEqual(yield* requests, ["transaction-1"]);
          assert.strictEqual(yield* previews, 0);
          assert.strictEqual(yield* started, 1);
          // Steps was replaced by Complete on the same Execution.
          assert.deepStrictEqual(history.entries(), [
            "/",
            "/activity",
            `/activity/${actionId}`,
            `/activity/${actionId}/complete`,
          ]);

          // Complete's call finishes on Activity, back past the action.
          yield* play.click(continueButton);
          yield* play.expect(openAction).toHaveCount(1);
          assert.strictEqual(history.index(), 1);
        })
      )
  );

  it.effect(
    "continues again in a new Execution from the details after Back",
    () =>
      activityScenario((history) =>
        Effect.gen(function* () {
          const { play, requests, started, ended } = yield* openWaitingStake([
            cancelled,
          ]);
          yield* play.click(continueButton);
          yield* play.expect(retry).toHaveCount(1);

          // The approval it holds was sent, so leaving asks first; leaving
          // ends the Execution on the action's details.
          history.go(-1);
          yield* play.click(confirmLeave);
          yield* play.expect(receipt).toHaveCount(1);
          yield* play.expect(steps).toBeAbsent();
          assert.strictEqual(yield* ended, 1);

          yield* play.click(continueButton);
          yield* play.expect(complete).toHaveCount(1);
          assert.deepStrictEqual(yield* requests, [
            "transaction-1",
            "transaction-1",
          ]);
          assert.strictEqual(yield* started, 2);
        })
      )
  );

  it.effect(
    "joins the request still open in the wallet when continued again",
    () =>
      activityScenario(() =>
        Effect.gen(function* () {
          const { play, requests, started } = yield* openWaitingStake([
            Effect.never,
          ]);
          yield* play.click(continueButton);
          yield* TestHost.settle;
          yield* play.click(leave);
          yield* play.click(confirmLeave);
          yield* play.expect(receipt).toHaveCount(1);

          yield* play.click(continueButton);
          yield* play.expect(steps).toHaveCount(1);
          yield* TestHost.settle;
          assert.strictEqual(yield* started, 2);
          assert.deepStrictEqual(yield* requests, ["transaction-1"]);
        })
      )
  );

  it.effect.each(["page", "pane"] as const)(
    "goes back to the action's details, unasked, once the host holds its step (%s)",
    (placement) =>
      activityScenario((history) =>
        Effect.gen(function* () {
          const { play, requests, previews, ended } = yield* openWaitingStake(
            [heldByHost],
            placement
          );
          yield* play.click(continueButton);
          yield* TestHost.settle;
          yield* play
            .expect(steps)
            .toHaveText(/You can leave and continue from Activity/);

          yield* Router.Back.make().effect;
          yield* play.expect(receipt).toHaveCount(1);
          yield* play.expect(steps).toBeAbsent();
          yield* play.expect(confirmLeave).toBeAbsent();
          assert.strictEqual(
            history.entries()[history.index()],
            `/activity/${actionId}`
          );
          assert.deepStrictEqual(yield* requests, ["transaction-1"]);
          assert.strictEqual(yield* previews, 0);
          assert.strictEqual(yield* ended, 1);
        })
      )
  );

  /** `waitingStake` in `status`, with one transaction in each of `statuses`. */
  const stakeWith = (
    status: YieldAction["status"],
    statuses: ReadonlyArray<YieldAction["transactions"][number]["status"]>
  ): YieldAction => {
    const [, unsigned] = waitingStake.transactions;
    return {
      ...waitingStake,
      status,
      transactions: statuses.map((transactionStatus, stepIndex) => ({
        ...unsigned!,
        id: TransactionId.make(`transaction-${stepIndex}`),
        status: transactionStatus,
        stepIndex,
      })),
    };
  };
  const refreshActivity = Reactivity.invalidate(
    resourceInvalidationKeys.activity(scope)
  );

  it.effect(
    "continues again from what Activity shows since, asking only for the step left",
    () => {
      const twoSteps = stakeWith("WAITING_FOR_NEXT", [
        "WAITING_FOR_SIGNATURE",
        "WAITING_FOR_SIGNATURE",
      ]);
      const feed = Ref.makeUnsafe(twoSteps);
      return scenarioOver(activityReading(Ref.get(feed)))(() =>
        Effect.gen(function* () {
          const { play, requests } = yield* openWaitingStake(
            [signed, cancelled],
            "page",
            twoSteps
          );
          yield* play.click(continueButton);
          yield* play.expect(retry).toHaveCount(1);
          yield* play.click(leave);
          yield* play.click(confirmLeave);
          yield* play.expect(receipt).toHaveCount(1);

          yield* Ref.set(
            feed,
            stakeWith("WAITING_FOR_NEXT", [
              "CONFIRMED",
              "WAITING_FOR_SIGNATURE",
            ])
          );
          yield* refreshActivity;
          yield* TestHost.settle;
          yield* play.click(continueButton);
          yield* play.expect(complete).toHaveCount(1);
          assert.deepStrictEqual(yield* requests, [
            "transaction-0",
            "transaction-1",
            "transaction-1",
          ]);
        })
      );
    }
  );

  it.effect.each(["page", "pane"] as const)(
    "offers Continue only while the action, as Activity shows it, waits for a step (%s)",
    (placement) => {
      const feed = Ref.makeUnsafe(waitingStake);
      return scenarioOver(activityReading(Ref.get(feed)))(() =>
        Effect.gen(function* () {
          const { play } = yield* openWaitingStake([heldByHost], placement);
          yield* play.click(continueButton);
          yield* TestHost.settle;
          yield* Router.Back.make().effect;
          yield* play.expect(continueButton).toHaveCount(1);

          yield* Ref.set(
            feed,
            stakeWith("SUCCESS", ["CONFIRMED", "CONFIRMED"])
          );
          yield* refreshActivity;
          yield* TestHost.settle;
          yield* play.expect(receipt).toHaveText(/Completed/);
          yield* play.expect(continueButton).toBeAbsent();

          yield* Ref.set(
            feed,
            stakeWith("WAITING_FOR_NEXT", [
              "CONFIRMED",
              "CONFIRMED",
              "WAITING_FOR_SIGNATURE",
            ])
          );
          yield* refreshActivity;
          yield* TestHost.settle;
          yield* play.expect(continueButton).toBeDisabled(false);
        })
      );
    }
  );

  it.effect("leaves a continuation already sent for the action's details", () =>
    activityScenario((history) =>
      Effect.gen(function* () {
        const { play, ended } = yield* openWaitingStake([cancelled]);
        yield* play.click(continueButton);
        yield* play.expect(retry).toHaveCount(1);

        // The approval went out before: what is sent can't be called back, so
        // Steps offers Leave, which asks. The details show the action itself.
        yield* play.click(leave);
        yield* play.click(confirmLeave);
        yield* play.expect(receipt).toHaveCount(1);
        assert.strictEqual(history.index(), 2);
        assert.strictEqual(yield* ended, 1);
      })
    )
  );

  it.effect("finishes on Activity on Back from Complete", () =>
    activityScenario((history) =>
      Effect.gen(function* () {
        const { play } = yield* openWaitingStake();
        yield* play.click(continueButton);
        yield* play.expect(complete).toHaveCount(1);

        yield* Router.Back.make().effect;
        yield* play.expect(openAction).toHaveCount(1);
        assert.strictEqual(history.index(), 1);
      })
    )
  );

  it.effect("refuses an action whose wait ran out", () =>
    activityScenario(() =>
      Effect.gen(function* () {
        yield* TestClock.setTime(
          Duration.toMillis(Duration.sum(continuationWindow, Duration.days(1)))
        );
        const { play, requests, started } = yield* openWaitingStake();

        yield* play.expect(continueButton).toBeAbsent();
        assert.deepStrictEqual(yield* requests, []);
        assert.strictEqual(yield* started, 0);
      })
    )
  );

  it.effect("takes the call to continue away once the wait runs out", () =>
    activityScenario(() =>
      Effect.gen(function* () {
        yield* TestClock.setTime(
          Duration.toMillis(
            Duration.subtract(continuationWindow, Duration.seconds(30))
          )
        );
        const { play, started } = yield* openWaitingStake();
        yield* play.expect(continueButton).toBeDisabled(false);

        yield* TestClock.adjust("1 minute");
        yield* play.expect(continueButton).toBeAbsent();
        yield* play.expect(receipt).toHaveCount(1);
        assert.strictEqual(yield* started, 0);
      })
    )
  );

  it.effect.each(["page", "pane"] as const)(
    "shows the receiver of an action paid to another address, and never continues it (%s)",
    (placement) => {
      const receiver = "0x00000000000000000000000000000000000000A2";
      return scenarioOver(activityOf(paidTo(receiver)))(() =>
        Effect.gen(function* () {
          const { play, requests, started } = yield* openWaitingStake(
            [],
            placement
          );

          yield* play
            .expect(Locator.testId("activity-details-receiver"))
            .toHaveText(new RegExp(receiver));
          yield* play
            .expect(receipt)
            .toHaveText(/only continues actions paid to your connected wallet/);
          yield* play.expect(receipt).toHaveText(/In progress/);
          yield* play.expect(continueButton).toBeAbsent();
          assert.deepStrictEqual(yield* requests, []);
          assert.strictEqual(yield* started, 0);
        })
      );
    }
  );

  it.effect("continues an action paid to its owner in other letter case", () =>
    scenarioOver(activityOf(paidTo(scope.address.toLowerCase())))(() =>
      Effect.gen(function* () {
        const { play, requests } = yield* openWaitingStake();
        yield* play
          .expect(Locator.testId("activity-details-receiver"))
          .toBeAbsent();

        yield* play.click(continueButton);
        yield* play.expect(complete).toHaveCount(1);
        assert.deepStrictEqual(yield* requests, ["transaction-1"]);
      })
    )
  );
});
