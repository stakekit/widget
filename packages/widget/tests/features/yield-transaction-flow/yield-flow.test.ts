/**
 * The Yield flow's Review scenarios from the transaction-flow lifetimes
 * prototype (spec §5): Stories of the Flow Session's rules, and Plays of
 * the flow under a memory Router with fake queries and a fake preview.
 */
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Ref, Stream } from "effect";
import { TestClock } from "effect/testing";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, Story, TestHost } from "effect/ui/testing";

import type { YieldAction } from "../../../src/domain/earn/action-models.ts";
import {
  ValidatorAddress,
  WalletAddress,
} from "../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import { EndFlow } from "../../../src/features/transaction-flow/components/end-flow.ts";
import { RetryExecution } from "../../../src/features/transaction-flow/components/flow-session.ts";
import { PreviewYieldAction } from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import {
  YieldFlowMessage,
  YieldFlowNoDeps,
  YieldFlowRoute,
} from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import { workflowInputOf } from "../../../src/features/yield-transaction-flow/model/workflow-input.ts";
import { GasTokenBalances } from "../../../src/queries/gas-token-balances/gas-token-balances.ts";
import { ValidatorsAtAddresses } from "../../../src/queries/validator-directory/validator-directory.ts";
import { YieldProviders } from "../../../src/queries/yield-provider/yield-provider.ts";
import { TransactionExecutions } from "../../../src/services/transaction-workflow/transaction-executions.ts";
import { yieldApiProviderFixture } from "../../fixtures/index.ts";
import { instanceSeed } from "../../support/instance-seed.ts";
import { executionFixture } from "../../support/transaction-workflow.ts";
import {
  enterFlow,
  enterIntake,
  owner,
  previewedAction,
  stake,
  subject,
} from "./fixtures.ts";
import {
  answering,
  app,
  confirm,
  review,
  scenario,
  scenarioOver,
  stakeButton,
  steps,
  type TestHistory,
} from "./flow-harness.ts";

const intake = enterFlow();
const action = previewedAction();

/** Ending Earn's flow on Earn. */
/** When Review previewed `action`. */
const previewedAt = DateTime.makeUnsafe("2026-12-10T00:00:00.000Z");

const endOnEarn = EndFlow.make({
  to: YieldFlowRoute.Earn(),
  own: ["EarnReview", "EarnSteps", "EarnComplete"],
  open: null,
});

describe("Flow Session", () => {
  it.effect("refuses a second confirmation while a Handoff is held", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, { route: review, owner });

      s.send(
        YieldFlowMessage.ConfirmedReview({
          action,
          preparation: null,
          previewedAt,
          subject,
        })
      ).expectExact(Router.Push);
      assert.deepStrictEqual(s.model.handoff, {
        _tag: "Waiting",
        id: 0,
      });
      assert.deepStrictEqual(s.model.source, {
        _tag: "Action",
        action,
        previewedAt,
      });
      s.resolve(Router.Push, "navigated");

      s.send(
        YieldFlowMessage.ConfirmedReview({
          action,
          preparation: null,
          previewedAt,
          subject,
        })
      ).expectNone();
      assert.strictEqual(s.model.handoff?.id, 0);
      assert.strictEqual(s.model.nextHandoff, 1);
    })
  );

  it.effect("releases the Waiting Handoff when Steps is blocked", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, { route: review, owner });

      s.send(
        YieldFlowMessage.ConfirmedReview({
          action,
          preparation: null,
          previewedAt,
          subject,
        })
      );
      s.resolve(Router.Push, "blocked");

      assert.deepStrictEqual(s.model.handoff, null);
      s.send(
        YieldFlowMessage.ConfirmedReview({
          action,
          preparation: null,
          previewedAt,
          subject,
        })
      ).expectExact(Router.Push);
      assert.deepStrictEqual(s.model.handoff, {
        _tag: "Waiting",
        id: 1,
      });
      s.resolve(Router.Push, "navigated");
    })
  );

  it.effect("runs the Handoff on Steps and starts clean back on Review", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, { route: review, owner });

      s.send(
        YieldFlowMessage.ConfirmedReview({
          action,
          preparation: null,
          previewedAt,
          subject,
        })
      );
      s.resolve(Router.Push, "navigated");
      s.send(
        YieldFlowMessage.ChangedRoute({ route: YieldFlowRoute.EarnSteps() })
      );
      assert.strictEqual(s.model.handoff?._tag, "Running");

      s.send(YieldFlowMessage.ChangedRoute({ route: review }));
      s.resolve(TrackEvent, Component.noop);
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

  it.effect("leaves for Earn when Review has no intake", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(YieldFlowNoDeps, {
        route: YieldFlowRoute.EarnReview(),
        owner,
      });

      s.expectExact(endOnEarn).resolve(EndFlow, "navigated");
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

      s.expectExact(endOnEarn).resolve(EndFlow, "navigated");
    })
  );
});

