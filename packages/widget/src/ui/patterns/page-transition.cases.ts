import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Case } from "effect/ui/testing";

import {
  Button,
  Card,
  PageTransition,
  PaneTransition,
  Stack,
  Text,
} from "../index.ts";
import { DisplayPreferences } from "../theme/display-preferences.ts";

const pages = ["Earn", "Positions", "Activity"] as const;

const PagesMessage = UiSchema.TaggedEnum({
  ClickedNextPage: {},
  ExitedPage: {},
});

/**
 * Route content that changes page on a button press, counting the exits it
 * is told of. It hosts the display preferences, as the root does.
 */
const Pages = Html.component({
  name: "PageTransitionCase",
  props: Schema.Struct({
    variant: Schema.Literals(["rise", "fade", "pane"]),
    automatic: Schema.optional(Schema.Boolean),
    mode: Schema.Literals(["wait", "sync"]),
  }),
  model: Schema.Struct({ index: Schema.Number, exits: Schema.Number }),
  message: PagesMessage,
}).make({
  init: () => ({ index: 0, exits: 0 }),
  update: {
    ClickedNextPage: ($) => $.evolve({ index: (index) => index + 1 }),
    ExitedPage: ($) => $.evolve({ exits: (exits) => exits + 1 }),
  },
  view: (h, { index, exits }) => {
    const page = (name: string) =>
      Card(h).children(
        Text(h, { variant: "heading", as: "h2" }).children(name),
        Button(h, {
          label: "Continue",
          onPress: PagesMessage.ClickedNextPage(),
        })
      );
    return Stack(h, { gap: 16, align: "start" }).children(
      Button(h, {
        label: "Next page",
        onPress: PagesMessage.ClickedNextPage(),
      }),
      h.props.variant !== "pane" &&
        Text(h, { as: "p", tone: "muted" }).children(`Exits: ${exits}`),
      h.props.variant === "pane"
        ? PaneTransition(h, {
            pageKey: String(index),
            automatic: h.props.automatic === true,
            content: page(pages[index % pages.length] ?? "Earn"),
          })
        : PageTransition(h, {
            pageKey: pages[index % pages.length] ?? "Earn",
            variant: h.props.variant,
            mode: h.props.mode,
            onExitComplete: PagesMessage.ExitedPage(),
            page,
          })
    );
  },
});

// The next page rises in while the last one leaves, blurred and shrinking.
const rise: Component.Props<typeof Pages> = { variant: "rise", mode: "sync" };
// The last page leaves, blurred, before the next one fades in.
const fadeAfterExit: Component.Props<typeof Pages> = {
  variant: "fade",
  mode: "wait",
};

const navigation: Component.Props<typeof Pages> = {
  variant: "pane",
  mode: "wait",
};
const refresh: Component.Props<typeof Pages> = {
  ...navigation,
  automatic: true,
};
export const PaneTransitionCases = Case.make(
  Component.provide(Pages, [DisplayPreferences]),
  { navigation: { props: navigation }, refresh: { props: refresh } }
);

export const PageTransitionCases = Case.make(
  Component.provide(Pages, [DisplayPreferences]),
  { rise: { props: rise }, fadeAfterExit: { props: fadeAfterExit } }
);
