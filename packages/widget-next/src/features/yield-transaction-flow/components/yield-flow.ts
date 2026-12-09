/**
 * The Yield Transaction Flow (spec §5): one component mounted under one key
 * across a flow's Review, Steps and Complete, so its Model, the Flow
 * Session, lives from Review to Complete and leaving those routes unmounts
 * it and interrupts what it ran. Review's intake comes from Review's
 * search; Steps and Complete carry no route data. Steps and Complete show
 * placeholders until the Execution arrives (20).
 */
import { Schema } from "effect";
import { Command, Component, Route, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { YieldAction } from "#legacy/domain/earn/action-models.ts";
import {
  sameWalletScopeOwner,
  WalletScopeKey,
} from "#legacy/domain/wallet/wallet-scope.ts";

import { yieldRoutes } from "../../../services/navigation/routes.ts";
import { Spinner, Stack } from "../../../ui/index.ts";
import {
  arriveAt,
  confirmHandoff,
  type FlowPage,
  Handoff,
  releaseBlockedHandoff,
  startFlowSession,
} from "../../transaction-flow/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { PageContainer } from "../../widget-shell/views.ts";
import { intakeOwner, YieldFlowIntake } from "../model/review.ts";
import {
  PreviewYieldAction,
  ReviewPage,
  reviewPageLayers,
} from "./review-page.ts";

/** The routes of the Yield flows, and Earn, where a flow with nothing to show goes. */
export const YieldFlowRoute = Route.union({
  Earn: yieldRoutes.Earn,
  EarnReview: yieldRoutes.EarnReview,
  EarnSteps: yieldRoutes.EarnSteps,
  EarnComplete: yieldRoutes.EarnComplete,
  PositionStakeReview: yieldRoutes.PositionStakeReview,
  PositionStakeSteps: yieldRoutes.PositionStakeSteps,
  PositionStakeComplete: yieldRoutes.PositionStakeComplete,
  PositionExitReview: yieldRoutes.PositionExitReview,
  PositionExitSteps: yieldRoutes.PositionExitSteps,
  PositionExitComplete: yieldRoutes.PositionExitComplete,
  PositionManageReview: yieldRoutes.PositionManageReview,
  PositionManageSteps: yieldRoutes.PositionManageSteps,
  PositionManageComplete: yieldRoutes.PositionManageComplete,
});
export type YieldFlowRoute = typeof YieldFlowRoute.Type;

/** Which page of its flow a route shows. */
const pageOf = (route: YieldFlowRoute): FlowPage => {
  switch (route._tag) {
    case "EarnReview":
    case "PositionStakeReview":
    case "PositionExitReview":
    case "PositionManageReview":
      return "Review";
    case "EarnSteps":
    case "PositionStakeSteps":
    case "PositionExitSteps":
    case "PositionManageSteps":
      return "Steps";
    case "EarnComplete":
    case "PositionStakeComplete":
    case "PositionExitComplete":
    case "PositionManageComplete":
      return "Complete";
    case "Earn":
      return "Outside";
  }
};

/** The intake a Review route carries; null on any other route or without one. */
const reviewIntakeOf = (route: YieldFlowRoute): YieldFlowIntake | null => {
  switch (route._tag) {
    case "EarnReview":
    case "PositionStakeReview":
      return route.search.intake === undefined
        ? null
        : { _tag: "Enter", intake: route.search.intake };
    case "PositionExitReview":
      return route.search.intake === undefined
        ? null
        : { _tag: "Exit", intake: route.search.intake };
    case "PositionManageReview":
      return route.search.intake === undefined
        ? null
        : { _tag: "Manage", intake: route.search.intake };
    default:
      return null;
  }
};

/** The Steps of the flow a Review route starts; null on any other route. */
const stepsOf = (route: YieldFlowRoute): YieldFlowRoute | null => {
  switch (route._tag) {
    case "EarnReview":
      return YieldFlowRoute.EarnSteps();
    case "PositionStakeReview":
      return YieldFlowRoute.PositionStakeSteps({ params: route.params });
    case "PositionExitReview":
      return YieldFlowRoute.PositionExitSteps({ params: route.params });
    case "PositionManageReview":
      return YieldFlowRoute.PositionManageSteps({ params: route.params });
    default:
      return null;
  }
};

const WalletScopeSchema = Schema.declare(
  (value: unknown): value is WalletScopeKey => value instanceof WalletScopeKey
);

/** What an Execution runs: the action Review previewed. */
const ExecutionSource = Schema.TaggedStruct("Action", {
  action: Schema.toType(YieldAction),
});
type ExecutionSource = typeof ExecutionSource.Type;

const YieldFlowModel = Schema.Struct({
  route: YieldFlowRoute,
  /** The Flow Session: the intake, the Handoff and the next Handoff's id. */
  intake: Schema.NullOr(YieldFlowIntake),
  handoff: Schema.NullOr(Handoff(ExecutionSource)),
  nextHandoff: Schema.Number,
});
type YieldFlowModel = typeof YieldFlowModel.Type;

export const YieldFlowMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: YieldFlowRoute },
  ConfirmedReview: { action: Schema.toType(YieldAction) },
  NavigatedToSteps: { outcome: Router.Outcome },
});

