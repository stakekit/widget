import { sampleCases } from "../case-samples.ts";
import { Metric, Stack, TimeSeriesChart } from "../index.ts";

const day = 86_400_000;
/** Aug 8, 2026, 00:00 UTC. */
const start = 1_786_147_200_000;

/** A reward rate over 90 days, sampled every three. */
const rates = Array.from({ length: 31 }, (_, index) => {
  const value = 1.6 + 0.08 * Math.sin(index / 4) + index * 0.002;
  const time = start + index * 3 * day;
  return {
    time,
    value,
    valueText: `${value.toFixed(2)}%`,
    timeText: `Day ${String(index * 3 + 1)} of 90`,
  };
});

const valueAxis = {
  ticks: [1.5, 1.6, 1.7, 1.8],
  labels: ["1.5%", "1.6%", "1.7%", "1.8%"],
};

const timeAxis = {
  ticks: [start, start + 45 * day, start + 90 * day],
  labels: ["Aug 8", "Sep 22", "Nov 6"],
};

const chart = {
  label: "Reward rate history",
  valueAxis,
  timeAxis,
};

export const TimeSeriesChartCases = sampleCases("TimeSeriesChart", {
  history: (h) =>
    TimeSeriesChart(h, { ...chart, data: rates, latestLabel: "1.72%" }),
  captioned: (h) =>
    TimeSeriesChart(h, {
      ...chart,
      data: rates.slice(0, 20),
      caption: "Data to Oct 5",
    }),
  reloading: (h) =>
    TimeSeriesChart(h, { ...chart, data: rates, loading: true }),
  loading: (h) => TimeSeriesChart(h, { ...chart, data: [], loading: true }),
  placeholder: (h) => TimeSeriesChart(h, { label: chart.label, loading: true }),
  empty: (h) =>
    Stack(h, { gap: 12 }).children(
      Metric(h, { label: "APY", value: "1.72%" }),
      TimeSeriesChart(h, { ...chart, data: rates.slice(0, 1) })
    ),
});
