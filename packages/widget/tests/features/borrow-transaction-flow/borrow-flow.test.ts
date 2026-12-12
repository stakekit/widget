import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Component, Router } from "effect/ui";
import { Story } from "effect/ui/testing";

import type { Action } from "../../../src/domain/borrow/action.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import {
  BorrowFlowMessage,
  BorrowFlowNoDeps,
  BorrowFlowRoute,
  CreateBorrowAction,
  LeaveBorrowFlow,
  ReviewConfirmation,
} from "../../../src/features/borrow-transaction-flow/components/borrow-flow.ts";
import { ActionCreation } from "../../../src/features/borrow-transaction-flow/model/confirmation.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import { RetryExecution } from "../../../src/features/transaction-flow/components/flow-session.ts";
import {
  type BorrowOperationFailure,
  BorrowOperations,
} from "../../../src/services/api/operations.ts";
import { ApiRequestError } from "../../../src/services/api/resource-sources.ts";
/**
 * The Borrow flow's Flow Session rules (spec §5) as Stories, and the
 * creation of the reviewed action at its Command's seam.
 */
import { projectTransactionExecution } from "../../../src/services/transaction-workflow/internal/execution.ts";
import { initializeTransactionWorkflow } from "../../../src/services/transaction-workflow/internal/model.ts";
import { BorrowTransactionWorkflowInput } from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { outsideComponent } from "../../support/commands.ts";
import {
  borrowAction,
  borrowEntryFlowDetails,
  borrowReview,
  owner,
  positionMarketId,
  withdrawReview,
} from "./fixtures.ts";

const review = BorrowFlowRoute.BorrowReview({
  search: {
    intake: { review: borrowReview, details: borrowEntryFlowDetails },
  },
});
const positionReview = BorrowFlowRoute.BorrowPositionReview({
  params: { marketId: positionMarketId },
  search: { intake: withdrawReview },
});
const action = borrowAction();
const created = ActionCreation.cases.Created.make({ action });
const reviewKey = BorrowFlowRoute.print(review);

const completed = (handed: Action) =>
  projectTransactionExecution({
    ...initializeTransactionWorkflow(
      new BorrowTransactionWorkflowInput({ action: handed, walletScope: owner })
    ),
    _tag: "Completed" as const,
  });

/** The flow on `route` for the intake's owner. */
const flowAt = (route: BorrowFlowRoute) =>
  Story.make(BorrowFlowNoDeps, { route, owner });

/** Review → Confirm → Steps: the Handoff running on Steps. */
const onSteps = Effect.gen(function* () {
  const s = yield* flowAt(review);
  s.send(BorrowFlowMessage.PressedConfirm()).childEmit(
    ReviewConfirmation,
    reviewKey,
    created
  );
  s.resolve(Router.Push, "navigated").send(
    BorrowFlowMessage.ChangedRoute({ route: BorrowFlowRoute.BorrowSteps() })
  );
  return s;
});

