import { Schema } from "effect";
import type { Html } from "effect/ui/html";

import { controlledCases } from "../case-samples.ts";
import { Card, Entrance, Text } from "../index.ts";

const content = <M>(h: Html.H<M>, entered: boolean) =>
  Card(h).children(
    Text(h, { variant: "heading", as: "h2" }).children("Earn"),
    Text(h, { as: "p", tone: "muted" }).children(
      entered ? "Entered" : "Entering"
    )
  );

export const EntranceCases = controlledCases("Entrance", Schema.Boolean, {
  // Every later mount drops in briefly.
  later: {
    initial: false,
    view: (h, entered, set) =>
      Entrance(h, { stage: "later", onEntered: set(true) }).children(
        content(h, entered)
      ),
  },
  // The Widget's first mount waits for the frame to open, then drops in.
  first: {
    initial: false,
    view: (h, entered, set) =>
      Entrance(h, { stage: "first", onEntered: set(true) }).children(
        content(h, entered)
      ),
  },
  // In place at once.
  still: {
    initial: false,
    view: (h, entered, set) =>
      Entrance(h, { stage: "still", onEntered: set(true) }).children(
        content(h, entered)
      ),
  },
});
