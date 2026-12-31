import { DateTime, Schema } from "effect";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import { UtcDateTimeFromString } from "../../../../src/domain/finance/scalars.ts";
import {
  toRewardRateHistoryChartPoint,
  toTvlHistoryChartPoint,
} from "../../../../src/features/earn/model/history-chart-points.ts";
import {
  getRewardRateHistoryChart,
  getTvlHistoryChart,
} from "../../../../src/features/earn/model/history-chart.ts";
import { toHistoryPoints } from "../../../../src/features/earn/model/yield-history-series.ts";
import { getYieldFigures } from "../../../../src/features/yield-presentation/model/yield-figures.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import { yieldApiYieldFixture } from "../../../fixtures/index.ts";

const t = standaloneTranslator("en").t;

const timestamp = Schema.decodeSync(UtcDateTimeFromString)(
  "2026-06-01T00:00:00.000Z"
);

describe("history chart adapters", () => {
  it("converts a reward rate ratio to a chart percentage", () => {
    const rewardPoint = toRewardRateHistoryChartPoint({
      timestamp,
      rewardRate: exactDecimal("0.0312"),
    });

    expect(rewardPoint.value).toBe(3.12);
  });
});

describe("TVL history chart", () => {
  const parse = Schema.decodeSync(UtcDateTimeFromString);
  const vault = yieldApiYieldFixture({
    statistics: { tvl: "883.2912", tvlUsd: "1980000" },
  });
  const yieldDto = {
    ...vault,
    mechanics: { ...vault.mechanics, type: "vault" as const },
  };
  const points = toHistoryPoints(
    [
      {
        timestamp: parse("2026-11-05T00:00:00.000Z"),
        tvl: exactDecimal("883.2912"),
      },
      {
        timestamp: parse("2026-08-09T00:00:00.000Z"),
        tvl: exactDecimal("1500.5"),
      },
      {
        timestamp: parse("2026-09-22T00:00:00.000Z"),
        tvl: exactDecimal("1012.75"),
      },
    ],
    toTvlHistoryChartPoint
  );
  const now = parse("2026-11-06T12:00:00.000Z");
  const figures = getYieldFigures({ locale: "en", t, yieldDto });
  const chart = getTvlHistoryChart({
    locale: "en",
    now,
    period: "90d",
    points,
    symbol: yieldDto.token.symbol,
    t,
    tvl: figures.tvl,
  });

  it("plots TVL in the yield's token units, on a token axis", () => {
    expect(chart.data.map((point) => point.value)).toEqual([
      1500.5, 1012.75, 883.2912,
    ]);
    expect(chart.valueAxis.ticks).toEqual([800, 1000, 1200, 1400, 1600]);
    expect(chart.valueAxis.labels).toEqual([
      "800",
      "1.0K",
      "1.2K",
      "1.4K",
      "1.6K",
    ]);
    expect(chart.formatValue(1012.75)).toBe("1,012.75 ETH");
  });

  it("words each point's hint: its value in token units and its UTC day", () => {
    expect(chart.data[1]).toMatchObject({
      valueText: "1,012.75 ETH",
      timeText: "Sep 22, 2026",
    });
  });

  it("heads the chart with the USD TVL and the token amount beneath", () => {
    expect(chart.title).toBe("TVL");
    expect(chart.figure).toBe("$1.98M");
    expect(chart.secondary).toBe("≈ 883.29 ETH");
    expect(figures.tvl).toEqual({ usd: "$1.98M", token: "≈ 883.29 ETH" });
  });

  it("labels the latest point as the header's token figure reads", () => {
    expect(chart.latestLabel).toBe("883.29 ETH");
    expect(chart.secondary).toBe(`≈ ${chart.latestLabel}`);
  });

  it("spans the selected range, even where the series starts later", () => {
    const late = getTvlHistoryChart({
      locale: "en",
      now,
      period: "90d",
      points: points.slice(1),
      symbol: "ETH",
      t,
      tvl: figures.tvl,
    });
    const [start, , end] = late.timeAxis.ticks;

    expect(end).toBe(DateTime.toEpochMillis(now));
    expect(start).toBe(
      DateTime.toEpochMillis(DateTime.makeUnsafe("2026-08-08T12:00:00.000Z"))
    );
    expect(late.timeAxis.labels).toEqual(["Aug 8", "Sep 22", "Nov 6"]);
    expect(late.caption).toBeNull();
  });

  it("starts the axis exactly the range before now, leaving older points out", () => {
    const month = getTvlHistoryChart({
      locale: "en",
      now,
      period: "30d",
      points,
      symbol: "ETH",
      t,
      tvl: figures.tvl,
    });
    const [start, , end] = month.timeAxis.ticks;

    expect(end).toBe(DateTime.toEpochMillis(now));
    expect(start).toBe(
      DateTime.toEpochMillis(DateTime.makeUnsafe("2026-10-07T12:00:00.000Z"))
    );
    expect(month.data.map((point) => point.value)).toEqual([883.2912]);
    expect(month.valueAxis.ticks.every((tick) => tick < 1000)).toBe(true);
  });

  it("says when the series ends before the range does", () => {
    const stale = getTvlHistoryChart({
      locale: "en",
      now,
      period: "90d",
      points: points.slice(0, 2),
      symbol: "ETH",
      t,
      tvl: figures.tvl,
    });

    expect(stale.caption).toBe("Data to Sep 22");
    expect(stale.latestLabel).toBe("1,012.75 ETH");
  });
});

