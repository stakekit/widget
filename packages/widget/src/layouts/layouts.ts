import { Layer } from "effect";
import { Component, type Route } from "effect/ui";

import { widgetRouterLayer } from "../services/navigation/router.ts";
import { CompactLayoutNoDeps } from "./compact/layout.ts";
import { DashboardLayoutNoDeps } from "./dashboard/layout.ts";
import { CaptureScroll, ScrollToTop } from "./return-scroll.ts";
import { CompactRoute, DashboardRoute } from "./routes.ts";

/** Each mounted Layout owns its in-memory Router and host scroll commands. */
const layoutLayer = (routes: Route.AnyUnion, url: string) =>
  Layer.mergeAll(
    widgetRouterLayer({ routes, url }),
    ScrollToTop.layer,
    CaptureScroll.layer
  );

export const CompactLayout = Component.provide(
  CompactLayoutNoDeps,
  ({ initialPath }) => layoutLayer(CompactRoute, initialPath)
);

export const DashboardLayout = Component.provide(
  DashboardLayoutNoDeps,
  ({ initialPath }) => layoutLayer(DashboardRoute, initialPath)
);
