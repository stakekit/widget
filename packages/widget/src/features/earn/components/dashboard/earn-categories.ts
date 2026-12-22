import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { YieldCategorySchema } from "../../../../services/navigation/routes.ts";
import { Box } from "../../../../ui/index.ts";
import { WalletKey } from "../../../wallet/views.ts";
import { WidgetInstanceKey } from "../../../widget-instance/index.ts";
import { EarnEntryKey } from "../earn-entry-key.ts";
import {
  categoryCatalogQueries,
  resolveEarnCategories,
} from "../earn-reconciliation.ts";

const EarnCategoriesMessage = UiSchema.TaggedEnum({ Changed: {} });

export const EarnCategoriesState = Schema.Struct({
  /** The categories with something to earn. */
  available: Schema.Array(YieldCategorySchema),
  /** The one Earn selects. */
  selected: Schema.NullOr(YieldCategorySchema),
  /** The settled catalogs list nothing to earn in any category. */
  empty: Schema.Boolean,
});

const EarnCategoriesEvents = UiSchema.TaggedEnum({
  Resolved: { categories: EarnCategoriesState },
});

/**
 * Earn's Yield Categories, for the Dashboard's category tabs, wherever the
 * Dashboard is: the categories whose token catalog lists something, in the
 * configured order, and the one Earn's entry selects. It shows nothing; it
 * tells its parent (`Resolved`) whenever they change. Without category
 * grouping there are none.
 */
export const EarnCategories = Html.component({
  name: "EarnCategories",
  model: EarnCategoriesState,
  message: EarnCategoriesMessage,
  events: EarnCategoriesEvents,
  reads: {
    instance: WidgetInstanceKey,
    wallet: {
      provider: WalletKey,
      onChange: () => EarnCategoriesMessage.Changed(),
    },
    earnEntry: {
      provider: EarnEntryKey,
      onChange: () => EarnCategoriesMessage.Changed(),
    },
  },
  queries: categoryCatalogQueries(() => EarnCategoriesMessage.Changed()),
}).make({
  init: () => ({ available: [], empty: false, selected: null }),
  update: {
    Changed: ($) => {
      const { available, empty, selected } = resolveEarnCategories($);
      const same =
        empty === $.model.empty &&
        selected === $.model.selected &&
        available.length === $.model.available.length &&
        available.every(
          (category, index) => category === $.model.available[index]
        );
      if (same) return $.model;
      const categories = { available: [...available], empty, selected };
      return $.set(categories).emit(
        EarnCategoriesEvents.Resolved({ categories })
      );
    },
  },
  // It shows nothing.
  view: (h) => Box(h),
});
