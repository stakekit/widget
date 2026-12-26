import { Option } from "effect";

import type { WidgetLayout } from "../services/config/widget-config-model.ts";
import { routeIdentities } from "./route-identity.ts";
import { DashboardRoute } from "./routes.ts";

/** Where a Borrow route leads without Borrow; null for any other route. */
export const withoutBorrow = (route: DashboardRoute) => {
  switch (routeIdentities[route._tag].surface) {
    case "borrow":
      return DashboardRoute.Earn();
    case "market":
      return DashboardRoute.Positions();
    default:
      return null;
  }
};

/**
 * `path` as `layout` shows it: the same page, or, for a Borrow page in the
 * Compact Layout, which has none, where Borrow's routes lead without it. The
 * Dashboard Layout has every route.
 */
export const pathInLayout = (layout: WidgetLayout, path: string): string =>
  layout === "Dashboard"
    ? path
    : DashboardRoute.parse(path).pipe(
        Option.flatMapNullishOr(withoutBorrow),
        Option.match({ onNone: () => path, onSome: DashboardRoute.print })
      );
