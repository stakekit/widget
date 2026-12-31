import { DateTime, Duration } from "effect";
import type { TFunction } from "i18next";

import { exactDecimal } from "../../../domain/finance/exact.ts";
import type {
  HistoryPeriod,
  HistoryPoint,
} from "../../../domain/portfolio/models.ts";
import { formatDateTime, formatTimeAxis } from "../../../shared/lib/date.ts";
import {
  formatAmountAxis,
  formatPercentAxis,
  formatRoundedPercent,
  getValueAxisTicks,
} from "../../../shared/lib/number-format.ts";
import {
  formatTvlAmount,
  type YieldRateFigure,
  type YieldTvlFigure,
} from "../../yield-presentation/index.ts";

// History is sampled per day, week, or month at UTC midnight; formatting in
// any other zone would show the neighbouring calendar day.
const historyTimeZone = DateTime.zoneMakeNamedUnsafe("UTC");

/** How far back each period reaches from now; `all` from the first point. */
const periodSpans = {
  "30d": Duration.days(30),
  "90d": Duration.days(90),
  "1y": Duration.days(365),
  all: null,
} satisfies Record<HistoryPeriod, Duration.Duration | null>;

/** Share the exact cut-off between deciding whether to draw and drawing. */
export const historyStart = (period: HistoryPeriod, end: number) => {
  const span = periodSpans[period];
  return span ? end - Duration.toMillis(span) : null;
};

/**
 * A series whose latest point is older than this has stopped early: longer
 * than one missed sample at the period's sampling (daily up to 90 days,
 * weekly beyond).
 */
const stalePeriods = {
  "30d": Duration.days(2),
  "90d": Duration.days(2),
  "1y": Duration.days(14),
  all: Duration.days(14),
} satisfies Record<HistoryPeriod, Duration.Duration>;

/**
 * The least a reward-rate axis spans, in percentage points: drawn over its own
 * range, a rate that moves by hundredths of a point reads as a cliff.
 */
const minimumRateAxisSpan = 0.5;

/**
 * The values a reward-rate axis spans: the series, widened evenly to
 * `minimumRateAxisSpan` when it moves less, and never widened below zero.
 */
const rateAxisValues = (values: ReadonlyArray<number>) => {
  if (values.length === 0) return values;
  const low = Math.min(...values);
  const missing = minimumRateAxisSpan - (Math.max(...values) - low);
  if (missing <= 0) return values;
  const widenedLow = low - missing / 2;
  const bottom = low < 0 ? widenedLow : Math.max(0, widenedLow);

  return [bottom, bottom + minimumRateAxisSpan];
};

type HistoryChartAxis = {
  /** Lowest or earliest first; the axis spans the first to the last. */
  readonly ticks: ReadonlyArray<number>;
  /** One label per tick. */
  readonly labels: ReadonlyArray<string>;
};

/** A history chart ready to draw: its header, its series and its axes. */
export type HistoryChart = {
  readonly title: string;
  /** The figure beside the title, such as the latest rate "1.70%". */
  readonly figure: string | null;
  /** A line under the title, such as the TVL in token units. */
  readonly secondary: string | null;
  /**
   * The points, `time` in epoch milliseconds, earliest first, each with how
   * its hint reads.
   */
  readonly data: ReadonlyArray<{
    readonly time: number;
    readonly value: number;
    readonly valueText: string;
    readonly timeText: string;
  }>;
  readonly valueAxis: HistoryChartAxis;
  /** Spans the selected period up to now, even where the data stops short. */
  readonly timeAxis: HistoryChartAxis;
  /** The latest point's value, labelled at its dot. */
  readonly latestLabel: string | null;
  /** Says the series ends before the period does, such as "Data to Sep 16". */
  readonly caption: string | null;
  /** Formats a hovered value. */
  readonly formatValue: (value: number) => string;
  /** Formats a hovered time. */
  readonly formatTime: (time: number) => string;
};

type HistoryChartInput = {
  readonly locale: string;
  /** The presentation clock's now; null until it reads. */
  readonly now: DateTime.Utc | null;
  readonly period: HistoryPeriod;
  readonly points: ReadonlyArray<HistoryPoint>;
  readonly t: TFunction;
};

const formatHistoryDate = (
  time: number,
  locale: string,
  options: Pick<Intl.DateTimeFormatOptions, "year">
) =>
  formatDateTime(DateTime.makeUnsafe(time), {
    timeZone: historyTimeZone,
    locale,
    month: "short",
    day: "numeric",
    ...options,
  });

