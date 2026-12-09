import { Schema } from "effect";

import {
  controlledCases,
  InSurfaceStyle,
  sampleCases,
} from "../case-samples.ts";
import { Card, Stack, Text } from "../index.ts";
import type { Tone } from "../index.ts";

const variants = ["filled", "outline", "raised", "field"] as const;
const tones: ReadonlyArray<Tone> = [
  "neutral",
  "accent",
  "success",
  "warning",
  "danger",
  "info",
];

export const CardCases = {
  ...sampleCases("Card", {
    variantsAndTones: (h) =>
      Stack(h, { gap: 8 }).children(
        ...variants.map((variant) =>
          Stack(h, { direction: "row", gap: 8, wrap: true }).children(
            ...tones.map((tone) =>
              Card(h, { variant, tone, padding: 8 }).children(
                Text(h).children(`${variant} ${tone}`)
              )
            )
          )
        )
      ),
    elevated: (h) =>
      InSurfaceStyle(h, "elevated").children(
        Card(h, { testId: "card" }).children(Text(h).children("Elevated"))
      ),
    outlined: (h) =>
      InSurfaceStyle(h, "outlined").children(
        Card(h, { testId: "card" }).children(Text(h).children("Outlined"))
      ),
    invalid: (h) =>
      Stack(h, { gap: 8 }).children(
        Card(h, { variant: "field", invalid: true }).children(
          Text(h).children("Cannot be used")
        ),
        InSurfaceStyle(h, "outlined").children(
          Card(h, { variant: "field", invalid: true }).children(
            Text(h).children("Cannot be used, outlined")
          )
        )
      ),
    paddings: (h) =>
      Stack(h, { gap: 8 }).children(
        ...([8, 12, 16, 24] as const).map((padding) =>
          Card(h, { padding }).children(Text(h).children(`Padding ${padding}`))
        )
      ),
    grow: (h) =>
      Stack(h, { direction: "row", gap: 8 }).children(
        Card(h).children(Text(h).children("Fits")),
        Card(h, { grow: true }).children(Text(h).children("Grows"))
      ),
    link: (h) =>
      Card(h, { href: "https://yield.xyz", target: "_blank" }).children(
        Text(h).children("Open yield.xyz")
      ),
  }),
  ...controlledCases("Card", Schema.Boolean, {
    selectable: {
      initial: false,
      view: (h, selected, set) =>
        Card(h, { onPress: set(!selected), selected }).children(
          Text(h).children("Validator")
        ),
    },
    disabled: {
      initial: false,
      view: (h, selected, set) =>
        Card(h, { onPress: set(!selected), selected, disabled: true }).children(
          Text(h).children("Unavailable")
        ),
    },
  }),
};
