import { Html } from "effect/ui/html";

import {
  ActivityFilterKey,
  ActivityFilterShare,
  SelectedActivityFilter,
} from "./activity-filter-key.ts";

/**
 * The Activity filter, kept across Activity's pages: opening an action and
 * coming back shows the same filter. It starts on All.
 */
export const ActivityFilter = Html.component({
  name: "ActivityFilter",
  model: ActivityFilterShare,
  message: SelectedActivityFilter,
  shares: {
    key: ActivityFilterKey,
    schema: ActivityFilterShare,
    value: ({ model }) => model,
    receives: ["SelectedActivityFilter"],
  },
}).make({
  init: () => "all" as const,
  update: ($, { filter }) => $.set(filter),
});
