/** The Compact Layout's tabs. */
export type DetailsTab = "earn" | "positions" | "activity";

const tabRoutes = {
  Earn: "earn",
  Positions: "positions",
  Activity: "activity",
} as const satisfies Record<string, DetailsTab>;

type TabRouteTag = keyof typeof tabRoutes;

const isTabRouteTag = (tag: string): tag is TabRouteTag =>
  Object.hasOwn(tabRoutes, tag);

/**
 * The tab a route shows, or `null` off the tab pages, where the Compact
 * header offers Back.
 */
export const detailsTabOf = (routeTag: string): DetailsTab | null =>
  isTabRouteTag(routeTag) ? tabRoutes[routeTag] : null;
