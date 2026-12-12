import type { CompactRoute, DashboardRoute } from "./routes.ts";

// A surface is the subject of a route, not a mounted page. The Layouts
// decide which surfaces share a page and which wallet guards share an owner.
const earnFlow = { surface: "earn", flow: "Earn", guard: "earn" } as const;
const position = {
  surface: "position",
  flow: null,
  guard: "position",
} as const;
const stake = { ...position, flow: "PositionStake" } as const;
const exit = { ...position, flow: "PositionExit" } as const;
const manage = { ...position, flow: "PositionManage" } as const;
const continuation = {
  surface: "activity",
  flow: "YieldActionContinuation",
  guard: "action",
} as const;
const borrowFlow = {
  surface: "borrow",
  flow: "Borrow",
  guard: "borrow",
} as const;
// A market position's page guards its own wallet.
const market = { surface: "market", flow: null, guard: null } as const;
const marketFlow = { ...market, flow: "BorrowPosition" } as const;

export const yieldIdentities = {
  Earn: { surface: "earn", flow: null, guard: null },
  EarnReview: earnFlow,
  EarnSteps: earnFlow,
  EarnComplete: earnFlow,
  Positions: { surface: "positions", flow: null, guard: null },
  PositionDetails: position,
  PositionStakeReview: stake,
  PositionStakeSteps: stake,
  PositionStakeComplete: stake,
  PositionExitReview: exit,
  PositionExitSteps: exit,
  PositionExitComplete: exit,
  PositionManageReview: manage,
  PositionManageSteps: manage,
  PositionManageComplete: manage,
  Activity: { surface: "activity", flow: null, guard: null },
  // A Yield action's details are its continuation's Review.
  ActivityAction: continuation,
  ActivityActionSteps: continuation,
  ActivityActionComplete: continuation,
  ActivityBorrowAction: { surface: "activity", flow: null, guard: "action" },
} as const satisfies Record<CompactRoute["_tag"], object>;

export const routeIdentities = {
  ...yieldIdentities,
  Borrow: { surface: "borrow", flow: null, guard: null },
  BorrowReview: borrowFlow,
  BorrowSteps: borrowFlow,
  BorrowComplete: borrowFlow,
  BorrowPosition: market,
  BorrowPositionAction: market,
  BorrowPositionReview: marketFlow,
  BorrowPositionSteps: marketFlow,
  BorrowPositionComplete: marketFlow,
} as const satisfies Record<DashboardRoute["_tag"], object>;

type Identities = typeof routeIdentities;
type RoutesWith<Identity> = Extract<
  DashboardRoute,
  {
    _tag: {
      [K in keyof Identities]: Identities[K] extends Identity ? K : never;
    }[keyof Identities];
  }
>;

type YieldFlowRoute = RoutesWith<{
  surface: "earn" | "position";
  flow: string;
}>;

export const isYieldFlow = (route: DashboardRoute): route is YieldFlowRoute => {
  const { surface, flow } = routeIdentities[route._tag];
  return flow !== null && (surface === "earn" || surface === "position");
};

/** One Flow Session across stages, distinct per position and operation. */
export const yieldFlowKey = (route: YieldFlowRoute) => {
  const flow = routeIdentities[route._tag].flow;
  return "integrationId" in route.params
    ? `flow:${flow}:${route.params.integrationId}/${route.params.balanceId}`
    : `flow:${flow}`;
};

const isPosition = (
  route: DashboardRoute
): route is RoutesWith<{ surface: "position" }> =>
  routeIdentities[route._tag].surface === "position";

export const positionOf = (route: DashboardRoute) => {
  if (!isPosition(route)) return null;
  return {
    ...route.params,
    selectValidator:
      route._tag === "PositionDetails"
        ? (route.search.selectValidator ?? null)
        : null,
    flowActive: route._tag !== "PositionDetails",
  };
};

const isContinuation = (
  route: DashboardRoute
): route is RoutesWith<typeof continuation> =>
  routeIdentities[route._tag].flow === continuation.flow;

export const activityActionOf = (route: DashboardRoute) => {
  if (isContinuation(route)) {
    return {
      target: { _tag: "yield" as const, actionId: route.params.actionId },
      route,
    };
  }
  if (route._tag === "ActivityBorrowAction") {
    return {
      target: { _tag: "borrow" as const, actionId: route.params.actionId },
      route: null,
    };
  }
  return null;
};

export const isBorrowEntryFlow = (
  route: DashboardRoute
): route is RoutesWith<typeof borrowFlow> =>
  routeIdentities[route._tag].flow === borrowFlow.flow;

const isMarketFlow = (
  route: DashboardRoute
): route is RoutesWith<typeof marketFlow> =>
  routeIdentities[route._tag].flow === marketFlow.flow;

export const borrowPositionOf = (route: DashboardRoute) => {
  if (route._tag === "BorrowPositionAction")
    return { ...route.params, flow: null };
  if (route._tag === "BorrowPosition" || isMarketFlow(route)) {
    return {
      marketId: route.params.marketId,
      actionId: null,
      flow: route._tag === "BorrowPosition" ? null : route,
    };
  }
  return null;
};