describe("Borrow Flow Session", () => {
  it.effect("creates the reviewed action once while Confirm waits", () =>
    Effect.gen(function* () {
      const s = yield* flowAt(review);

      s.send(BorrowFlowMessage.PressedConfirm())
        .send(BorrowFlowMessage.PressedConfirm())
        .expectBound({
          confirmation: { props: { command: borrowReview.command } },
        });
      assert.isTrue(s.model.confirming);

      s.childEmit(ReviewConfirmation, reviewKey, created).expectExact(
        Router.Push
      );
      assert.isFalse(s.model.confirming);
      assert.deepStrictEqual(s.model.handoff, {
        _tag: "Waiting",
        id: 0,
        source: action,
      });
      s.resolve(Router.Push, "navigated");
    })
  );

  it.effect(
    "a replacement Review confirms its own action for its own market",
    () =>
      Effect.gen(function* () {
        const s = yield* flowAt(review);
        s.send(BorrowFlowMessage.PressedConfirm())
          .send(BorrowFlowMessage.ChangedRoute({ route: positionReview }))
          .expectBound({});
        assert.isNull(s.model.handoff);
        assert.isFalse(s.model.confirming);
        s.send(BorrowFlowMessage.PressedConfirm())
          .expectBound({
            confirmation: { props: { command: withdrawReview.command } },
          })
          .childEmit(
            ReviewConfirmation,
            BorrowFlowRoute.print(positionReview),
            created
          )
          .expectExact(
            Router.Push.make({
              route: BorrowFlowRoute.BorrowPositionSteps({
                params: { marketId: positionMarketId },
              }),
            })
          )
          .resolve(Router.Push, "navigated");
      })
  );

  it.effect(
    "does not create or hand off an action for the previous wallet while Review leaves",
    () =>
      Effect.gen(function* () {
        const s = yield* flowAt(review);
        s.send(BorrowFlowMessage.PressedConfirm())
          .props({ route: review, owner: null })
          .expectBound({})
          .send(BorrowFlowMessage.CreatedAction({ creation: created }))
          .expectNone();
        assert.isNull(s.model.handoff);

        const disconnected = yield* flowAt(review);
        disconnected
          .props({ route: review, owner: null })
          .send(BorrowFlowMessage.PressedConfirm())
          .expectBound({});
      })
  );

  it.effect("refuses another confirmation while the Handoff is held", () =>
    Effect.gen(function* () {
      const s = yield* flowAt(review);
      s.send(BorrowFlowMessage.PressedConfirm())
        .childEmit(ReviewConfirmation, reviewKey, created)
        .resolve(Router.Push, "navigated");

      s.send(BorrowFlowMessage.PressedConfirm()).expectBound({});
      assert.strictEqual(s.model.nextHandoff, 1);
    })
  );

  it.effect("shows the API's reason when it refuses the action", () =>
    Effect.gen(function* () {
      const s = yield* flowAt(review);
      const refused = ActionCreation.cases.Rejected.make({
        reason: "Insufficient WETH.",
      });

      s.send(BorrowFlowMessage.PressedConfirm())
        .childEmit(ReviewConfirmation, reviewKey, refused)
        .expectNone();
      assert.deepStrictEqual(s.model.failure, refused);
      assert.isNull(s.model.handoff);

      // Confirming again clears it while the action is created anew.
      s.send(BorrowFlowMessage.PressedConfirm());
      assert.isNull(s.model.failure);
      s.childEmit(ReviewConfirmation, reviewKey, created).resolve(
        Router.Push,
        "navigated"
      );
    })
  );

  it.effect("confirms nothing past the Risk Gate's block", () =>
    Effect.gen(function* () {
      const s = yield* flowAt(
        BorrowFlowRoute.BorrowReview({
          search: {
            intake: {
              review: {
                ...borrowReview,
                riskVerdict: { _tag: "Block", reason: "ltv" },
              },
              details: borrowEntryFlowDetails,
            },
          },
        })
      );

      s.send(BorrowFlowMessage.PressedConfirm()).expectBound({});
    })
  );

  it.effect("releases the Waiting Handoff when Steps is blocked", () =>
    Effect.gen(function* () {
      const s = yield* flowAt(review);
      s.send(BorrowFlowMessage.PressedConfirm())
        .childEmit(ReviewConfirmation, reviewKey, created)
        .resolve(Router.Push, "blocked");

      assert.isNull(s.model.handoff);
      s.send(BorrowFlowMessage.PressedConfirm())
        .childEmit(ReviewConfirmation, reviewKey, created)
        .resolve(Router.Push, "navigated");
    })
  );

  it.effect("runs the Handoff on Steps and starts clean back on Review", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;
      assert.strictEqual(s.model.handoff?._tag, "Running");

      s.send(BorrowFlowMessage.ChangedRoute({ route: review }));
      assert.isNull(s.model.handoff);
      assert.deepStrictEqual(s.model.intake?.entry, {
        _tag: "BorrowEntry",
        details: borrowEntryFlowDetails,
      });
    })
  );

  it.effect("takes the new intake when another Start arrives at Review", () =>
    Effect.gen(function* () {
      const s = yield* flowAt(review);
      const larger = {
        ...borrowReview,
        summary: { ...borrowReview.summary, borrowAmount: "50" },
      } as typeof borrowReview;

      s.send(
        BorrowFlowMessage.ChangedRoute({
          route: BorrowFlowRoute.BorrowReview({
            search: {
              intake: { review: larger, details: borrowEntryFlowDetails },
            },
          }),
        })
      );
      assert.deepStrictEqual(s.model.intake?.review, larger);
    })
  );

  it.effect("leaves for the entry when its Execution cannot start", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;

      s.send(BorrowFlowMessage.FailedExecution());
      assert.isTrue(s.model.failed);
      s.send(BorrowFlowMessage.PressedLeaveUnavailable())
        .expectExact(Router.Replace.make({ route: BorrowFlowRoute.Borrow() }))
        .resolve(Router.Replace, "navigated");
    })
  );

  it.effect("moves on to Complete once the workflow completes", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;

      s.send(
        BorrowFlowMessage.ChangedWorkflow({ state: completed(action) })
      ).expectExact(Router.Replace);
      s.resolve(Router.Replace, "navigated");
    })
  );

  it.effect("retries the failed step of its own Execution", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;

      s.send(BorrowFlowMessage.PressedRetry()).expectExact(
        RetryExecution.make({ id: "borrow-flow:0" })
      );
      s.resolve(RetryExecution, Component.noop);
    })
  );

  it.effect("leaves Steps for where the flow began, past its Review", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;

      s.send(BorrowFlowMessage.PressedExit()).expectExact(
        LeaveBorrowFlow.make({ base: BorrowFlowRoute.Borrow(), depth: 2 })
      );
      s.resolve(LeaveBorrowFlow, "navigated");
    })
  );

  it.effect(
    "asks before a guarded leave, and ends the Execution on Leave",
    () =>
      Effect.gen(function* () {
        const s = yield* onSteps;
        const attempt = {
          _tag: "Go",
          index: 0,
        } as const satisfies Router.Attempt;

        const signing = projectTransactionExecution(
          initializeTransactionWorkflow(
            new BorrowTransactionWorkflowInput({ action, walletScope: owner })
          )
        );
        s.send(BorrowFlowMessage.ChangedWorkflow({ state: signing }));
        s.send(BorrowFlowMessage.RequestedLeave({ attempt }));
        assert.deepStrictEqual(s.model.leaving, attempt);
        s.send(BorrowFlowMessage.CancelledLeave());
        assert.isNull(s.model.leaving);
        assert.strictEqual(s.model.handoff?._tag, "Running");

        s.send(BorrowFlowMessage.RequestedLeave({ attempt }))
          .send(BorrowFlowMessage.ConfirmedLeave())
          .expectExact(Router.Retry.make({ attempt }));
        assert.isNull(s.model.handoff);
        assert.deepStrictEqual(s.model.state, signing);
        s.resolve(Router.Retry, "navigated");
      })
  );

  it.effect("leaves without asking for a wallet that no longer owns it", () =>
    Effect.gen(function* () {
      const s = yield* onSteps;
      const attempt = {
        _tag: "Go",
        index: 0,
      } as const satisfies Router.Attempt;

      s.props({
        route: BorrowFlowRoute.BorrowSteps(),
        owner: new WalletScopeKey({
          address: "0x2" as never,
          network: owner.network,
        }),
      })
        .send(BorrowFlowMessage.RequestedLeave({ attempt }))
        .expectExact(Router.Retry.make({ attempt }))
        .resolve(Router.Retry, "navigated");
      assert.isNull(s.model.leaving);
      assert.isNull(s.model.handoff);
    })
  );

  it.effect("leaves Steps or Complete it arrives at without a Session", () =>
    Effect.gen(function* () {
      for (const route of [
        BorrowFlowRoute.BorrowSteps(),
        BorrowFlowRoute.BorrowComplete(),
        BorrowFlowRoute.BorrowReview({ search: {} }),
      ]) {
        const s = yield* flowAt(route);
        s.expectExact(
          Router.Replace.make({ route: BorrowFlowRoute.Borrow() })
        ).resolve(Router.Replace, "navigated");
      }
    })
  );

  it.effect("leaves an intake another wallet owns", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(BorrowFlowNoDeps, {
        route: review,
        owner: new WalletScopeKey({
          address: owner.address,
          network: "ethereum",
        }),
      });

      s.expectExact(Router.Replace).resolve(Router.Replace, "navigated");
    })
  );

  it.effect("finishes a position's flow on the position's page", () =>
    Effect.gen(function* () {
      const s = yield* flowAt(positionReview);

      s.send(BorrowFlowMessage.FinishedFlow()).expectExact(
        Router.Replace.make({
          route: BorrowFlowRoute.BorrowPosition({
            params: { marketId: positionMarketId },
          }),
        })
      );
      s.resolve(Router.Replace, "navigated");
    })
  );

  it.effect("records the Terms of Use and opens the gas explanation", () =>
    Effect.gen(function* () {
      const s = yield* flowAt(review);

      s.send(BorrowFlowMessage.ToggledGasTip({ open: true }));
      assert.isTrue(s.model.gasTipOpen);
      s.send(BorrowFlowMessage.PressedTerms())
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop);
    })
  );
});

