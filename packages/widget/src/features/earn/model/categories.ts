import { Schema } from "effect";

import { YieldCategorySchema } from "../../../services/navigation/routes.ts";

/** Earn's Yield Categories, as the Dashboard's tabs show them. */
export const EarnCategoriesState = Schema.Struct({
  /** The categories with something to earn. */
  available: Schema.Array(YieldCategorySchema),
  /** The one Earn selects. */
  selected: Schema.NullOr(YieldCategorySchema),
  /** The settled catalogs list nothing to earn in any category. */
  empty: Schema.Boolean,
});