/** Leaves the flow for Earn, replacing the entry that had nothing to show. */
const leaveFlow = Router.replace(YieldFlowRoute, YieldFlowRoute.Earn()).pipe(
  Command.asNoop
);

/** Whether the connected wallet owns the Session's intake. */
const ownsSession = (owner: WalletScopeKey | null, model: YieldFlowModel) =>
  model.intake === null ||
  (owner !== null && sameWalletScopeOwner(owner, intakeOwner(model.intake)));

/**
 * Arriving at `route`: the same rules run at mount (from props) and on
 * every route change (from the Router).
 */
const arrive = (
  model: YieldFlowModel,
  route: YieldFlowRoute,
  owner: WalletScopeKey | null
) => {
  const { session, leave } = arriveAt(
    model,
    pageOf(route),
    reviewIntakeOf(route)
  );
  const next = { ...model, ...session, route };
  return { model: next, leave: leave || !ownsSession(owner, next) };
};

export const YieldFlowNoDeps = Html.component({
  name: "YieldFlow",
  props: Schema.Struct({
    route: YieldFlowRoute,
    /** The connected wallet's scope; a flow it does not own leaves. */
    owner: Schema.NullOr(WalletScopeSchema),
  }),
  model: YieldFlowModel,
  message: YieldFlowMessage,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: ($) => {
    const { model, leave } = arrive(
      { route: $.props.route, ...startFlowSession(null) },
      $.props.route,
      $.props.owner
    );
    // Mounted without a Session to show (Back or Forward into an ended
    // flow, a link): nothing to show, so it leaves the flow.
    return leave ? $.set(model).run(leaveFlow) : $.set(model);
  },
  update: {
    ChangedRoute: ($, { route }) => {
      const { model, leave } = arrive($.model, route, $.props.owner);
      return leave ? $.set(model).run(leaveFlow) : $.set(model);
    },
    ConfirmedReview: ($, { action }) => {
      const steps = stepsOf($.model.route);
      // One Handoff per Session at a time: a second confirmation is refused.
      const session =
        steps === null
          ? null
          : confirmHandoff<YieldFlowIntake, ExecutionSource>($.model, {
              _tag: "Action",
              action,
            });
      return session === null || steps === null
        ? $.model
        : $.set({ ...$.model, ...session }).run(
            Router.push(YieldFlowRoute, steps).pipe(
              Command.map((outcome) =>
                YieldFlowMessage.NavigatedToSteps({ outcome })
              )
            )
          );
    },
    // Steps never opened: release the Handoff so confirming again hands off.
    NavigatedToSteps: ($, { outcome }) =>
      $.set({ ...$.model, ...releaseBlockedHandoff($.model, outcome) }),
  },
  subscriptions: ({ model }) => [
    Router.subscription(YieldFlowRoute, model.route, (route) =>
      YieldFlowMessage.ChangedRoute({ route })
    ),
  ],
  view: (h, model) => {
    const { t } = h.reads.instance.translator;
    switch (pageOf(model.route)) {
      case "Review":
        return model.intake === null || h.props.owner === null
          ? PageContainer(h)
          : ReviewPage(h, {
              key: YieldFlowRoute.print(model.route),
              props: { flow: model.intake, owner: h.props.owner },
              onEmit: {
                Confirmed: ({ action }) =>
                  YieldFlowMessage.ConfirmedReview({ action }),
              },
            });
      // Steps and Complete arrive with the Execution (20).
      case "Steps":
      case "Complete":
        return PageContainer(h, { testId: "yield-steps" }).children(
          Stack(h, { align: "center", justify: "center", grow: true }).children(
            Spinner(h, { size: "lg", label: t("transaction_steps.starting") })
          )
        );
      case "Outside":
        return PageContainer(h);
    }
  },
});

/** The Yield Transaction Flow, with its Review's Commands. */
export const YieldFlow = Component.provide(YieldFlowNoDeps, [
  PreviewYieldAction.layer,
  ...reviewPageLayers,
]);
