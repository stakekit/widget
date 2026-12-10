import { DateTime, Schema } from "effect";
import { describe, expect, it } from "vitest";

import { UtcDateTimeFromString } from "../../../../src/domain/finance/scalars.ts";
import {
  canRenderYieldHistorySeries,
  resolveYieldHistorySeries,
} from "../../../../src/features/earn/model/yield-history-series.ts";

const start = Schema.decodeSync(UtcDateTimeFromString)(
  "2026-06-01T00:00:00.000Z"
);
const points = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    timestamp: DateTime.add(start, { days: index }),
    value: 4 + index,
  }));

const ninetyDays = resolveYieldHistorySeries({
  hasFailed: false,
  isWaiting: false,
  period: "90d",
  points: points(2),
  previous: null,
});

describe("Earn history chart ranges", () => {
  it("keeps the displayed points while another range loads", () => {
    expect(
      resolveYieldHistorySeries({
        hasFailed: false,
        isWaiting: true,
        period: "1y",
        points: null,
        previous: ninetyDays,
      })
    ).toMatchObject({
      isLoading: false,
      isRefreshing: true,
      period: "90d",
      points: ninetyDays.points,
    });
  });

  it("stays renderable when another range has too few points", () => {
    const month = resolveYieldHistorySeries({
      hasFailed: false,
      isWaiting: false,
      period: "30d",
      points: [],
      previous: ninetyDays,
    });
    expect(month).toMatchObject({ period: "30d", points: [] });
    expect(canRenderYieldHistorySeries(month)).toBe(true);
  });

  it("reports loading before any range has points", () => {
    expect(
      resolveYieldHistorySeries({
        hasFailed: false,
        isWaiting: true,
        period: "90d",
        points: null,
        previous: null,
      })
    ).toMatchObject({ isLoading: true, isRefreshing: false, points: [] });
  });
});
