import { Schema } from "effect";
import { UiSchema } from "effect/ui";

import { layoutMessages, PendingActions } from "../layout-frame.ts";
import { PageRetries } from "../lazy-pages.ts";
import { navigationFields } from "../navigation-transition.ts";
import { CompactRoute } from "../routes.ts";

export const CompactMessage = UiSchema.TaggedEnum({
  ...layoutMessages,
  ChangedRoute: { route: CompactRoute },
  EnteredEarnPage: {},
  SelectedTab: { tab: Schema.Literals(["earn", "positions", "activity"]) },
  PressedBack: {},
});
export type CompactMessage = typeof CompactMessage.Type;

export const CompactModel = Schema.Struct({
  ...navigationFields(CompactRoute),
  retries: PageRetries,
  /** The tab page that mounted with the Widget and drops in slowly. */
  firstTab: Schema.NullOr(Schema.String),
  /** The Earn token catalog settled, so the other tabs may warm. */
  earnTokensReady: Schema.Boolean,
  /** The last count of positions to act on, for Manage's tab. */
  pendingActions: Schema.NullOr(PendingActions),
});
export type CompactModel = typeof CompactModel.Type;
