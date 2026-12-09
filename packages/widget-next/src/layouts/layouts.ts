import { Option, Schema } from "effect";
import { Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { widgetRouterLayer } from "../services/navigation/router.ts";
import { HostSlot, PageTransition, WidgetFrame } from "../ui/index.ts";
import { compactPages, dashboardPages } from "./route-tables.ts";
import { CompactRoute, DashboardRoute } from "./routes.ts";

const LayoutProps = Schema.Struct({
  /** The first route of the Widget Instance (the `tab` init param). */
  initialPath: Schema.String,
  /** Whether the frame grows open on mount (the mount animation). */
  revealOnMount: Schema.Boolean,
  /** The frame footer's copy: "Powered by" and the brand. */
  poweredByLabel: Schema.String,
  brandName: Schema.String,
});

/** The frame is open: the mount animation's layout step is done. */
const LayoutEvents = UiSchema.TaggedEnum({
  MountAnimationComplete: {},
});

const CompactMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: CompactRoute },
  RevealedFrame: {},
});

/**
 * A Layout's frame around its page: the `chain-picker` slot above the page,
 * the page eased in with a transition when the page key changes.
 * Placeholder pages stay empty until the Features fill the route tables.
 */
const layoutFrame = <M>(
  h: Html.H<M>,
  props: typeof LayoutProps.Type,
  options: Readonly<{
    width: "narrow" | "wide";
    layout: "Compact" | "Dashboard";
    page: string;
    onRevealed: M;
  }>
) =>
  WidgetFrame(h, {
    width: options.width,
    layout: options.layout,
    pageKey: options.page,
    reveal: props.revealOnMount ? "ready" : "none",
    onRevealed: options.onRevealed,
    poweredByLabel: props.poweredByLabel,
    brandName: props.brandName,
    header: HostSlot(h, { name: "chain-picker" }),
    page: PageTransition(h, {
      pageKey: options.page,
      variant: "rise",
      page: () => [],
    }),
  });

/**
 * The Compact Layout's shell (spec §3): it holds the current route, follows
 * its own Router and shows the route's page. Empty until the Features fill
 * its route table.
 */
export const CompactLayoutNoDeps = Html.component({
  name: "CompactLayout",
  props: LayoutProps,
  model: Schema.Struct({ route: CompactRoute }),
  message: CompactMessage,
  events: LayoutEvents,
}).make({
  init: ($) => ({
    route: Option.getOrElse(CompactRoute.parse($.props.initialPath), () =>
      CompactRoute.Earn()
    ),
  }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route }),
    RevealedFrame: ($) => $.emit(LayoutEvents.MountAnimationComplete()),
  },
  subscriptions: ({ model }) => [
    Router.subscription(CompactRoute, model.route, (route) =>
      CompactMessage.ChangedRoute({ route })
    ),
  ],
  view: (h, { route }) =>
    layoutFrame(h, h.props, {
      width: "narrow",
      layout: "Compact",
      page: compactPages[route._tag],
      onRevealed: CompactMessage.RevealedFrame(),
    }),
});

/** The Compact Layout with its own in-memory Router. */
export const CompactLayout = Component.provide(
  CompactLayoutNoDeps,
  ({ initialPath }) =>
    widgetRouterLayer({ routes: CompactRoute, url: initialPath })
);

const DashboardMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: DashboardRoute },
  RevealedFrame: {},
});

/** The Dashboard Layout's shell; see `CompactLayout`. */
const DashboardLayoutNoDeps = Html.component({
  name: "DashboardLayout",
  props: LayoutProps,
  model: Schema.Struct({ route: DashboardRoute }),
  message: DashboardMessage,
  events: LayoutEvents,
}).make({
  init: ($) => ({
    route: Option.getOrElse(DashboardRoute.parse($.props.initialPath), () =>
      DashboardRoute.Earn()
    ),
  }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route }),
    RevealedFrame: ($) => $.emit(LayoutEvents.MountAnimationComplete()),
  },
  subscriptions: ({ model }) => [
    Router.subscription(DashboardRoute, model.route, (route) =>
      DashboardMessage.ChangedRoute({ route })
    ),
  ],
  view: (h, { route }) =>
    layoutFrame(h, h.props, {
      width: "wide",
      layout: "Dashboard",
      page: dashboardPages[route._tag],
      onRevealed: DashboardMessage.RevealedFrame(),
    }),
});

/** The Dashboard Layout with its own in-memory Router. */
export const DashboardLayout = Component.provide(
  DashboardLayoutNoDeps,
  ({ initialPath }) =>
    widgetRouterLayer({ routes: DashboardRoute, url: initialPath })
);