/** The Flow Session handed off and arrived on Steps, its Execution running. */
const onSteps = Effect.gen(function* () {
  const s = yield* Story.make(YieldFlowNoDeps, { route: review, owner });
  s.send(
    YieldFlowMessage.ConfirmedReview({
      action,
      preparation: null,
      previewedAt,
      subject,
    })
  ).resolve(Router.Push, "navigated");
  s.send(YieldFlowMessage.ChangedRoute({ route: YieldFlowRoute.EarnSteps() }));
  return s;
});

const workflowState = (
  phase: "signing" | "completed",
  executed: YieldAction = action
) =>
  executionFixture(
    workflowInputOf({
      flow: intake,
      source: { _tag: "Action", action: executed, previewedAt },
      subject,
      owner,
    }),
    phase
  );

const at = DateTime.makeUnsafe("2026-12-10T00:00:00.000Z");
const leaving: Router.Attempt = { _tag: "Go", index: 0 };

describe("Steps", () => {
  it.effect("replaces Steps with Complete once the workflow completes", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;

      s.send(
        YieldFlowMessage.ChangedWorkflow({
          state: workflowState("signing"),
          at,
        })
      ).expectNone();
      s.send(
        YieldFlowMessage.ChangedWorkflow({
          state: workflowState("completed"),
          at,
        })
      ).expectExact(Router.Replace);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        route: YieldFlowRoute.EarnComplete(),
      });
      s.resolve(Router.Replace, "navigated");
      assert.deepStrictEqual(s.model.completedAt, at);
    })
  );

  it.effect("retries the running Execution by its Handoff", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;

      s.send(YieldFlowMessage.PressedRetry()).expectExact(RetryExecution);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        id: "yield-flow:0",
      });
      s.resolve(RetryExecution, Component.noop);
    })
  );

  it.effect("stays on Steps when the user chooses to", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;
      s.send(YieldFlowMessage.RequestedLeave({ attempt: leaving }));

      s.send(YieldFlowMessage.CancelledLeave()).expectNone();
      assert.isNull(s.model.leaving);
      assert.strictEqual(s.model.handoff?._tag, "Running");
    })
  );

  it.effect("leaves for Earn when the Execution could not start", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;
      s.send(YieldFlowMessage.FailedExecution());
      assert.isTrue(s.model.failed);

      s.send(YieldFlowMessage.PressedLeaveUnavailable())
        .expectExact(endOnEarn)
        .resolve(EndFlow, "navigated");
    })
  );

  it.effect("marks the step sent for longer than usual as slow", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;
      s.send(YieldFlowMessage.WentSlow({ stepId: "transaction-0" }));
      assert.strictEqual(s.model.slowStep, "transaction-0");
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
        Effect.andThen(DateTime.now),
        Effect.map((previewedAt) => ({
          _tag: "Previewed" as const,
          action,
          previewedAt,
        })),
        Effect.onInterrupt(() =>
          Ref.update(counts, (c) => ({ ...c, interrupted: c.interrupted + 1 }))
        )
      )
    )
  );

/** A scenario whose previews are counted. */
const previewScenario = <A, E, R>(
  body: (
    history: TestHistory,
    counts: Ref.Ref<PreviewCounts>
  ) => Effect.Effect<A, E, R>
) =>
  scenario((history) =>
    Ref.make<PreviewCounts>({ started: 0, interrupted: 0 }).pipe(
      Effect.flatMap((counts) => body(history, counts))
    )
  );

