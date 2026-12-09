import { Route } from "effect/ui";

import type { WidgetLayout } from "#legacy/services/config/widget-config-model.ts";
import type { InitTab } from "#legacy/services/wallet/init-params.ts";

import {
  borrowRedirects,
  borrowRoutes,
  yieldRedirects,
  yieldRoutes,
} from "../services/navigation/routes.ts";

/** The Compact Layout's routes: no Borrow, which needs a wide Layout. */
export const CompactRoute = Route.union(yieldRoutes, ...yieldRedirects);
export type CompactRoute = typeof CompactRoute.Type;

/** The Dashboard Layout's routes. */
export const DashboardRoute = Route.union(
  { ...yieldRoutes, ...borrowRoutes },
  ...borrowRedirects,
  ...yieldRedirects
);
export type DashboardRoute = typeof DashboardRoute.Type;

/**
 * Where a Borrow route goes while Borrow is off: an entry route to Earn, a
 * market position's to Positions; `null` for any other route.
 */
export const disabledBorrowFallback = (
  route: DashboardRoute
): DashboardRoute | null => {
  switch (route._tag) {
    case "Borrow":
    case "BorrowReview":
    case "BorrowSteps":
    case "BorrowComplete":
      return DashboardRoute.Earn();
    case "BorrowPosition":
    case "BorrowPositionReview":
    case "BorrowPositionSteps":
    case "BorrowPositionComplete":
    case "BorrowPositionAction":
      return DashboardRoute.Positions();
    default:
      return null;
  }
};

/**
 * The first route of a Widget Instance from the `tab` init param (spec §7).
 * Both Layouts accept cross-Layout aliases; Borrow opens only where it is
 * mounted and enabled.
 */
export const initialRoutePath = ({
  borrowEnabled,
  layout,
  tab,
}: {
  readonly borrowEnabled: boolean;
  readonly layout: WidgetLayout;
  readonly tab: InitTab;
}): string => {
  switch (tab) {
    case "activity":
      return CompactRoute.Activity.href();
    case "positions":
    case "manage":
      return CompactRoute.Positions.href();
    case "borrow":
      return borrowEnabled && layout === "Dashboard"
        ? DashboardRoute.Borrow.href()
        : CompactRoute.Earn.href();
    case "earn":
    case null:
      return CompactRoute.Earn.href();
  }
};
