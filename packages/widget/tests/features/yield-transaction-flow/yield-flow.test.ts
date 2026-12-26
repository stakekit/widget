/**
 * The Yield flow's Review scenarios from the transaction-flow lifetimes
 * prototype (spec §5): Stories of the Flow Session's rules, and Plays of
 * the flow under a memory Router with fake queries and a fake preview.
 */
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Ref } from "effect";
import { TestClock } from "effect/testing";
import { Component, Router } from "effect/ui";
import { HtmlPlay } from "effect/ui/html/testing";
import { Story, TestHost } from "effect/ui/testing";

import type { YieldAction } from "../../../src/domain/earn/action-models.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../src/domain/portfolio/positions.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import { RetryExecution } from "../../../src/features/transaction-flow/components/flow-session.ts";
import { PreviewYieldAction } from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import {
  FinishFlow,
  YieldFlowMessage,
  YieldFlowNoDeps,
  YieldFlowRoute,
} from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import { workflowInputOf } from "../../../src/features/yield-transaction-flow/model/workflow-input.ts";
import { makeDirectTransactionLedger } from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { instanceSeed } from "../../support/instance-seed.ts";
import { executionFixture } from "../../support/transaction-workflow.ts";
import {
  enterFlow,
  enterIntake,
  owner,
  previewedAction,
  subject,
} from "./fixtures.ts";
import {
  app,
  confirm,
  review,
  scenario,
  stakeButton,
  steps,
  type TestHistory,
} from "./flow-harness.ts";

const intake = enterFlow();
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

