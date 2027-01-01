import { Command, Route, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { yieldRoutes } from "../../../services/navigation/routes.ts";
import {
  ActivityFilterKey,
  ActivityFilterShare,
} from "./activity-filter-key.ts";

const ActivityRoute = Route.union({ Activity: yieldRoutes.Activity });

const Msg = UiSchema.TaggedEnum({
  SelectedActivityFilter: { filter: ActivityFilterShare },
  OpenedActivity: { route: ActivityRoute },
});

/**
 * The Activity filter, kept across Activity's pages: opening an action and
 * coming back shows the same filter. It starts on All. A filter the route to
 * Activity asks for shows once the navigation is accepted, and is dropped
 * from the route, so Back doesn't ask for it again.
 */
export const ActivityFilter = Html.component({
  name: "ActivityFilter",
  model: ActivityFilterShare,
  message: Msg,
  shares: {
    key: ActivityFilterKey,
    schema: ActivityFilterShare,
    value: ({ model }) => model,
    receives: ["SelectedActivityFilter"],
  },
}).make({
  init: () => "all" as const,
  update: {
    SelectedActivityFilter: ($, { filter }) => $.set(filter),
    OpenedActivity: ($, { route }) =>
      route.search.filter === undefined
        ? $.model
        : $.set(route.search.filter).run(
            Router.patchSearch(ActivityRoute, route, {
              filter: undefined,
            }).pipe(Command.asNoop)
          ),
  },
  subscriptions: () => [
    Router.subscription(ActivityRoute, ActivityRoute.Activity(), (route) =>
      Msg.OpenedActivity({ route })
    ),
  ],
});
