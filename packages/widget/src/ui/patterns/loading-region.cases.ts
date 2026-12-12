import { Schema } from "effect";

import { controlledCases } from "../case-samples.ts";
import { Button, LoadingRegion, Skeleton, Stack, Text } from "../index.ts";

export const LoadingRegionCases = controlledCases(
  "LoadingRegion",
  Schema.Boolean,
  {
    pending: {
      initial: true,
      view: (h, loading, set) =>
        Stack(h, { gap: 12 }).children(
          Button(h, {
            label: loading ? "Finish" : "Load",
            onPress: set(!loading),
          }),
          LoadingRegion(h, {
            key: "rate",
            loading,
            placeholder: () =>
              Skeleton(h, { shape: "line", variant: "heading" }),
            content: () =>
              Text(h, { variant: "heading", as: "h2" }).children("4.21% APY"),
          })
        ),
    },
  }
);
