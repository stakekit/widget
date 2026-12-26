import { Schema } from "effect";

import { widgetRoutes } from "../../../services/navigation/widget-routes";

/** Activity opened on a filter, which it takes once the navigation is accepted. */
export const filteredActivityRoute = widgetRoutes.activity.withState(
  Schema.Struct({ filter: Schema.Literal("pending") })
);
