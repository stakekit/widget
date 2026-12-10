import { Schema } from "effect";

import { networkLogo, tokenLogo } from "../case-images.ts";
import {
  controlledCases,
  InSurfaceStyle,
  sampleCases,
} from "../case-samples.ts";
import { PickerTrigger, Stack, Text } from "../index.ts";

const logo = { src: tokenLogo, networkSrc: networkLogo };

export const PickerTriggerCases = sampleCases("PickerTrigger", {
  default: (h) => PickerTrigger(h, { label: "ETH", logo }),
  sizes: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      PickerTrigger(h, { label: "Ethereum", logo, size: "sm" }),
      // Avatars are keyed by name under their caller: one name each.
      PickerTrigger(h, { label: "Optimism", logo, size: "tabs" }),
      PickerTrigger(h, { label: "ETH", logo })
    ),
  elevated: (h) =>
    InSurfaceStyle(h, "elevated").children(
      PickerTrigger(h, { label: "ETH", logo })
    ),
  outlinedHeader: (h) =>
    InSurfaceStyle(h, "outlined").children(
      PickerTrigger(h, { label: "Ethereum", logo, size: "sm" })
    ),
  readOnly: (h) =>
    PickerTrigger(h, { label: "ETH", logo, readOnly: true, testId: "token" }),
  disabled: (h) => PickerTrigger(h, { label: "ETH", logo, disabled: true }),
  fallbackAndTruncation: (h) =>
    h.div
      .attr("style", "width:160px")
      .children(
        PickerTrigger(h, { label: "A very long token name", logo: {} })
      ),
  labelOnly: (h) => PickerTrigger(h, { label: "Change" }),
  account: (h) =>
    PickerTrigger(h, {
      label: "0x12…89ab",
      account: "0x1234567890abcdef1234567890abcdef123489ab",
      size: "sm",
    }),
});

/** A trigger whose press the caller counts, as a picker's opener would. */
export const PickerTriggerPressCases = controlledCases(
  "PickerTrigger",
  Schema.Number,
  {
    pressable: {
      initial: 0,
      view: (h, presses, set) =>
        Stack(h, { gap: 8, align: "start" }).children(
          PickerTrigger(h, {
            label: "ETH",
            logo,
            onPress: set(presses + 1),
            testId: "token",
          }),
          Text(h, { as: "p" }).children(`Opened ${presses} times`)
        ),
    },
  }
);
