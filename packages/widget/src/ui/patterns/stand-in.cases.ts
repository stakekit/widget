import { Schema } from "effect";

import { controlledCases } from "../case-samples.ts";
import { Button, Card, Skeleton, Stack, StandIn, Text } from "../index.ts";

/** A card whose content settles behind a skeleton until a press. */
export const StandInCases = controlledCases("StandIn", Schema.Boolean, {
  settling: {
    initial: true,
    view: (h, settling, set) =>
      Stack(h, { gap: 12 }).children(
        Button(h, { label: "Settle", onPress: set(false) }),
        StandIn(h, {
          show: settling,
          standIn: Skeleton(h, { shape: "rect", height: "lg" }),
          content: Card(h).children(
            Text(h, { variant: "heading", as: "h2" }).children("4.21% APY")
          ),
          testIds: { standIn: "stand-in", content: "content" },
        })
      ),
  },
  settled: {
    initial: false,
    view: (h, settling) =>
      StandIn(h, {
        show: settling,
        standIn: Skeleton(h, { shape: "rect", height: "lg" }),
        content: Card(h).children(
          Text(h, { variant: "heading", as: "h2" }).children("4.21% APY")
        ),
      }),
  },
});
