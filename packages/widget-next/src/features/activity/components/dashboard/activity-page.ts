/**
 * The Dashboard's Activity tab: once the connected wallet's feed shows an
 * action, the list beside the details of the selected one, the newest while
 * no route names one; else the list alone. The details panel keeps one
 * shape from an action's details into its continuation's Steps and
 * Complete, so the action page, and the continuation's Session it holds,
 * stays mounted across them.
 */
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Grid, Stack } from "../../../../ui/index.ts";
import { TransactionFlowTrail } from "../../../transaction-flow/views.ts";
import { WalletScopeSchema } from "../../../yield-transaction-flow/views.ts";
import { ActivityTarget } from "../../model/activity-action.ts";
import { ActivityActionPage, ContinuationRoute } from "../action-page.ts";
import { ActivityPage } from "../activity-page.ts";

/** The action a route names, with the route its continuation runs on. */
export const ActivityRouteAction = Schema.Struct({
  target: ActivityTarget,
  /** A Yield action's route; none for a Borrow action's. */
  route: Schema.NullOr(ContinuationRoute),
});
export type ActivityRouteAction = typeof ActivityRouteAction.Type;

const Msg = UiSchema.TaggedEnum({
  Listed: { newest: Schema.NullOr(ActivityTarget) },
});

/** The key an action's page is mounted under, by the API that owns it. */
const actionKey = ({ _tag, actionId }: ActivityTarget) =>
  _tag === "yield" ? `activity:${actionId}` : `activity-borrow:${actionId}`;

export const DashboardActivityPage = Html.component({
  name: "DashboardActivityPage",
  props: Schema.Struct({
    /** The action the route names; null on the list's own route. */
    action: Schema.NullOr(ActivityRouteAction),
    /** The connected wallet's scope. */
    owner: Schema.NullOr(WalletScopeSchema),
    /** Where a continuation's pages lead back to. */
    trail: Schema.NullOr(TransactionFlowTrail),
  }),
  model: Schema.Struct({
    /** The feed's newest action on screen; null while it shows none. */
    newest: Schema.NullOr(ActivityTarget),
  }),
  message: Msg,
}).make({
  init: () => ({ newest: null }),
  update: {
    Listed: ($, { newest }) =>
      newest?._tag === $.model.newest?._tag &&
      newest?.actionId === $.model.newest?.actionId
        ? $.model
        : $.evolve({ newest }),
  },
  view: (h, { newest }) => {
    const { action, owner, trail } = h.props;
    const split = owner !== null && newest !== null;
    const shown: ActivityRouteAction | null =
      action ?? (newest === null ? null : { target: newest, route: null });
    const execution =
      shown?.route?._tag === "ActivityActionSteps" ||
      shown?.route?._tag === "ActivityActionComplete";
    // One tree shape with and without the details: the list stays mounted.
    return Grid(h, {
      grow: true,
      columns: split ? { base: 1, split: 2 } : 1,
      gap: 24,
    }).children(
      Stack(h, { grow: true }).children(
        ActivityPage(h, {
          key: "activity",
          props: { selected: action?.target ?? null, selectsNewest: true },
          onEmit: {
            Listed: ({ newest: listed }) => Msg.Listed({ newest: listed }),
          },
        })
      ),
      split &&
        shown !== null &&
        Stack(h, { grow: true })
          .attr(
            "data-testid",
            execution ? "activity-execution-panel" : "activity-details-panel"
          )
          .children(
            ActivityActionPage(h, {
              key: actionKey(shown.target),
              props: {
                target: shown.target,
                route: shown.route,
                owner,
                trail,
                placement: "pane",
                selectedByDefault: action === null,
              },
            })
          )
    );
  },
});
