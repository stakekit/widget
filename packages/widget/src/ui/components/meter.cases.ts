import { sampleCases } from "../case-samples.ts";
import { Meter, Stack } from "../index.ts";

export const MeterCases = sampleCases("Meter", {
  default: (h) =>
    Meter(h, {
      label: "Loan to value",
      value: 62,
      valueText: "62%",
      scale: { start: "Low risk", end: "Liquidation" },
    }),
  tones: (h) =>
    Stack(h, { gap: 16 }).children(
      ...(["accent", "success", "warning", "danger"] as const).map((tone) =>
        Meter(h, { label: `Health ${tone}`, value: 40, valueText: "40%", tone })
      )
    ),
  withMarker: (h) =>
    Meter(h, {
      label: "Loan to value",
      value: 72,
      valueText: "72%",
      tone: "warning",
      marker: { value: 86, label: "Liquidation at 86%" },
    }),
  compact: (h) =>
    Meter(h, {
      label: "LTV ratio",
      value: 30,
      valueText: "30%",
      size: "compact",
    }),
});