/** The Flow Session handed off and arrived on Steps, its Execution running. */
const onSteps = Effect.gen(function* () {
  const s = yield* Story.make(YieldFlowNoDeps, { route: review, owner });
  s.send(
    YieldFlowMessage.ConfirmedReview({ action, preparation: null, subject })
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
      source: { _tag: "Action", action: executed },
      validators: [],
      ledger: makeDirectTransactionLedger(),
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

  it.effect("cancels back to Review, reporting it once it left", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;
      s.send(
        YieldFlowMessage.ChangedWorkflow({
          state: workflowState("signing"),
          at,
        })
      );

      s.send(YieldFlowMessage.PressedExit()).expectExact(Router.Back);
      s.resolve(Router.Back, "navigated");
      s.expectExact(TrackEvent).resolve(TrackEvent, Component.noop);
    })
  );

  it.effect(
    "asks before Cancel leaves a guarded Execution, and reports leaving",
    () =>
      Effect.gen(function* () {
        const s = yield* onSteps;
        s.send(
          YieldFlowMessage.ChangedWorkflow({
            state: workflowState("signing"),
            at,
          })
        );
        s.send(YieldFlowMessage.PressedExit());
        s.resolve(Router.Back, "blocked");
        s.send(YieldFlowMessage.RequestedLeave({ attempt: leaving }));
        assert.deepStrictEqual(s.model.leaving, leaving);

        s.send(YieldFlowMessage.ConfirmedLeave()).expectExact(
          Router.Retry,
          TrackEvent
        );
        assert.isNull(s.model.handoff);
        assert.isNull(s.model.leaving);
        s.resolve(Router.Retry, "navigated").resolve(
          TrackEvent,
          Component.noop
        );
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

  // Its Ledger resumes a sent conversion; another flow would wrap again.
  it.effect(
    "returns to Review, not out of the flow, while only a conversion was sent",
    () =>
      Effect.gen(function* () {
        const s = yield* onSteps;
        const { transactions, ...execution } = workflowState("signing");
        s.send(
          YieldFlowMessage.ChangedWorkflow({
            state: {
              ...execution,
              sent: true,
              transactions: [
                {
                  ...transactions[0]!,
                  kind: "Direct",
                  type: "WRAP",
                  sent: true,
                },
              ],
            },
          })
        );

        s.send(YieldFlowMessage.ChangedRoute({ route: review })).expectNone();
        assert.deepStrictEqual(s.model.intake, intake);
        assert.isFalse(s.model.finishing);
      })
  );

  it.effect(
    "goes on past Review on Back once the host broadcast its request",
    () =>
      Effect.gen(function* () {
        const s = yield* onSteps;
        const { transactions, ...execution } = workflowState("signing");
        s.send(
          YieldFlowMessage.ChangedWorkflow({
            state: {
              ...execution,
              sent: true,
              transactions: transactions.map((transaction, index) => ({
                ...transaction,
                external: null,
                sent: index === 0,
                sentByHost: index === 0,
              })),
            },
          })
        );

        s.send(YieldFlowMessage.ChangedRoute({ route: review })).expectExact(
          FinishFlow
        );
        assert.isTrue(s.model.finishing);
        s.resolve(FinishFlow, "navigated");
      })
  );

  it.effect("leaves a sent Execution running, out of the flow", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;
      const [first, second] = action.transactions;
      s.send(
        YieldFlowMessage.ChangedWorkflow({
          state: workflowState("signing", {
            ...action,
            transactions: [{ ...first!, status: "CONFIRMED" }, second!],
          }),
          at,
        })
      );

      s.send(YieldFlowMessage.PressedExit()).expectExact(FinishFlow);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        finish: YieldFlowRoute.Earn(),
        depth: 2,
      });
      s.resolve(FinishFlow, "navigated");
    })
  );

  it.effect(
    "finishes where the flow started once the user confirms leaving a sent Execution",
    () =>
      Effect.gen(function* () {
        const s = yield* onSteps;
        const [first, second] = action.transactions;
        s.send(
          YieldFlowMessage.ChangedWorkflow({
            state: workflowState("signing", {
              ...action,
              transactions: [{ ...first!, status: "CONFIRMED" }, second!],
            }),
            at,
          })
        );
        s.send(YieldFlowMessage.PressedExit());
        s.resolve(FinishFlow, "blocked");
        s.send(YieldFlowMessage.RequestedLeave({ attempt: leaving }));

        // Retrying the stopped move back alone would skip the finish page.
        s.send(YieldFlowMessage.ConfirmedLeave()).expectExact(FinishFlow);
        assert.deepStrictEqual(s.pending[0]?.command.args, {
          finish: YieldFlowRoute.Earn(),
          depth: 2,
        });
        assert.isNull(s.model.handoff);
        s.resolve(FinishFlow, "navigated");
      })
  );

  it.effect("leaves for Earn when the Execution could not start", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;
      s.send(YieldFlowMessage.FailedExecution());
      assert.isTrue(s.model.failed);

      s.send(YieldFlowMessage.PressedLeaveUnavailable()).expectExact(
        Router.Replace
      );
      s.resolve(Router.Replace, "navigated");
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

describe("Complete", () => {
  /** On Complete of a finished Execution. */
  const onComplete = Effect.gen(function* () {
    const s = yield* onSteps;
    s.send(
      YieldFlowMessage.ChangedWorkflow({
        state: workflowState("completed"),
        at,
      })
    ).resolve(Router.Replace, "navigated");
    s.send(
      YieldFlowMessage.ChangedRoute({ route: YieldFlowRoute.EarnComplete() })
    );
    return s;
  });

  it.effect("finishes on the page the flow started from", () =>
    Effect.gen(function* () {
      const s = yield* onComplete;

      s.send(YieldFlowMessage.FinishedFlow()).expectExact(FinishFlow);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        finish: YieldFlowRoute.Earn(),
        depth: 2,
      });
      s.resolve(FinishFlow, "navigated");
    })
  );

  it.effect("opens the position the flow left", () =>
    Effect.gen(function* () {
      const s = yield* onComplete;
      const balanceId = BalanceDataKey.make("default");

      s.send(YieldFlowMessage.ViewedPosition({ balanceId })).expectExact(
        Router.Push
      );
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        route: YieldFlowRoute.PositionDetails({
          params: { integrationId: subject.yieldDto.id, balanceId },
        }),
      });
      s.resolve(Router.Push, "navigated");
    })
  );

  it.effect("goes on past Review on Back, never sending again", () =>
    Effect.gen(function* () {
      const s = yield* onComplete;

      s.send(YieldFlowMessage.ChangedRoute({ route: review })).expectExact(
        FinishFlow
      );
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        finish: YieldFlowRoute.Earn(),
        depth: 1,
      });
      assert.isTrue(s.model.finishing);
      s.resolve(FinishFlow, "navigated");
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
          assert.strictEqual(history.entries().at(-1), "/");
        })
      )
  );
});
