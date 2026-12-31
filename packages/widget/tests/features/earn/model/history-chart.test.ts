import { type DateTime, Schema } from "effect";
import { describe, expect, it } from "vitest";

import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import { UtcDateTimeFromString } from "../../../../src/domain/finance/scalars.ts";
import type { HistoryPoint } from "../../../../src/domain/portfolio/models.ts";
import { getRewardRateHistoryChart } from "../../../../src/features/earn/model/history-chart.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";

const parseDate = (iso: string): DateTime.Utc =>
  Schema.decodeSync(UtcDateTimeFromString)(iso);

const samplePoints: ReadonlyArray<HistoryPoint> = [
  { timestamp: parseDate("2026-06-02T00:00:00.000Z"), value: 6.5 },
  { timestamp: parseDate("2026-06-15T00:00:00.000Z"), value: 6.85 },
  { timestamp: parseDate("2026-07-01T00:00:00.000Z"), value: 7.19 },
];

const chart = (locale: "en" | "fr" = "en", points = samplePoints) =>
  getRewardRateHistoryChart({
    locale,
    now: parseDate("2026-07-01T12:00:00.000Z"),
    period: "30d",
    points,
    rate: {
      label: "APY",
      rateType: "APY",
      value: "7.10%",
      ratio: exactDecimal("0.071"),
    },
    t: standaloneTranslator(locale).t,
  });

describe("Reward-rate history chart", () => {
  it("is titled by the rate type, with the latest point beside it", () => {
    expect(chart()).toMatchObject({ title: "APY", figure: "7.19%" });
  });

  it("shows the Yield's rate beside the title before any point loads", () => {
    expect(chart("en", [])).toMatchObject({ figure: "7.10%", data: [] });
  });

  it("labels the value axis in round ticks of one precision", () => {
    expect(chart().valueAxis.labels).toEqual([
      "6.4%",
      "6.6%",
      "6.8%",
      "7.0%",
      "7.2%",
    ]);
  });

  it("gives each point the value and date its hint reads", () => {
    expect(chart().data[1]).toMatchObject({
      valueText: "6.85%",
      timeText: "Jun 15, 2026",
    });
  });

  it("formats dates in the chart's locale", () => {
    expect(chart("fr").data[1]?.timeText).toBe("15 juin 2026");
  });
});
