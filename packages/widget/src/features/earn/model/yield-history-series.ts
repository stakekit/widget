import { DateTime } from "effect";

import type {
  HistoryPeriod,
  HistoryPoint,
} from "../../../domain/portfolio/models.ts";
import { historyStart } from "./history-chart.ts";

export type YieldHistorySeries = {
  /** Only a first, empty bounded period needs a check for older history. */
  readonly state: "loading" | "drawn" | "empty" | "check" | "hidden";
  /** A failed refresh may still have usable points. */
  readonly hasFailed: boolean;
  readonly isRefreshing: boolean;
  /** The period `points` belong to, which lags the selected one while it loads. */
  readonly period: HistoryPeriod;
  readonly points: ReadonlyArray<HistoryPoint>;
};

export const toHistoryPoints = <Item>(
  items: ReadonlyArray<Item>,
  toPoint: (item: Item) => HistoryPoint
): ReadonlyArray<HistoryPoint> =>
  items
    .map(toPoint)
    .sort(
      (left, right) =>
        DateTime.toEpochMillis(left.timestamp) -
        DateTime.toEpochMillis(right.timestamp)
    );

/** Two distinct samples must survive the same cut-off as the chart's axis. */
const canDraw = (
  points: ReadonlyArray<HistoryPoint>,
  period: HistoryPeriod,
  now: DateTime.Utc | null
) => {
  const latest = points.at(-1);
  if (!latest) return false;
  const lastTime = DateTime.toEpochMillis(latest.timestamp);
  const previous = points.findLast(
    (point) => DateTime.toEpochMillis(point.timestamp) < lastTime
  );
  if (!previous) return false;
  const start = historyStart(
    period,
    Math.max(now ? DateTime.toEpochMillis(now) : 0, lastTime)
  );
  return start === null || DateTime.toEpochMillis(previous.timestamp) >= start;
};

export const resolveYieldHistorySeries = ({
  hasFailed,
  isWaiting,
  period,
  points,
  now,
  previouslyDrawn,
}: {
  readonly hasFailed: boolean;
  readonly isWaiting: boolean;
  readonly period: HistoryPeriod;
  readonly points: ReadonlyArray<HistoryPoint> | null;
  readonly now: DateTime.Utc | null;
  readonly previouslyDrawn: boolean;
}): YieldHistorySeries => {
  if (points && canDraw(points, period, now)) {
    return {
      state: "drawn",
      hasFailed,
      isRefreshing: isWaiting,
      period,
      points,
    };
  }

  // Never label a lone or out-of-range snapshot as the current metric.
  const empty = { period, points: [], hasFailed, isRefreshing: false } as const;
  if (hasFailed) return { ...empty, state: "empty", isRefreshing: isWaiting };
  if (points === null || isWaiting) return { ...empty, state: "loading" };
  if (previouslyDrawn) return { ...empty, state: "empty" };
  return { ...empty, state: period === "all" ? "hidden" : "check" };
};
