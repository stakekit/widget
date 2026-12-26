import { DateTime, Schema } from "effect";
import { describe, expect, it } from "vitest";

import { UtcDateTimeFromString } from "../../../../src/domain/finance/scalars.ts";
import { resolveYieldHistorySeries } from "../../../../src/features/earn/model/yield-history-series.ts";

const start = Schema.decodeSync(UtcDateTimeFromString)(
  "2026-06-01T00:00:00.000Z"
);
const points = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    timestamp: DateTime.add(start, { days: index }),
    value: 4 + index,
  }));

const selected = {
  hasFailed: false,
  isWaiting: false,
  period: "90d",
  points: points(2),
  now: DateTime.add(start, { days: 90 }),
  previouslyDrawn: false,
} as const;

describe("Earn history chart ranges", () => {
  it("keeps the displayed points while the query refreshes", () => {
    expect(
      resolveYieldHistorySeries({ ...selected, isWaiting: true })
    ).toMatchObject({
      state: "drawn",
      isRefreshing: true,
      period: "90d",
      points: selected.points,
    });
  });

  it("keeps a previous range reachable when weekly sampling is too sparse", () => {
    expect(
      resolveYieldHistorySeries({
        ...selected,
        period: "all",
        points: points(1),
        previouslyDrawn: true,
      }).state
    ).toBe("empty");
  });

  it("checks older history if only one point survives the time-axis cutoff", () => {
    expect(
      resolveYieldHistorySeries({
        ...selected,
        now: DateTime.add(selected.now, { minutes: 1 }),
      })
    ).toMatchObject({ state: "check", points: [] });
  });

  it("does not draw a vertical line for duplicate timestamps", () => {
    expect(
      resolveYieldHistorySeries({
        ...selected,
        period: "all",
        points: [...points(1), ...points(1)],
      }).state
    ).toBe("hidden");
  });

  it("reports loading before any range has points", () => {
    expect(
      resolveYieldHistorySeries({
        ...selected,
        isWaiting: true,
        points: null,
      })
    ).toMatchObject({ state: "loading", isRefreshing: false, points: [] });
  });
});
