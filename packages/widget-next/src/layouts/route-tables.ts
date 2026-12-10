import type { CompactRoute, DashboardRoute } from "./routes.ts";

/**
 * Which page shows a route. Routes with the same page key keep one page
 * mounted across them: the tabs share one, and a Transaction Flow's Review,
 * Steps and Complete share their flow's (spec §5). A Borrow flow shares the
 * page it began on, which draws it beside what it acts on.
 */
type PageKey =
  | "tabs"
  | "earn"
  | "manage"
  | "activity"
  | "position-details"
  | "activity-borrow-action"
  | "borrow"
  | "borrow-position"
  | `flow:${
      | "Earn"
      | "PositionStake"
      | "PositionExit"
      | "PositionManage"
      | "YieldActionContinuation"}`;

const sharedPages = {
  Earn: "tabs",
  Positions: "tabs",
  Activity: "tabs",
  EarnReview: "flow:Earn",
  EarnSteps: "flow:Earn",
  EarnComplete: "flow:Earn",
  PositionDetails: "position-details",
  PositionStakeReview: "flow:PositionStake",
  PositionStakeSteps: "flow:PositionStake",
  PositionStakeComplete: "flow:PositionStake",
  PositionExitReview: "flow:PositionExit",
  PositionExitSteps: "flow:PositionExit",
  PositionExitComplete: "flow:PositionExit",
  PositionManageReview: "flow:PositionManage",
  PositionManageSteps: "flow:PositionManage",
  PositionManageComplete: "flow:PositionManage",
  // An action's details are its continuation's Review.
  ActivityAction: "flow:YieldActionContinuation",
  ActivityActionSteps: "flow:YieldActionContinuation",
  ActivityActionComplete: "flow:YieldActionContinuation",
  ActivityBorrowAction: "activity-borrow-action",
} as const satisfies Record<CompactRoute["_tag"], PageKey>;

/** The Compact Layout's route table, one entry per route of its union. */
export const compactPages: Readonly<Record<CompactRoute["_tag"], PageKey>> =
  sharedPages;

/**
 * The Dashboard Layout's route table, one entry per route of its union. Each
 * tab is its own page. Earn's flows run beside the details of their Yield,
 * so they keep Earn's page; an action's details and its continuation show
 * beside the Activity list, so they keep Activity's; a position's flows run
 * in its page's left column, so they keep its page.
 */
export const dashboardPages: Readonly<Record<DashboardRoute["_tag"], PageKey>> =
  {
    ...sharedPages,
    Earn: "earn",
    EarnReview: "earn",
    EarnSteps: "earn",
    EarnComplete: "earn",
    Positions: "manage",
    Activity: "activity",
    ActivityAction: "activity",
    ActivityActionSteps: "activity",
    ActivityActionComplete: "activity",
    ActivityBorrowAction: "activity",
    PositionStakeReview: "position-details",
    PositionStakeSteps: "position-details",
    PositionStakeComplete: "position-details",
    PositionExitReview: "position-details",
    PositionExitSteps: "position-details",
    PositionExitComplete: "position-details",
    PositionManageReview: "position-details",
    PositionManageSteps: "position-details",
    PositionManageComplete: "position-details",
    Borrow: "borrow",
    BorrowReview: "borrow",
    BorrowSteps: "borrow",
    BorrowComplete: "borrow",
    BorrowPosition: "borrow-position",
    BorrowPositionReview: "borrow-position",
    BorrowPositionSteps: "borrow-position",
    BorrowPositionComplete: "borrow-position",
    BorrowPositionAction: "borrow-position",
  };