/** Creates the reviewed action against an API answering with `answer`. */
const create = (answer: Effect.Effect<Action, BorrowOperationFailure>) =>
  Effect.gen(function* () {
    const run = yield* CreateBorrowAction.pipe(
      Effect.provide(
        CreateBorrowAction.layer.pipe(
          Layer.provide(
            Layer.succeed(
              BorrowOperations,
              BorrowOperations.of({
                executeAction: () => answer,
                getAction: () => Effect.die("getAction"),
                stepAction: () => Effect.die("stepAction"),
                submitTransaction: () => Effect.die("submitTransaction"),
                submitTransactionInBackground: () =>
                  Effect.die("submitTransactionInBackground"),
              })
            )
          )
        )
      )
    );
    return yield* outsideComponent(run({ command: borrowReview.command }));
  });

const refusal = (status: number, message: string) =>
  new ApiRequestError({
    cause: undefined,
    failure: { _tag: "ErrorStatus", body: { message }, status } as never,
    operation: "borrow-action-create",
  });

describe("CreateBorrowAction", () => {
  it.effect("creates the action the API returns", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* create(Effect.succeed(action)), created);
    })
  );

  it.effect("keeps the reason of an API refusal", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* create(Effect.fail(refusal(412, "Insufficient WETH."))),
        ActionCreation.cases.Rejected.make({ reason: "Insufficient WETH." })
      );
    })
  );

  it.effect("fails plainly on a server error or an unreachable API", () =>
    Effect.gen(function* () {
      const failed = ActionCreation.cases.Failed.make({});
      assert.deepStrictEqual(
        yield* create(Effect.fail(refusal(500, "Internal server error"))),
        failed
      );
      assert.deepStrictEqual(
        yield* create(
          Effect.fail(
            new ApiRequestError({
              cause: new Error("offline"),
              failure: { _tag: "Unreachable" },
              operation: "borrow-action-create",
            })
          )
        ),
        failed
      );
    })
  );

  it.effect.each(["FAILED", "SUCCESS", "CANCELED", "STALE"] as const)(
    "fails an action that ended at once (%s)",
    (status) =>
      Effect.gen(function* () {
        assert.deepStrictEqual(
          yield* create(Effect.succeed(borrowAction({ status }))),
          ActionCreation.cases.Failed.make({})
        );
      })
  );
});
