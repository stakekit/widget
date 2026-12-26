/**
 * Where `EndFlow` lands in a history the user reached the flow through, over
 * the real Router: on the page it ends on, wherever that is, or in place of
 * the flow's own entries.
 */
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Router } from "effect/ui";

import { ActionId } from "../../../src/domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../src/domain/portfolio/positions.ts";
import { EndFlow } from "../../../src/features/transaction-flow/components/end-flow.ts";
import { YieldFlowRoute } from "../../../src/features/yield-transaction-flow/views.ts";
import { outsideComponent } from "../../support/commands.ts";
import { testRouterLayer } from "../../support/router.ts";
import { stake } from "../yield-transaction-flow/fixtures.ts";

const earnFlow = ["EarnReview", "EarnSteps", "EarnComplete"];
const manageFlow = [
  "PositionManageReview",
  "PositionManageSteps",
  "PositionManageComplete",
];
const continuation = [
  "ActivityAction",
  "ActivityActionSteps",
  "ActivityActionComplete",
];

const params = {
  integrationId: stake.id,
  balanceId: BalanceDataKey.make("default"),
};
const position = YieldFlowRoute.PositionDetails({ params });
const first = { actionId: ActionId.make("first") };
const second = { actionId: ActionId.make("second") };

/** Ends a flow after `visited`, and the history up to where it lands. */
const endAfter = (
  visited: ReadonlyArray<YieldFlowRoute>,
  args: Readonly<{ to: YieldFlowRoute; own: ReadonlyArray<string> }>
) => {
  const history = Router.memoryHistory("/");
  return Effect.gen(function* () {
    const router = yield* Router.Router;
    for (const route of visited) yield* router.push(route);
    const end = yield* EndFlow;
    const outcome = yield* outsideComponent(end({ ...args, open: null }));
    assert.strictEqual(outcome, "navigated");
    return history.entries().slice(0, history.index() + 1);
  }).pipe(
    Effect.provide(
      EndFlow.layer.pipe(
        Layer.provideMerge(testRouterLayer({ routes: YieldFlowRoute, history }))
      )
    )
  );
};

describe("EndFlow", () => {
  it.effect("goes back to the last entry showing the page", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* endAfter(
          [
            YieldFlowRoute.Activity(),
            YieldFlowRoute.Earn(),
            YieldFlowRoute.EarnReview(),
            YieldFlowRoute.EarnReview({ search: {} }),
            YieldFlowRoute.EarnComplete(),
          ],
          { to: YieldFlowRoute.Earn(), own: earnFlow }
        ),
        ["/", "/activity", "/"]
      );
    })
  );

  it.effect("goes back past the other actions the user opened", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* endAfter(
          [
            YieldFlowRoute.Activity(),
            YieldFlowRoute.ActivityAction({ params: first }),
            YieldFlowRoute.ActivityAction({ params: second }),
            YieldFlowRoute.ActivityActionComplete({ params: second }),
          ],
          { to: YieldFlowRoute.Activity(), own: continuation }
        ),
        ["/", "/activity"]
      );
    })
  );

  it.effect("drops the search the page was opened with", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* endAfter(
          [
            YieldFlowRoute.PositionDetails({
              params,
              search: { selectValidator: "RESTAKE_REWARDS" },
            }),
            YieldFlowRoute.PositionManageReview({ params }),
            YieldFlowRoute.PositionManageComplete({ params }),
          ],
          { to: position, own: manageFlow }
        ),
        ["/", YieldFlowRoute.print(position)]
      );
    })
  );

  it.effect("replaces the entries of a flow opened from another page", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* endAfter(
          [
            YieldFlowRoute.PositionManageReview({ params }),
            YieldFlowRoute.PositionManageComplete({ params }),
          ],
          { to: position, own: manageFlow }
        ),
        ["/", YieldFlowRoute.print(position)]
      );
    })
  );

  it.effect("stays where the user already went", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* endAfter(
          [
            YieldFlowRoute.EarnReview(),
            YieldFlowRoute.EarnSteps(),
            YieldFlowRoute.Activity(),
          ],
          { to: YieldFlowRoute.Earn(), own: earnFlow }
        ),
        ["/", "/review", "/steps", "/activity"]
      );
    })
  );
});