const getHistoryChart = (
  { locale, now, period, points, t }: HistoryChartInput,
  {
    axisValues,
    figure,
    formatValue,
    formatValueAxis,
    secondary,
    title,
  }: {
    /** The values the value axis spans, from the period's series values. */
    readonly axisValues: (
      values: ReadonlyArray<number>
    ) => ReadonlyArray<number>;
    readonly figure: string | null;
    readonly formatValue: (value: number) => string;
    readonly formatValueAxis: (
      ticks: ReadonlyArray<number>
    ) => ReadonlyArray<string>;
    readonly secondary: string | null;
    readonly title: string;
  }
): HistoryChart => {
  const series = points.map((point) => ({
    time: DateTime.toEpochMillis(point.timestamp),
    value: point.value,
  }));
  const seriesLatest = series.at(-1);
  const end = Math.max(
    now ? DateTime.toEpochMillis(now) : 0,
    seriesLatest?.time ?? 0
  );
  // A bounded period starts exactly its span before the end, and points older
  // than that fall outside it; `all` starts at the first point.
  const start = historyStart(period, end) ?? series[0]?.time ?? end;
  const formatTime = (time: number) =>
    formatHistoryDate(time, locale, { year: "numeric" });
  const data = series
    .filter((point) => point.time >= start)
    .map((point) => ({
      ...point,
      valueText: formatValue(point.value),
      timeText: formatTime(point.time),
    }));
  const latest = data.at(-1);
  const valueTicks = getValueAxisTicks(
    axisValues(data.map((point) => point.value))
  );
  const timeTicks = latest ? [start, (start + end) / 2, end] : [];
  const endsEarly =
    seriesLatest !== undefined &&
    end - seriesLatest.time > Duration.toMillis(stalePeriods[period]);

  return {
    title,
    figure,
    secondary,
    data,
    valueAxis: { ticks: valueTicks, labels: formatValueAxis(valueTicks) },
    timeAxis: {
      ticks: timeTicks,
      labels: formatTimeAxis(timeTicks, { locale, timeZone: historyTimeZone }),
    },
    latestLabel: latest ? formatValue(latest.value) : null,
    caption: endsEarly
      ? t("earn_details.chart_data_to", {
          date: formatHistoryDate(seriesLatest.time, locale, {}),
        })
      : null,
    formatValue,
    formatTime,
  };
};

/**
 * The reward-rate history: points in percent, titled with the yield's rate
 * type ("APY", "APR") and the latest point. Before any point loads the figure
 * shows the yield's rate; without a rate the title reads "Reward rate".
 */
export const getRewardRateHistoryChart = ({
  rate,
  ...input
}: HistoryChartInput & { readonly rate: YieldRateFigure | null }) => {
  const { locale, points, t } = input;
  const formatValue = (value: number) =>
    formatRoundedPercent(exactDecimal(value).div(100), locale);
  const latest = points.at(-1);

  return getHistoryChart(input, {
    axisValues: rateAxisValues,
    figure: latest ? formatValue(latest.value) : (rate?.value ?? null),
    formatValue,
    formatValueAxis: (ticks) =>
      formatPercentAxis(
        ticks.map((tick) => exactDecimal(tick).div(100)),
        locale
      ),
    secondary: null,
    title: rate?.label ?? t("earn_details.reward_rate"),
  });
};

/**
 * The TVL history: points in the yield's token units, on a token axis,
 * titled with the USD TVL and the token amount beneath it. The latest point
 * reads through the same formatter as that token amount.
 */
export const getTvlHistoryChart = ({
  symbol,
  tvl,
  ...input
}: HistoryChartInput & {
  /** The token the history counts in, the yield's own. */
  readonly symbol: string;
  readonly tvl: YieldTvlFigure | null;
}) => {
  const { locale, points, t } = input;
  const formatValue = (value: number) => formatTvlAmount(value, symbol, locale);
  const latest = points.at(-1);

  return getHistoryChart(input, {
    axisValues: (values) => values,
    figure: tvl?.usd ?? (latest ? formatValue(latest.value) : null),
    formatValue,
    formatValueAxis: (ticks) => formatAmountAxis(ticks, locale),
    secondary: tvl?.token ?? null,
    title: t("earn_details.tvl"),
  });
};
