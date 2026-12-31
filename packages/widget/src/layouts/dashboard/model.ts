import { Schema } from "effect";
import { UiSchema } from "effect/ui";

import { EnterReviewIntake } from "../../domain/yield-flow/enter-review-intake.ts";
import { YieldCategorySchema } from "../../services/navigation/routes.ts";
import { layoutMessages } from "../layout-frame.ts";
import { PageRetries } from "../lazy-pages.ts";
import { navigationFields } from "../navigation-transition.ts";
import { DashboardRoute } from "../routes.ts";

/** A Dashboard tab: a section, or an Earn Yield Category standing for Earn. */
const DashboardTab = Schema.Union([
  Schema.Literals(["earn", "borrow", "manage", "activity"]),
  YieldCategorySchema,
]);
export type DashboardTab = typeof DashboardTab.Type;

const Categories = Schema.Struct({
  available: Schema.Array(YieldCategorySchema),
  selected: Schema.NullOr(YieldCategorySchema),
});

export const DashboardMessage = UiSchema.TaggedEnum({
  ...layoutMessages,
  ChangedRoute: { route: DashboardRoute },
  SelectedTab: { tab: DashboardTab },
  ResolvedCategories: { categories: Categories },
  BorrowMarketsReady: {},
});
export type DashboardMessage = typeof DashboardMessage.Type;

export const DashboardModel = Schema.Struct({
  ...navigationFields(DashboardRoute),
  retries: PageRetries,
  /** Earn's Yield Categories with something to earn, and Earn's own. */
  categories: Categories,
  /** A category tab's navigation was accepted; Earn has yet to select it. */
  pendingCategory: Schema.NullOr(YieldCategorySchema),
  /** Counts the category tabs' openings of Earn, each a new page. */
  earnVisit: Schema.Number,
  /** What the Earn flow's Review started from, for its details. */
  earnFlowIntake: Schema.NullOr(Schema.toType(EnterReviewIntake)),
  /** The previous route supplies the flow slot during Back's exit.
   * The outlet unmounts on exit; the next navigation drops the route. */
  leavingFlow: Schema.NullOr(DashboardRoute),
  /** Manage's positions with an action to take, for its tab. */
  pendingActionsCount: Schema.Number,
  earnTokensReady: Schema.Boolean,
  borrowMarketsReady: Schema.Boolean,
});
export type DashboardModel = typeof DashboardModel.Type;
