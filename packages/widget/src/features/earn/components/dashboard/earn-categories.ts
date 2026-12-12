import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  EarnTokenCatalog,
  EarnTokenOffers,
} from "../../../../queries/earn-token-catalog/earn-token-catalog.ts";
import { YieldCategorySchema } from "../../../../services/navigation/routes.ts";
import { Box } from "../../../../ui/index.ts";
import { WalletKey } from "../../../wallet/views.ts";
import { WidgetInstanceKey } from "../../../widget-instance/index.ts";
import { EarnEntryKey } from "../earn-entry-key.ts";
import { categoryCatalogArgs, resolveEarnFromQueries } from "../earn-reads.ts";

const EarnCategoriesMessage = UiSchema.TaggedEnum({ Changed: {} });

const EarnCategoriesEvents = UiSchema.TaggedEnum({
  /** The categories with something to earn, and the one Earn selects. */
  Resolved: {
    available: Schema.Array(YieldCategorySchema),
    selected: Schema.NullOr(YieldCategorySchema),
  },
});

const Categories = Schema.Struct({
  available: Schema.Array(YieldCategorySchema),
  selected: Schema.NullOr(YieldCategorySchema),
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
  model: Categories,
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
  queries: {
    categoryCatalogs: {
      queryMany: EarnTokenCatalog,
      args: categoryCatalogArgs,
      onChange: () => EarnCategoriesMessage.Changed(),
    },
    categoryOffers: {
      queryMany: EarnTokenOffers,
      args: categoryCatalogArgs,
      onChange: () => EarnCategoriesMessage.Changed(),
    },
  },
}).make({
  init: () => ({ available: [], selected: null }),
  update: {
    Changed: ($) => {
      const { configuration, initParams } = $.reads.instance;
      const { view } = resolveEarnFromQueries({
        through: "category",
        configuration,
        initParams,
        wallet: $.reads.wallet,
        state: $.reads.earnEntry,
        previous: null,
        now: null,
        queries: {
          categoryCatalogs: $.queries.categoryCatalogs,
          categoryOffers: $.queries.categoryOffers,
        },
      });
      const available = view.availableCategories;
      const selected = view.selection.category;
      const same =
        selected === $.model.selected &&
        available.length === $.model.available.length &&
        available.every(
          (category, index) => category === $.model.available[index]
        );
      return same
        ? $.model
        : $.set({ available: [...available], selected }).emit(
            EarnCategoriesEvents.Resolved({
              available: [...available],
              selected,
            })
          );
    },
  },
  // It shows nothing.
  view: (h) => Box(h),
});
