import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";

import { DashboardRoute } from "../../../src/layouts/routes.ts";
import {
  borrowEntryFlowDetails,
  borrowReview,
  positionMarketId,
  withdrawReview,
} from "../../features/borrow-transaction-flow/fixtures.ts";
import { makeBorrowIntegration } from "../../fixtures/borrow.ts";

/** A route as the Router keeps it: printed to its path, then parsed back. */
const throughPath = (route: DashboardRoute) =>
  Option.getOrThrow(DashboardRoute.parse(DashboardRoute.print(route)));

describe("Borrow Review intake", () => {
  it("carries a Borrow entry's action and market details through Review's path", () => {
    const route = DashboardRoute.BorrowReview({
      search: {
        intake: {
          review: {
            ...borrowReview,
            riskVerdict: { _tag: "Warn", warnings: ["RiskCapacityExceeded"] },
          },
          details: {
            ...borrowEntryFlowDetails,
            integration: makeBorrowIntegration(),
          },
        },
      },
    });

    assert.deepStrictEqual(throughPath(route), route);
  });

  it("carries a market position's action through its Review's path", () => {
    const route = DashboardRoute.BorrowPositionReview({
      params: { marketId: positionMarketId },
      search: {
        intake: {
          ...withdrawReview,
          riskVerdict: { _tag: "Block", reason: "healthFactor" },
          summary: {
            ...withdrawReview.summary,
            riskStatus: "available",
            projectedLtv: "0.5",
            currentHealthFactor: "1.2",
          },
        },
      },
    });

    assert.deepStrictEqual(throughPath(route), route);
  });

  it("opens Review without an intake after the intake is lost", () => {
    assert.deepStrictEqual(
      throughPath(DashboardRoute.BorrowReview({ search: {} })),
      DashboardRoute.BorrowReview({ search: {} })
    );
  });
});
