import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Case } from "effect/ui/testing";

import { AnimatedNumber, Button, Stack, Text } from "../index.ts";
import { DisplayPreferences } from "../theme/display-preferences.ts";

const RewardRateMessage = UiSchema.TaggedEnum({
  ClickedNextYield: {},
  ClickedLeave: {},
  ClickedReturn: {},
});

/**
 * A reward rate that changes when another yield is chosen, on a screen the
 * user can leave and return to. It hosts the display preferences, as the
 * root does.
 */
const RewardRate = Html.component({
  name: "RewardRate",
  props: Schema.Struct({
    rates: Schema.Array(Schema.Number),
    prefix: Schema.optional(Schema.String),
    suffix: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ index: Schema.Number, shown: Schema.Boolean }),
  message: RewardRateMessage,
}).make({
  init: () => ({ index: 0, shown: true }),
  update: {
    ClickedNextYield: ($) =>
      $.evolve({ index: (index) => (index + 1) % $.props.rates.length }),
    ClickedLeave: ($) => $.evolve({ shown: false }),
    ClickedReturn: ($) => $.evolve({ shown: true }),
  },
  view: (h, { index, shown }) =>
    Stack(h, { gap: 12, align: "start" }).children(
      shown &&
        Text(h, { variant: "display", as: "p" }).children(
          AnimatedNumber(h, {
            value: h.props.rates[index] ?? 0,
            format: (value) => value.toFixed(2),
            prefix: h.props.prefix,
            suffix: h.props.suffix,
          })
        ),
      Stack(h, { direction: "row", gap: 8 }).children(
        Button(h, {
          label: "Next yield",
          variant: "secondary",
          onPress: RewardRateMessage.ClickedNextYield(),
        }),
        Button(h, {
          label: shown ? "Leave" : "Return",
          variant: "secondary",
          onPress: shown
            ? RewardRateMessage.ClickedLeave()
            : RewardRateMessage.ClickedReturn(),
        })
      )
    ),
});

export const AnimatedNumberCases = Case.make(
  Component.provide(RewardRate, [DisplayPreferences]),
  {
    percent: { props: { rates: [4.21, 12.5, 0.8], suffix: "%" } },
    currency: { props: { rates: [1250.4, 980.15], prefix: "$" } },
  }
);
