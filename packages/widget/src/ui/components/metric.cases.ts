import { Schema } from "effect";

import { controlledCases, sampleCases } from "../case-samples.ts";
import { ExpandableAmount, Metric, MetricGroup, Stack } from "../index.ts";

export const MetricCases = {
  ...sampleCases("Metric", {
    value: (h) => Metric(h, { label: "Total staked", value: "1,204.5 ETH" }),
    withCaption: (h) =>
      Metric(h, {
        label: "Total staked",
        value: "1,204.5 ETH",
        caption: "$4,012,330.12",
      }),
    lead: (h) =>
      Metric(h, { label: "Portfolio", value: "$12,480.20", size: "lead" }),
    positiveRate: (h) =>
      Metric(h, { label: "APY", value: "4.21%", valueTone: "success" }),
    riskTones: (h) =>
      Stack(h, { direction: "row", gap: 16 }).children(
        Metric(h, { label: "Health", value: "1.4", valueTone: "warning" }),
        Metric(h, { label: "Health", value: "1.05", valueTone: "danger" })
      ),
    group: (h) =>
      MetricGroup(h, {
        metrics: [
          { label: "APY", value: "4.21%", valueTone: "success" },
          { label: "Staked", value: "32 ETH", caption: "$106,600" },
          { label: "Rewards", value: "0.42 ETH" },
        ],
      }),
    groupTwoColumns: (h) =>
      MetricGroup(h, {
        columns: 2,
        framed: true,
        metrics: [
          { label: "APY", value: "4.21%" },
          { label: "Staked", value: "32 ETH" },
          { label: "Rewards", value: "0.42 ETH" },
          { label: "Validators", value: "3" },
        ],
      }),
  }),
  ...controlledCases("Metric", Schema.Boolean, {
    withExpandableAmount: {
      initial: false,
      view: (h, expanded, set) =>
        Metric(h, {
          label: "Balance",
          value: ExpandableAmount(h, {
            short: "1.23K ETH",
            full: "1,234.567891 ETH",
            expanded,
            onToggle: set(!expanded),
          }),
        }),
    },
  }),
};
