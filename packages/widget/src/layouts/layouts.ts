import { Layer } from "effect";
import { Component, type Route } from "effect/ui";

import type { WidgetLayout } from "../services/config/widget-config-model.ts";
import { widgetRouterLayer } from "../services/navigation/router.ts";
import { CompactLayoutNoDeps } from "./compact/layout.ts";
import { DashboardLayoutNoDeps } from "./dashboard/layout.ts";
import { pathInLayout } from "./layout-path.ts";
import { CaptureScroll, ScrollToTop } from "./return-scroll.ts";
import { CompactRoute, DashboardRoute } from "./routes.ts";

/**
 * Each mounted Layout owns its Router, over the Widget Instance's history,
 * and host scroll commands.
 */
const layoutLayer = (routes: Route.AnyUnion, layout: WidgetLayout) =>
  Layer.mergeAll(
    widgetRouterLayer({ routes, urlOf: (url) => pathInLayout(layout, url) }),
    ScrollToTop.layer,
    CaptureScroll.layer
  );

export const CompactLayout = Component.provide(
  CompactLayoutNoDeps,
  layoutLayer(CompactRoute, "Compact"),
  { local: true }
);

export const DashboardLayout = Component.provide(
  DashboardLayoutNoDeps,
  layoutLayer(DashboardRoute, "Dashboard"),
  { local: true }
);
