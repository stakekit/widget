import { Schema } from "effect";

import { controlledCases } from "../case-samples.ts";
import { Card, Chip, Stack, Text } from "../index.ts";

export const ChipCases = controlledCases("Chip", Schema.Boolean, {
  action: {
    initial: false,
    view: (h, pressed, set) =>
      Stack(h, { gap: 8 }).children(
        Chip(h, { label: "Max", onPress: set(true) }),
        Text(h).children(pressed ? "Pressed" : "Not pressed")
      ),
  },
  toggle: {
    initial: false,
    view: (h, selected, set) =>
      Chip(h, { label: "Max", selected, onPress: set(!selected) }),
  },
  disabled: {
    initial: false,
    view: (h, pressed, set) =>
      Stack(h, { gap: 8 }).children(
        Chip(h, { label: "Max", disabled: true, onPress: set(true) }),
        Text(h).children(pressed ? "Pressed" : "Not pressed")
      ),
  },
  onCard: {
    initial: false,
    view: (h, selected, set) =>
      Card(h).children(
        Chip(h, { label: "Max", selected, onPress: set(!selected) })
      ),
  },
});
