import { Schema } from "effect";
import { UiSchema } from "effect/ui";

import { EnterReviewIntake } from "../../domain/yield-flow/enter-review-intake.ts";
import { EarnCategoriesState } from "../../features/earn/index.ts";
import { YieldCategorySchema } from "../../services/navigation/routes.ts";
import { layoutMessages, PendingActions } from "../layout-frame.ts";
import { PageRetries } from "../lazy-pages.ts";
import { navigationFields } from "../navigation-transition.ts";
import { DashboardRoute } from "../routes.ts";

/** A Dashboard tab: a section, or an Earn Yield Category standing for Earn. */
const DashboardTab = Schema.Union([
  Schema.Literals(["earn", "borrow", "manage", "activity"]),
  YieldCategorySchema,
]);
export type DashboardTab = typeof DashboardTab.Type;

export const DashboardMessage = UiSchema.TaggedEnum({
  ...layoutMessages,
  ChangedRoute: { route: DashboardRoute },
  SelectedTab: { tab: DashboardTab },
  ResolvedCategories: { categories: EarnCategoriesState },
  /** Earn selects `category`, or what it shows without anything in it. */
  EarnTookCategory: { category: YieldCategorySchema },
  BorrowMarketsReady: {},
});
export type DashboardMessage = typeof DashboardMessage.Type;

export const DashboardModel = Schema.Struct({
  ...navigationFields(DashboardRoute),
  retries: PageRetries,
  /** Earn's Yield Categories with something to earn, and Earn's own. */
  categories: EarnCategoriesState,
  /** A category tab's navigation was accepted; Earn has yet to take it. */
  pendingCategory: Schema.NullOr(YieldCategorySchema),
  /** Counts the category tabs' openings of Earn, each a new page. */
  earnVisit: Schema.Number,
  /** What the Earn flow's Review started from, for its details. */
  earnFlowIntake: Schema.NullOr(Schema.toType(EnterReviewIntake)),
  /** The previous route supplies the flow slot during Back's exit.
   * The outlet unmounts on exit; the next navigation drops the route. */
  leavingFlow: Schema.NullOr(DashboardRoute),
  /** The last count of positions to act on, for Manage's tab. */
  pendingActions: Schema.NullOr(PendingActions),
  earnTokensReady: Schema.Boolean,
  borrowMarketsReady: Schema.Boolean,
});
export type DashboardModel = typeof DashboardModel.Type;
