import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";

import { ActionId } from "../../../src/domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../src/domain/portfolio/positions.ts";
import {
  FinishFlow,
  YieldFlowMessage,
  YieldFlowNoDeps,
  YieldFlowRoute,
} from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import type { YieldFlowIntake } from "../../../src/features/yield-transaction-flow/model/review.ts";
import { workflowInputOf } from "../../../src/features/yield-transaction-flow/model/workflow-input.ts";
/**
 * Where each Yield flow goes (spec §5): Earn's and a position's Stake, Exit
 * and Manage flows take their Review's intake, run Steps and Complete under
 * the route they started from, and finish on the page they left.
 */
import { projectTransactionExecution } from "../../../src/services/transaction-workflow/internal/execution.ts";
import { initializeTransactionWorkflow } from "../../../src/services/transaction-workflow/internal/model.ts";
import { makeDirectTransactionLedger } from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { outsideComponent } from "../../support/commands.ts";
import {
  claimFlow,
  enterFlow,
  enterIntake,
  exitFlow,
  owner,
  previewedAction,
  stake,
  subject,
} from "./fixtures.ts";

const action = previewedAction();
const params = {
  integrationId: stake.id,
  balanceId: BalanceDataKey.make("default"),
};
const position = YieldFlowRoute.PositionDetails({ params });

type Destination = Readonly<{
  intake: YieldFlowIntake;
  review: YieldFlowRoute;
  steps: YieldFlowRoute;
  complete: YieldFlowRoute;
  finish: YieldFlowRoute;
}>;

const enter = enterFlow();
const exit = exitFlow();
const claim = claimFlow();

const destinations: ReadonlyArray<readonly [string, Destination]> = [
  [
    "Earn's",
    {
      intake: enter,
      review: YieldFlowRoute.EarnReview({
        search: { intake: enterIntake() },
      }),
      steps: YieldFlowRoute.EarnSteps(),
      complete: YieldFlowRoute.EarnComplete(),
      finish: YieldFlowRoute.Earn(),
    },
  ],
  [
    "a position's Stake",
    {
      intake: enter,
      review: YieldFlowRoute.PositionStakeReview({
        params,
        search: { intake: enterIntake() },
      }),
      steps: YieldFlowRoute.PositionStakeSteps({ params }),
      complete: YieldFlowRoute.PositionStakeComplete({ params }),
      finish: position,
    },
  ],
  [
    "a position's Exit",
    {
      intake: exit,
      review: YieldFlowRoute.PositionExitReview({
        params,
        search: { intake: exit.intake },
      }),
      steps: YieldFlowRoute.PositionExitSteps({ params }),
      complete: YieldFlowRoute.PositionExitComplete({ params }),
      finish: position,
    },
  ],
  [
    "a position's Manage",
    {
      intake: claim,
      review: YieldFlowRoute.PositionManageReview({
        params,
        search: { intake: claim.intake },
      }),
      steps: YieldFlowRoute.PositionManageSteps({ params }),
      complete: YieldFlowRoute.PositionManageComplete({ params }),
      finish: position,
    },
  ],
];

/** The Execution of `action` for `intake`, completed. */
const completed = (intake: YieldFlowIntake) =>
  projectTransactionExecution({
    _tag: "Completed" as const,
    context: initializeTransactionWorkflow(
      workflowInputOf({
        flow: intake,
        source: { _tag: "Action", action },
        validators: [],
        ledger: makeDirectTransactionLedger(),
        owner,
      })
    ).context,
  });

const at = DateTime.makeUnsafe("2026-12-10T00:00:00.000Z");

describe("Yield flow destinations", () => {
  it.effect.each(destinations)(
    "runs %s flow from its Review through its own Steps and Complete, back to where it started",
    ([, { intake, review, steps, complete, finish }]) =>
      Effect.gen(function* () {
        const s = yield* Story.make(YieldFlowNoDeps, { route: review, owner });
        s.expectNone();
        assert.deepStrictEqual(s.model.intake, intake);

        s.send(
          YieldFlowMessage.ConfirmedReview({
            action,
            preparation: null,
            subject,
          })
        ).expectExact(Router.Push);
        assert.deepStrictEqual(s.pending[0]?.command.args, { route: steps });
        s.resolve(Router.Push, "navigated");

        s.send(YieldFlowMessage.ChangedRoute({ route: steps }))
          .send(
            YieldFlowMessage.ChangedWorkflow({ state: completed(intake), at })
          )
          .expectExact(Router.Replace);
        assert.deepStrictEqual(s.pending[0]?.command.args, {
          route: complete,
        });
        s.resolve(Router.Replace, "navigated");

        s.send(YieldFlowMessage.ChangedRoute({ route: complete }))
          .send(YieldFlowMessage.FinishedFlow())
          .expectExact(FinishFlow);
        assert.deepStrictEqual(s.pending[0]?.command.args, {
          finish,
          depth: 2,
        });
        s.resolve(FinishFlow, "navigated");
      })
  );
});

/** Runs FinishFlow against a memory history that went through `visited`. */
const finishAfter = (
  visited: ReadonlyArray<YieldFlowRoute>,
  args: Readonly<{ finish: YieldFlowRoute; depth: number }>
) => {
  const history = Router.memoryHistory("/");
  return Effect.gen(function* () {
    const router = yield* Router.Router;
    for (const route of visited) yield* router.push(route);
    const finish = yield* FinishFlow;
    const outcome = yield* outsideComponent(finish(args));
    return { outcome, history, location: router.location() };
  }).pipe(
    Effect.provide(
      FinishFlow.layer.pipe(
        Layer.provideMerge(
          Router.memory({ routes: YieldFlowRoute, history, restore: false })
        )
      )
    )
  );
};

describe("FinishFlow", () => {
  it.effect(
    "lands on a Manage flow's position, not on the Earn page a deep link started it from",
    () =>
      Effect.gen(function* () {
        const { outcome, history, location } = yield* finishAfter(
          [
            YieldFlowRoute.PositionManageReview({ params, search: {} }),
            YieldFlowRoute.PositionManageComplete({ params }),
          ],
          { finish: position, depth: 2 }
        );
        assert.strictEqual(outcome, "navigated");
        assert.strictEqual(history.index(), 0);
        assert.deepStrictEqual(location.route, position);
      })
  );

  it.effect(
    "lands on Activity when the continued action's page replaced another tab's",
    () =>
      Effect.gen(function* () {
        const actionParams = { actionId: ActionId.make("action") };
        const { history, location } = yield* finishAfter(
          [
            YieldFlowRoute.ActivityAction({ params: actionParams }),
            YieldFlowRoute.ActivityActionComplete({ params: actionParams }),
          ],
          { finish: YieldFlowRoute.Activity(), depth: 2 }
        );
        assert.strictEqual(history.index(), 0);
        assert.deepStrictEqual(location.route, YieldFlowRoute.Activity());
      })
  );

  it.effect(
    "goes back to the page it started from when that is the finish",
    () =>
      Effect.gen(function* () {
        const { history, location } = yield* finishAfter(
          [
            YieldFlowRoute.Activity(),
            YieldFlowRoute.Earn(),
            YieldFlowRoute.EarnReview({ search: {} }),
            YieldFlowRoute.EarnComplete(),
          ],
          { finish: YieldFlowRoute.Earn(), depth: 2 }
        );
        assert.strictEqual(history.index(), 2);
        assert.deepStrictEqual(location.route, YieldFlowRoute.Earn());
      })
  );
});
