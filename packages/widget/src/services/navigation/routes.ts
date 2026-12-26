import { Schema } from "effect";
import { Route } from "effect/ui";

import {
  BorrowEntryReviewIntakeSearch,
  BorrowPositionReviewIntakeSearch,
} from "../../domain/borrow-flow/review-intake.ts";
import {
  ActionId as BorrowActionId,
  MarketId,
} from "../../domain/borrow/ids.ts";
import { BorrowPositionActionKey } from "../../domain/borrow/position-action-key.ts";
import { YieldPendingActionType } from "../../domain/earn/action-models.ts";
import { YieldCategory } from "../../domain/earn/contract.ts";
import { ActionId, YieldId } from "../../domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../domain/portfolio/positions.ts";
import { EnterReviewIntakeSearch } from "../../domain/yield-flow/enter-review-intake.ts";
import { ExitReviewIntakeSearch } from "../../domain/yield-flow/exit-review-intake.ts";
import { ManageReviewIntakeSearch } from "../../domain/yield-flow/manage-review-intake.ts";

/**
 * The Widget's route registry (spec §3): every route as a `Route.make`; each
 * Layout builds its `Route.union` from them (`layouts/routes.ts`). Paths are
 * today's; the Router keeps them in memory, never in the page URL. A
 * Transaction Flow's Review, Steps and Complete hang under the route that
 * starts it.
 */

const position = { integrationId: YieldId, balanceId: BalanceDataKey };
const positionPath = "/positions/:integrationId/:balanceId";
const activityAction = { actionId: ActionId };
const borrowPosition = { marketId: MarketId };

/** A Yield Category, as a Dashboard category tab names one. */
export const YieldCategorySchema = Schema.Literals(
  Object.values(YieldCategory)
);

/** The Yield routes: Earn, positions and activity. */
export const yieldRoutes = {
  /**
   * Earn; `category` is the Yield Category a Dashboard category tab asks
   * for. The Dashboard passes it on once and drops it from the route.
   */
  Earn: Route.make("/", {
    search: { category: Schema.optional(YieldCategorySchema) },
  }),
  /** Earn's Review; `intake` is what Earn submitted (absent after a reload). */
  EarnReview: Route.make("/review", {
    search: { intake: Schema.optional(EnterReviewIntakeSearch) },
  }),
  EarnSteps: Route.make("/steps"),
  EarnComplete: Route.make("/complete"),
  Positions: Route.make("/positions"),
  /**
   * A position's page; `selectValidator` opens the validator selection of
   * the pending action of that type, as a pending-action deep link does.
   */
  PositionDetails: Route.make(positionPath, {
    params: position,
    search: { selectValidator: Schema.optional(YieldPendingActionType) },
  }),
  /** Staking more into a position: an Enter intake, as Earn's Review. */
  PositionStakeReview: Route.make(`${positionPath}/stake/review`, {
    params: position,
    search: { intake: Schema.optional(EnterReviewIntakeSearch) },
  }),
  PositionStakeSteps: Route.make(`${positionPath}/stake/steps`, {
    params: position,
  }),
  PositionStakeComplete: Route.make(`${positionPath}/stake/complete`, {
    params: position,
  }),
  PositionExitReview: Route.make(`${positionPath}/unstake/review`, {
    params: position,
    search: { intake: Schema.optional(ExitReviewIntakeSearch) },
  }),
  PositionExitSteps: Route.make(`${positionPath}/unstake/steps`, {
    params: position,
  }),
  PositionExitComplete: Route.make(`${positionPath}/unstake/complete`, {
    params: position,
  }),
  PositionManageReview: Route.make(`${positionPath}/pending-action/review`, {
    params: position,
    search: { intake: Schema.optional(ManageReviewIntakeSearch) },
  }),
  PositionManageSteps: Route.make(`${positionPath}/pending-action/steps`, {
    params: position,
  }),
  PositionManageComplete: Route.make(
    `${positionPath}/pending-action/complete`,
    { params: position }
  ),
  /**
   * Activity; `filter` is the filter a link to the wallet's External Requests
   * asks for. The filter's owner takes it once and drops it from the route.
   */
  Activity: Route.make("/activity", {
    search: { filter: Schema.optional(Schema.Literal("pending")) },
  }),
  /** An action's details, and the Review of its continuation. */
  ActivityAction: Route.make("/activity/:actionId", {
    params: activityAction,
  }),
  ActivityActionSteps: Route.make("/activity/:actionId/steps", {
    params: activityAction,
  }),
  ActivityActionComplete: Route.make("/activity/:actionId/complete", {
    params: activityAction,
  }),
  ActivityBorrowAction: Route.make("/activity/borrow/:actionId", {
    params: { actionId: BorrowActionId },
  }),
} as const;

/** Borrow's routes, for Layouts wide enough for Borrow. */
export const borrowRoutes = {
  Borrow: Route.make("/borrow"),
  /** The Borrow entry's Review; `intake` is what the form submitted. */
  BorrowReview: Route.make("/borrow/review", {
    search: { intake: Schema.optional(BorrowEntryReviewIntakeSearch) },
  }),
  BorrowSteps: Route.make("/borrow/steps"),
  BorrowComplete: Route.make("/borrow/complete"),
  BorrowPosition: Route.make("/positions/borrow/:marketId", {
    params: borrowPosition,
  }),
  /** A market position action's Review; `intake` is what its form submitted. */
  BorrowPositionReview: Route.make("/positions/borrow/:marketId/review", {
    params: borrowPosition,
    search: { intake: Schema.optional(BorrowPositionReviewIntakeSearch) },
  }),
  BorrowPositionSteps: Route.make("/positions/borrow/:marketId/steps", {
    params: borrowPosition,
  }),
  BorrowPositionComplete: Route.make("/positions/borrow/:marketId/complete", {
    params: borrowPosition,
  }),
  BorrowPositionAction: Route.make(
    "/positions/borrow/:marketId/action/:actionId",
    { params: { ...borrowPosition, actionId: BorrowPositionActionKey } }
  ),
} as const;

/**
 * Today's route-tree redirects: a flow base or an unknown path inside a
 * position goes to the position, and any other unknown path to Earn.
 */
export const yieldRedirects = [
  ...["stake", "unstake", "pending-action"].flatMap((flow) => [
    Route.redirect(`${positionPath}/${flow}`, (params) => ({
      _tag: "PositionDetails",
      params,
      search: {},
    })),
  ]),
  Route.redirect(`${positionPath}/*`, ({ integrationId, balanceId }) => ({
    _tag: "PositionDetails",
    params: { integrationId, balanceId },
    search: {},
  })),
  Route.redirect("/*", () => ({ _tag: "Earn", params: {}, search: {} })),
];

/** Market positions' unknown paths go to the market, or to Positions. */
export const borrowRedirects = [
  Route.redirect("/positions/borrow", () => ({
    _tag: "Positions",
    params: {},
    search: {},
  })),
  Route.redirect("/positions/borrow/:marketId/*", ({ marketId }) => ({
    _tag: "BorrowPosition",
    params: { marketId },
    search: {},
  })),
];
