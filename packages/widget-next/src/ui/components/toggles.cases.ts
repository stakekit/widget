import { Schema } from "effect";

import { controlledCases } from "../case-samples.ts";
import { ChipGroup, SegmentedControl } from "../index.ts";

const periods = [
  { value: "day", label: "1D" },
  { value: "week", label: "1W" },
  { value: "month", label: "1M" },
  { value: "year", label: "1Y", disabled: true },
] as const;

const filters = [
  { value: "stake", label: "Stake", count: "12" },
  { value: "unstake", label: "Unstake", count: "3" },
  { value: "claim", label: "Claim" },
  { value: "failed", label: "Failed", disabled: true },
] as const;

export const SegmentedControlCases = controlledCases(
  "SegmentedControl",
  Schema.Literals(["day", "week", "month", "year"]),
  {
    periods: {
      initial: "week",
      view: (h, value, set) =>
        SegmentedControl(h, {
          options: periods,
          value,
          onChange: set,
          label: "Chart period",
        }),
    },
    disabled: {
      initial: "day",
      view: (h, value, set) =>
        SegmentedControl(h, {
          options: periods,
          value,
          onChange: set,
          label: "Chart period",
          disabled: true,
        }),
    },
  }
);

export const ChipGroupCases = controlledCases(
  "ChipGroup",
  Schema.Array(Schema.Literals(["stake", "unstake", "claim", "failed"])),
  {
    filters: {
      initial: ["stake"],
      view: (h, value, set) =>
        ChipGroup(h, {
          options: filters,
          value,
          onChange: set,
          label: "Activity filters",
        }),
    },
    disabled: {
      initial: [],
      view: (h, value, set) =>
        ChipGroup(h, {
          options: filters,
          value,
          onChange: set,
          label: "Activity filters",
          disabled: true,
        }),
    },
  }
);
