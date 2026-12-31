import { Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import {
  controlledCases,
  InSurfaceStyle,
  sampleCases,
} from "../case-samples.ts";
import { Button, Card, Stack, Text, WidgetFrame } from "../index.ts";

const footer = { poweredByLabel: "Powered by", brandName: "StakeKit" };

const header = <M>(h: Html.H<M>) =>
  Text(h, { variant: "label", as: "p", tone: "muted" }).children("0x12…89ab");

const page = <M>(h: Html.H<M>, title: string, ...rest: View.Input<M>[]) =>
  Stack(h, { gap: 12 }).children(
    Text(h, { variant: "heading", as: "h2" }).children(title),
    Card(h).children(
      Text(h, { as: "p" }).children("Stake ETH and earn rewards every day.")
    ),
    ...rest
  );

export const WidgetFrameCases = sampleCases("WidgetFrame", {
  default: (h) =>
    WidgetFrame(h, { ...footer, header: header(h), page: page(h, "Earn") }),
  elevated: (h) =>
    InSurfaceStyle(h, "elevated").children(
      WidgetFrame(h, { ...footer, header: header(h), page: page(h, "Earn") })
    ),
  wide: (h) =>
    WidgetFrame(h, {
      ...footer,
      width: "wide",
      header: header(h),
      page: page(h, "Positions"),
    }),
  full: (h) =>
    WidgetFrame(h, { ...footer, width: "full", page: page(h, "Activity") }),
  withoutHeader: (h) => WidgetFrame(h, { ...footer, page: page(h, "Earn") }),
});

const pages = ["Earn", "Positions", "Activity"] as const;

/** A frame whose page changes on a press, the last page the tallest. */
export const WidgetFrameMotionCases = controlledCases(
  "WidgetFrame",
  Schema.Struct({
    index: Schema.Number,
    ready: Schema.Boolean,
    revealed: Schema.Boolean,
  }),
  {
    pageChange: {
      initial: { index: 0, ready: true, revealed: false },
      view: (h, value, set) => {
        const title = pages[value.index % pages.length] ?? "Earn";
        return WidgetFrame(h, {
          ...footer,
          width: "full",
          pageKey: title,
          header: Button(h, {
            label: "Next page",
            onPress: set({ ...value, index: value.index + 1 }),
          }),
          page: page(
            h,
            title,
            ...(title === "Activity"
              ? [
                  Card(h).children(
                    Text(h, { as: "p" }).children("Staked 1 ETH")
                  ),
                ]
              : [])
          ),
        });
      },
    },
    reveal: {
      initial: { index: 0, ready: false, revealed: false },
      view: (h, value, set) =>
        Stack(h, { gap: 12 }).children(
          Button(h, {
            label: "Show the widget",
            onPress: set({ ...value, ready: true }),
          }),
          Text(h, { as: "p", tone: "muted" }).children(
            value.revealed ? "Revealed" : "Not revealed"
          ),
          WidgetFrame(h, {
            ...footer,
            width: "full",
            reveal: value.ready ? "ready" : "waiting",
            onRevealed: set({ ...value, revealed: true }),
            page: page(h, "Earn"),
          })
        ),
    },
  }
);
