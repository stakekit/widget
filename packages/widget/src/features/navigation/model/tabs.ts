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

/** The Widget's sections: Earn, Borrow, Manage and Activity. */
export type WidgetSection = "earn" | "borrow" | "manage" | "activity";

const widgetSections = {
  Earn: "earn",
  EarnReview: "earn",
  EarnSteps: "earn",
  EarnComplete: "earn",
  Borrow: "borrow",
  BorrowReview: "borrow",
  BorrowSteps: "borrow",
  BorrowComplete: "borrow",
  Activity: "activity",
  ActivityAction: "activity",
  ActivityActionSteps: "activity",
  ActivityActionComplete: "activity",
  ActivityBorrowAction: "activity",
} as const satisfies Record<string, WidgetSection>;

const isSectionRouteTag = (tag: string): tag is keyof typeof widgetSections =>
  Object.hasOwn(widgetSections, tag);

/**
 * The section a route belongs to: Earn's form and flows to Earn, Borrow's
 * entry and its flows to Borrow, an action's details to Activity, and every
 * position, its flows and the list to Manage.
 */
export const widgetSectionOf = (routeTag: string): WidgetSection =>
  isSectionRouteTag(routeTag) ? widgetSections[routeTag] : "manage";