describe("Reward rate history chart", () => {
  const parse = Schema.decodeSync(UtcDateTimeFromString);
  const points = toHistoryPoints(
    [
      {
        timestamp: parse("2026-10-20T00:00:00.000Z"),
        rewardRate: exactDecimal("0.0158"),
      },
      {
        timestamp: parse("2026-11-05T00:00:00.000Z"),
        rewardRate: exactDecimal("0.017"),
      },
    ],
    toRewardRateHistoryChartPoint
  );
  const input = {
    locale: "en",
    now: parse("2026-11-06T12:00:00.000Z"),
    period: "30d",
    points,
    t,
  } as const;

  it("titles the chart with the yield's rate type and the latest rate", () => {
    const chart = getRewardRateHistoryChart({
      ...input,
      rate: {
        label: "APR",
        rateType: "APR",
        value: "1.60%",
        ratio: exactDecimal("0.016"),
      },
    });

    expect(chart.title).toBe("APR");
    expect(chart.figure).toBe("1.70%");
    expect(chart.latestLabel).toBe("1.70%");
  });

  it("titles the chart with the yield's rate before any point loads", () => {
    const chart = getRewardRateHistoryChart({
      ...input,
      points: [],
      rate: {
        label: "APY",
        rateType: "APY",
        value: "1.60%",
        ratio: exactDecimal("0.016"),
      },
    });

    expect(chart.title).toBe("APY");
    expect(chart.figure).toBe("1.60%");
  });

  it("reads as a reward rate when the yield has none to quote", () => {
    const chart = getRewardRateHistoryChart({ ...input, rate: null });

    expect(chart.title).toBe("Reward rate");
  });

  it("dates a hovered point by its UTC day, west of UTC too", () => {
    // Node reads TZ at call time; midnight UTC is the previous evening here.
    vi.stubEnv("TZ", "America/Los_Angeles");
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    const chart = getRewardRateHistoryChart({ ...input, rate: null });

    expect(
      chart.formatTime(
        DateTime.toEpochMillis(DateTime.makeUnsafe("2026-11-05T00:00:00.000Z"))
      )
    ).toBe("Nov 5, 2026");
  });

  it("spans at least half a percentage point so a steady rate reads steady", () => {
    const steady = toHistoryPoints(
      [
        {
          timestamp: parse("2026-10-20T00:00:00.000Z"),
          rewardRate: exactDecimal("0.0588"),
        },
        {
          timestamp: parse("2026-11-05T00:00:00.000Z"),
          rewardRate: exactDecimal("0.0583"),
        },
      ],
      toRewardRateHistoryChartPoint
    );

    const chart = getRewardRateHistoryChart({
      ...input,
      points: steady,
      rate: null,
    });

    expect(chart.valueAxis.ticks).toEqual([5.6, 5.8, 6, 6.2]);
  });

  it("keeps that span above zero for a rate near zero", () => {
    const low = toHistoryPoints(
      [
        {
          timestamp: parse("2026-10-20T00:00:00.000Z"),
          rewardRate: exactDecimal("0.001"),
        },
        {
          timestamp: parse("2026-11-05T00:00:00.000Z"),
          rewardRate: exactDecimal("0.0012"),
        },
      ],
      toRewardRateHistoryChartPoint
    );

    const chart = getRewardRateHistoryChart({
      ...input,
      points: low,
      rate: null,
    });

    expect(chart.valueAxis.ticks).toEqual([0, 0.2, 0.4, 0.6]);
  });

  it("leaves a rate that moves by more than the span on its own range", () => {
    const moving = toHistoryPoints(
      [
        {
          timestamp: parse("2026-10-20T00:00:00.000Z"),
          rewardRate: exactDecimal("0.01"),
        },
        {
          timestamp: parse("2026-11-05T00:00:00.000Z"),
          rewardRate: exactDecimal("0.05"),
        },
      ],
      toRewardRateHistoryChartPoint
    );

    const chart = getRewardRateHistoryChart({
      ...input,
      points: moving,
      rate: null,
    });

    expect(chart.valueAxis.ticks).toEqual([1, 2, 3, 4, 5]);
  });
});