describe("Yield flow", () => {
  it.effect("leaving Review interrupts its preview", () =>
    previewScenario((history, counts) =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key" });
        const play = yield* HtmlPlay.make(
          app(previewFake(counts), seed),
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
    previewScenario((history, counts) =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key" });
        const play = yield* HtmlPlay.make(
          app(previewFake(counts), seed),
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

  it.effect("says Review's status in the flow's one status region", () =>
    previewScenario((_history, counts) =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key" });
        const play = yield* HtmlPlay.make(
          app(previewFake(counts), seed),
          Router.props(YieldFlowRoute)
        );
        const region = HtmlLocator.role("status");
        yield* play.click(stakeButton);
        yield* play
          .expect(region)
          .toHaveText("Preparing your transaction preview…");

        yield* TestClock.adjust("1 second");
        yield* play.expect(confirm).toBeDisabled(false);
        yield* play.expect(region).toHaveText("");
      })
    )
  );

  it.effect(
    "waits five seconds at most for who runs the action, then goes on by address",
    () =>
      scenarioOver(
        ValidatorsAtAddresses.toLayer(Effect.succeed(() => Effect.never))
      )(() =>
        Effect.gen(function* () {
          const address = ValidatorAddress.make("figment-address");
          const names: Array<string> = [];
          const executions = Layer.succeed(
            TransactionExecutions,
            TransactionExecutions.of({
              run: (_id, input) =>
                Stream.suspend(() => {
                  if (input._tag === "Yield")
                    names.push(
                      ...input.actionMeta.providersDetails.map(
                        ({ name }) => name
                      )
                    );
                  return Stream.never;
                }),
              retry: () => Effect.void,
              walletRequest: () => Stream.make("Unsent" as const),
            })
          );
          const staking = enterIntake();
          const seed = yield* instanceSeed({ apiKey: "key" });
          const play = yield* HtmlPlay.make(
            app(
              PreviewYieldAction.toLayer(() =>
                Effect.map(DateTime.now, (at) => ({
                  _tag: "Previewed" as const,
                  action,
                  previewedAt: at,
                }))
              ),
              seed,
              {
                start: YieldFlowRoute.EarnReview({
                  search: {
                    intake: {
                      ...staking,
                      request: {
                        ...staking.request,
                        arguments: { amount: "1", validatorAddress: address },
                      },
                    },
                  },
                }),
              }
            ),
            Router.props(YieldFlowRoute)
          ).pipe(Effect.provide(executions));
          yield* play.click(stakeButton);
          yield* TestHost.settle;
          yield* TestClock.adjust("4 seconds");
          yield* play.click(confirm);
          yield* play.expectIgnored();
          yield* play.expect(steps).toBeAbsent();

          yield* TestClock.adjust("1 second");
          yield* play.click(confirm);
          yield* play.expect(steps).toHaveCount(1);
          assert.deepStrictEqual(names, [address]);
        })
      )
  );

  it.effect(
    "waits five seconds at most for the gas balance, then warns and goes on",
    () =>
      scenarioOver(
        GasTokenBalances.toLayer(Effect.succeed(() => Effect.never))
      )(() =>
        Effect.gen(function* () {
          const seed = yield* instanceSeed({ apiKey: "key" });
          const play = yield* HtmlPlay.make(
            app(
              PreviewYieldAction.toLayer(() =>
                Effect.map(DateTime.now, (previewedAt) => ({
                  _tag: "Previewed" as const,
                  action,
                  previewedAt,
                }))
              ),
              seed
            ),
            Router.props(YieldFlowRoute)
          );
          const page = Locator.testId("yield-review");
          yield* play.click(stakeButton);
          yield* TestHost.settle;
          yield* TestClock.adjust("4 seconds");
          yield* play.click(confirm);
          yield* play.expectIgnored();
          yield* play.expect(steps).toBeAbsent();

          yield* TestClock.adjust("1 second");
          yield* play
            .expect(page)
            .toHaveText(/couldn’t check whether you have enough funds for gas/);

          // Retrying asks once more, and waits as long again.
          yield* play.click(HtmlLocator.role("button", { name: "Try again" }));
          yield* play.click(confirm);
          yield* play.expectIgnored();
          yield* TestClock.adjust("5 seconds");
          yield* play.click(confirm);
          yield* play.expect(steps).toHaveCount(1);
        })
      )
  );

  it.effect("hands the wallet the yield's provider, not the yield's name", () =>
    scenarioOver(
      YieldProviders.toLayer(
        answering(
          new Map([
            [stake.providerId, yieldApiProviderFixture({ name: "Morpho" })],
          ])
        )
      )
    )(() =>
      Effect.gen(function* () {
        assert.notProperty(stake, "provider");
        const names: Array<string> = [];
        const executions = Layer.succeed(
          TransactionExecutions,
          TransactionExecutions.of({
            run: (_id, input) =>
              Stream.suspend(() => {
                if (input._tag === "Yield")
                  names.push(
                    ...input.actionMeta.providersDetails.map(({ name }) => name)
                  );
                return Stream.never;
              }),
            retry: () => Effect.void,
            walletRequest: () => Stream.make("Unsent" as const),
          })
        );
        const seed = yield* instanceSeed({ apiKey: "key" });
        const play = yield* HtmlPlay.make(
          app(
            PreviewYieldAction.toLayer(() =>
              Effect.map(DateTime.now, (previewedAt) => ({
                _tag: "Previewed" as const,
                action,
                previewedAt,
              }))
            ),
            seed
          ),
          Router.props(YieldFlowRoute)
        ).pipe(Effect.provide(executions));
        yield* play.click(stakeButton);
        yield* play.expect(confirm).toBeDisabled(false);
        yield* play.click(confirm);
        yield* play.expect(steps).toHaveCount(1);

        assert.deepStrictEqual(names, ["Morpho"]);
      })
    )
  );

  it.effect(
    "Back from Steps starts Review clean, and Forward into Steps leaves for Earn",
    () =>
      previewScenario((history, counts) =>
        Effect.gen(function* () {
          const seed = yield* instanceSeed({ apiKey: "key" });
          const play = yield* HtmlPlay.make(
            app(previewFake(counts), seed),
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
          assert.strictEqual(history.index(), 0);
        })
      )
  );
});
