import { Option, Schema } from "effect";
import { Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { widgetRouterLayer } from "../services/navigation/router.ts";
import { PageOutlet } from "../ui/index.ts";
import { compactPages, dashboardPages } from "./route-tables.ts";
import { CompactRoute, DashboardRoute } from "./routes.ts";

const LayoutProps = Schema.Struct({
  /** The first route of the Widget Instance (the `tab` init param). */
  initialPath: Schema.String,
});

const CompactMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: CompactRoute },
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
}).make({
  init: ($) => ({
    route: Option.getOrElse(CompactRoute.parse($.props.initialPath), () =>
      CompactRoute.Earn()
    ),
  }),
  update: { ChangedRoute: (_, { route }) => ({ route }) },
  subscriptions: ({ model }) => [
    Router.subscription(CompactRoute, model.route, (route) =>
      CompactMessage.ChangedRoute({ route })
    ),
  ],
  view: (h, { route }) => PageOutlet(h, { page: compactPages[route._tag] }),
});

/** The Compact Layout with its own in-memory Router. */
export const CompactLayout = Component.provide(
  CompactLayoutNoDeps,
  ({ initialPath }) =>
    widgetRouterLayer({ routes: CompactRoute, url: initialPath })
);

const DashboardMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: DashboardRoute },
});

/** The Dashboard Layout's shell; see `CompactLayout`. */
const DashboardLayoutNoDeps = Html.component({
  name: "DashboardLayout",
  props: LayoutProps,
  model: Schema.Struct({ route: DashboardRoute }),
  message: DashboardMessage,
}).make({
  init: ($) => ({
    route: Option.getOrElse(DashboardRoute.parse($.props.initialPath), () =>
      DashboardRoute.Earn()
    ),
  }),
  update: { ChangedRoute: (_, { route }) => ({ route }) },
  subscriptions: ({ model }) => [
    Router.subscription(DashboardRoute, model.route, (route) =>
      DashboardMessage.ChangedRoute({ route })
    ),
  ],
  view: (h, { route }) => PageOutlet(h, { page: dashboardPages[route._tag] }),
});

/** The Dashboard Layout with its own in-memory Router. */
export const DashboardLayout = Component.provide(
  DashboardLayoutNoDeps,
  ({ initialPath }) =>
    widgetRouterLayer({ routes: DashboardRoute, url: initialPath })
);
