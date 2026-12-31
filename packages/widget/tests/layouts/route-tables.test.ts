import { Option } from "effect";
import type { Route } from "effect/ui";
import { describe, expect, it } from "vitest";

import { compactPages } from "../../src/layouts/compact/pages.ts";
import { dashboardPages } from "../../src/layouts/dashboard/pages.ts";
import {
  CompactRoute,
  DashboardRoute,
  initialRoutePath,
} from "../../src/layouts/routes.ts";

const position = "/positions/ethereum-eth-lido-staking/default";

/** Today's registry paths (`widget-routes.ts`) and the route each is. */
const sharedPaths = [
  ["/", "Earn"],
  ["/review", "EarnReview"],
  ["/steps", "EarnSteps"],
  ["/complete", "EarnComplete"],
  ["/positions", "Positions"],
  [position, "PositionDetails"],
  [`${position}/stake/review`, "PositionStakeReview"],
  [`${position}/stake/steps`, "PositionStakeSteps"],
  [`${position}/stake/complete`, "PositionStakeComplete"],
  [`${position}/unstake/review`, "PositionExitReview"],
  [`${position}/unstake/steps`, "PositionExitSteps"],
  [`${position}/unstake/complete`, "PositionExitComplete"],
  [`${position}/pending-action/review`, "PositionManageReview"],
  [`${position}/pending-action/steps`, "PositionManageSteps"],
  [`${position}/pending-action/complete`, "PositionManageComplete"],
  ["/activity", "Activity"],
  ["/activity/action-1", "ActivityAction"],
  ["/activity/action-1/steps", "ActivityActionSteps"],
  ["/activity/action-1/complete", "ActivityActionComplete"],
  ["/activity/borrow/action-1", "ActivityBorrowAction"],
] as const;

const borrowPaths = [
  ["/borrow", "Borrow"],
  ["/borrow/review", "BorrowReview"],
  ["/borrow/steps", "BorrowSteps"],
  ["/borrow/complete", "BorrowComplete"],
  ["/positions/borrow/market-1", "BorrowPosition"],
  ["/positions/borrow/market-1/review", "BorrowPositionReview"],
  ["/positions/borrow/market-1/steps", "BorrowPositionSteps"],
  ["/positions/borrow/market-1/complete", "BorrowPositionComplete"],
  ["/positions/borrow/market-1/action/withdraw", "BorrowPositionAction"],
] as const;

const tagOf = (routes: Route.AnyUnion, path: string) =>
  Option.map(routes.parse(path), (route) => route._tag).pipe(Option.getOrNull);

/** Where `path` lands: the printed route it parses to. */
const landing = (routes: Route.AnyUnion, path: string) =>
  Option.map(routes.parse(path), (route) => routes.print(route)).pipe(
    Option.getOrNull
  );

describe.each([
  ["Compact", CompactRoute, compactPages, sharedPaths],
  [
    "Dashboard",
    DashboardRoute,
    dashboardPages,
    [...sharedPaths, ...borrowPaths],
  ],
] as const)("%s Layout routes", (_layout, routes, pages, paths) => {
  it("has one route table entry per route of its union", () => {
    expect(Object.keys(pages).sort()).toEqual(Object.keys(routes.cases).sort());
  });

  it.each(paths)("mounts %s as %s", (path, tag) => {
    expect(tagOf(routes, path)).toBe(tag);
    expect(landing(routes, path)).toBe(path);
  });

  it.each([
    [`${position}/stake`, position],
    [`${position}/unstake/unknown`, position],
    [`${position}/unknown`, position],
    ["/unknown", "/"],
  ])("redirects %s to %s", (path, target) => {
    expect(landing(routes, path)).toBe(target);
  });

  it("keeps one page across a flow's Review, Steps and Complete", () => {
    expect(
      new Set([pages.EarnReview, pages.EarnSteps, pages.EarnComplete]).size
    ).toBe(1);
  });

  it("keeps one page across a continuation's details, Steps and Complete", () => {
    expect(
      new Set([
        pages.ActivityAction,
        pages.ActivityActionSteps,
        pages.ActivityActionComplete,
      ]).size
    ).toBe(1);
  });
});

describe("Compact Layout pages", () => {
  it("shows the tabs on one page and each flow on its own", () => {
    expect(
      new Set([
        compactPages.Earn,
        compactPages.Positions,
        compactPages.Activity,
      ])
    ).toEqual(new Set(["tabs"]));
    expect(compactPages.EarnSteps).toBe("flow:Earn");
    expect(compactPages.ActivityActionSteps).toBe(
      "flow:YieldActionContinuation"
    );
  });
});

describe("Dashboard Layout pages", () => {
  it("shows each tab on its own page, with the flows started from it", () => {
    expect(dashboardPages.Earn).toBe("earn");
    expect(dashboardPages.EarnSteps).toBe("earn");
    expect(dashboardPages.Positions).toBe("manage");
    expect(dashboardPages.Activity).toBe("activity");
    expect(dashboardPages.ActivityActionSteps).toBe("activity");
    expect(dashboardPages.ActivityBorrowAction).toBe("activity");
    expect(dashboardPages.PositionExitSteps).toBe("position-details");
    expect(dashboardPages.BorrowSteps).toBe("borrow");
  });
});

describe("Compact Layout", () => {
  it("does not mount Borrow", () => {
    expect(tagOf(CompactRoute, "/borrow")).toBe("Earn");
    expect(tagOf(CompactRoute, "/positions/borrow/market-1")).not.toBe(
      "BorrowPosition"
    );
  });
});

describe("Dashboard Layout", () => {
  it("sends unknown market position paths to the market or Positions", () => {
    expect(tagOf(DashboardRoute, "/positions/borrow")).toBe("Positions");
    expect(tagOf(DashboardRoute, "/positions/borrow/market-1/unknown")).toBe(
      "BorrowPosition"
    );
  });
});

describe("initialRoutePath", () => {
  it.each([
    [null, "Compact", false, "/"],
    ["earn", "Compact", false, "/"],
    ["positions", "Compact", false, "/positions"],
    ["manage", "Dashboard", false, "/positions"],
    ["activity", "Dashboard", false, "/activity"],
    ["borrow", "Dashboard", true, "/borrow"],
    ["borrow", "Dashboard", false, "/"],
    ["borrow", "Compact", true, "/"],
  ] as const)(
    "opens tab %s in the %s Layout (Borrow enabled: %s) at %s",
    (tab, layout, borrowEnabled, path) => {
      expect(initialRoutePath({ tab, layout, borrowEnabled })).toBe(path);
    }
  );
});
