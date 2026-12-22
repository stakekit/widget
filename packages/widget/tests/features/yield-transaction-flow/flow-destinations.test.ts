/**
 * Where each Yield flow goes (spec §5): Earn's and a position's Stake, Exit
 * and Manage flows take their Review's intake, run Steps and Complete under
 * the route they started from, and finish on the page they left.
 */
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";

import { BalanceDataKey } from "../../../src/domain/portfolio/positions.ts";
import { EndFlow } from "../../../src/features/transaction-flow/components/end-flow.ts";
import {
  YieldFlowMessage,
  YieldFlowNoDeps,
  YieldFlowRoute,
} from "../../../src/features/yield-transaction-flow/components/yield-flow.ts";
import type { YieldFlowIntake } from "../../../src/features/yield-transaction-flow/model/review.ts";
import { workflowInputOf } from "../../../src/features/yield-transaction-flow/model/workflow-input.ts";
import { makeDirectTransactionLedger } from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { executionFixture } from "../../support/transaction-workflow.ts";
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
  executionFixture(
    workflowInputOf({
      flow: intake,
      source: { _tag: "Action", action, previewedAt: null },
      subject,
      ledger: makeDirectTransactionLedger(),
      owner,
    }),
    "completed"
  );

const at = DateTime.makeUnsafe("2026-12-10T00:00:00.000Z");

describe("Yield flow destinations", () => {
  it.effect.each(destinations)(
    "runs %s flow from its Review through its own Steps and Complete, back to where it started",
    ([, { intake, review, steps, complete, finish }]) =>
      Effect.gen(function* () {
        // Every flow of a position ends past whichever of them ran.
        const own = destinations
          .filter(([, other]) => other.finish === finish)
          .flatMap(([, flow]) => [
            flow.review._tag,
            flow.steps._tag,
            flow.complete._tag,
          ]);
        const s = yield* Story.make(YieldFlowNoDeps, { route: review, owner });
        s.expectNone();
        assert.deepStrictEqual(s.model.intake, intake);

        s.send(
          YieldFlowMessage.ConfirmedReview({
            action,
            preparation: null,
            previewedAt: null,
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
          .send(YieldFlowMessage.FinishedFlow({}))
          .expectExact(EndFlow.make({ to: finish, own, open: null }));
        s.resolve(EndFlow, "navigated");
      })
  );
});
