/**
 * The Yield Transaction Flow (spec §5): one component mounted under one key
 * across a flow's Review, Steps and Complete, so its Model, the Flow
 * Session, lives from Review to Complete and leaving those routes unmounts
 * it and interrupts what it ran. Review's intake comes from Review's
 * search, or, for a Yield Action Continuation, from the action Activity
 * read for its route; Steps and Complete carry no route data. The Execution is a
 * Subscription keyed by the Handoff while it runs; leaving it while it is
 * leave-guarded asks first (Leave Confirmation, `Router.blocked`).
 */
import { Effect, Schema } from "effect";
import {
  Command,
  Component,
  Route,
  Router,
  UiSchema,
  type View,
} from "effect/ui";
import { Html } from "effect/ui/html";

import { YieldAction } from "../../../domain/earn/action-models.ts";
import { BalanceDataKey } from "../../../domain/portfolio/positions.ts";
import { WalletScopeKeySchema } from "../../../domain/wallet/wallet-scope.ts";
import { yieldRoutes } from "../../../services/navigation/routes.ts";
import { makeDirectTransactionLedger } from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import {
  Card,
  ErrorState,
  PaneTransition,
  Spinner,
  Stack,
} from "../../../ui/index.ts";
import { PendingApprovalsNotice } from "../../preferences/views.ts";
import { trackEvent, trackPage } from "../../tracking/views.ts";
import { type FlowPage, signingWallet } from "../../transaction-flow/index.ts";
import {
  defineTransactionFlow,
  TransactionFlowPageHeader,
  TransactionFlowStepsPage,
  TransactionFlowTrail,
  TransactionTerms,
} from "../../transaction-flow/views.ts";
import { WalletKey } from "../../wallet/views.ts";
import { tokenLogo, WidgetInstanceKey } from "../../widget-instance/index.ts";
import { PageContainer, PageCtaButton } from "../../widget-shell/views.ts";
import {
  ContinuationIntake,
  FlowIntake,
  flowOwner,
  trackedTag,
} from "../model/continuation.ts";
import {
  stepsDetails,
  stepsRows,
  stepsSummary,
  trackedPages,
} from "../model/execution-view.ts";
import {
  getYieldTransactionStepsView,
  isYieldTransactionWorkflowFinished,
} from "../model/execution.ts";
import { plannedStepsOf, workflowInputOf } from "../model/workflow-input.ts";
import { CompletePage, OpenLedgerLiveEarn } from "./complete-page.ts";
import {
  PlanConfidentialHandoff,
  PlanReviewConversion,
} from "./confidential-handoff.ts";
import {
  ExecutionSourceSchema,
  ExecutionSubjectSchema,
  ConfidentialPreparationSchema,
  LedgerSchema,
} from "./execution-schemas.ts";
import {
  PreviewYieldAction,
  ReviewPage,
  reviewPageLayers,
} from "./review-page.ts";

/**
 * The routes of the Yield flows, and where a flow leaves for: Earn, where a
 * flow with nothing to show goes, the position a position's flow finishes
 * on or Complete leads to, and Activity, where a continued action finishes.
 */
export const YieldFlowRoute = Route.union({
  Earn: yieldRoutes.Earn,
  PositionDetails: yieldRoutes.PositionDetails,
  Activity: yieldRoutes.Activity,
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
  ActivityAction: yieldRoutes.ActivityAction,
  ActivityActionSteps: yieldRoutes.ActivityActionSteps,
  ActivityActionComplete: yieldRoutes.ActivityActionComplete,
});
export type YieldFlowRoute = typeof YieldFlowRoute.Type;

/** Which page of its flow a route shows. */
const pageOf = (route: YieldFlowRoute): FlowPage => {
  switch (route._tag) {
    case "EarnReview":
    case "PositionStakeReview":
    case "PositionExitReview":
    case "PositionManageReview":
    case "ActivityAction":
      return "Review";
    case "EarnSteps":
    case "PositionStakeSteps":
    case "PositionExitSteps":
    case "PositionManageSteps":
    case "ActivityActionSteps":
      return "Steps";
    case "EarnComplete":
    case "PositionStakeComplete":
    case "PositionExitComplete":
    case "PositionManageComplete":
    case "ActivityActionComplete":
      return "Complete";
    case "Earn":
    case "PositionDetails":
    case "Activity":
      return "Outside";
  }
};

/**
 * The intake a Review route carries, or, on an action's details, the
 * continuation Activity gives; null on any other route or without one.
 */
const reviewIntakeOf = (
  route: YieldFlowRoute,
  continuation: ContinuationIntake | null
): FlowIntake | null => {
  switch (route._tag) {
    case "ActivityAction":
      return continuation === null
        ? null
        : { _tag: "Continue", intake: continuation };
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
    case "ActivityAction":
      return YieldFlowRoute.ActivityActionSteps({ params: route.params });
    default:
      return null;
  }
};

/** The Complete of the flow a Steps route runs; null on any other route. */
const completeOf = (route: YieldFlowRoute): YieldFlowRoute | null => {
  switch (route._tag) {
    case "EarnSteps":
      return YieldFlowRoute.EarnComplete();
    case "PositionStakeSteps":
      return YieldFlowRoute.PositionStakeComplete({ params: route.params });
    case "PositionExitSteps":
      return YieldFlowRoute.PositionExitComplete({ params: route.params });
    case "PositionManageSteps":
      return YieldFlowRoute.PositionManageComplete({ params: route.params });
    case "ActivityActionSteps":
      return YieldFlowRoute.ActivityActionComplete({ params: route.params });
    default:
      return null;
  }
};

/** The position a position's flow started from; null for Earn's. */
const positionOf = (route: YieldFlowRoute) =>
  "integrationId" in route.params ? route.params : null;

/** The action a continuation continues; null for any other flow. */
const continuedActionOf = (route: YieldFlowRoute) =>
  "actionId" in route.params ? route.params : null;

/** Where finishing the flow lands: the page it started from. */
const finishOf = (route: YieldFlowRoute): YieldFlowRoute => {
  if (continuedActionOf(route) !== null) return YieldFlowRoute.Activity();
  const position = positionOf(route);
  return position === null
    ? YieldFlowRoute.Earn()
    : YieldFlowRoute.PositionDetails({ params: position });
};

/**
 * Whether going back to `route`'s Review would offer an action that already
 * ran, or is running, as a new one. A Direct Transaction alone doesn't
 * count: the Session's ledger resumes it from Review. Nor does a continued
 * action, whose details show the action itself.
 */
const wouldSendAgain = (
  model: Pick<YieldFlowModel, "route" | "state">,
  route: YieldFlowRoute
) => {
  if (pageOf(route) !== "Review") return false;
  switch (pageOf(model.route)) {
    case "Complete":
      return true;
    case "Steps":
      return (
        continuedActionOf(route) === null &&
        model.state !== null &&
        model.state.transactions.some(
          ({ kind, sent }) => sent && kind !== "Direct"
        )
      );
    default:
      return false;
  }
};

/** Why the user is leaving Steps, for what it reports once they have. */
const ExitReason = Schema.Literals(["Cancel", "Leave"]);

const flow = defineTransactionFlow({
  name: "yield-flow",
  routes: YieldFlowRoute,
  intake: FlowIntake,
  source: ExecutionSourceSchema,
  ownerOf: flowOwner,
  pageOf,
  stepsOf,
  completeOf,
  finished: isYieldTransactionWorkflowFinished,
});

const YieldFlowModel = Schema.Struct({
  /**
   * The route the view draws: the route, or, once the route leaves the
   * flow, the last one in it, so the flow's page goes on showing what it
   * showed while it leaves (`PageTransition`).
   */
  shown: YieldFlowRoute,
  ...flow.fields,
  /** What Review read about the handed-off action. */
  subject: Schema.NullOr(ExecutionSubjectSchema),
  /** A confidential Handoff is being planned: Confirm is refused meanwhile. */
  planning: Schema.Boolean,
  /** The Session's broadcast Direct transactions, resumed by a confirmation again. */
  ledger: LedgerSchema,
  /** The Steps button the user pressed to leave, until they left. */
  exit: Schema.NullOr(ExitReason),
  /** Back to a Review that would send again: it goes on to where it started. */
  finishing: Schema.Boolean,
});
type YieldFlowModel = typeof YieldFlowModel.Type;

export const YieldFlowMessage = UiSchema.TaggedEnum({
  ...flow.messages,
  ConfirmedReview: {
    action: Schema.NullOr(Schema.toType(YieldAction)),
    preparation: Schema.NullOr(ConfidentialPreparationSchema),
    subject: ExecutionSubjectSchema,
  },
  PlannedHandoff: { source: ExecutionSourceSchema },
  PressedExit: {},
  NavigatedExit: { outcome: Router.Outcome },
  PressedLeaveUnavailable: {},
  FinishedFlow: {},
  ViewedPosition: { balanceId: BalanceDataKey },
  PressedContinue: {},
  PressedContinuationTerms: {},
  PressedTrailBack: {},
});
type YieldFlowMessage = typeof YieldFlowMessage.Type;

/**
 * Finishes the flow on `finish`: back through the entries it pushed
 * (Review, then Steps, which Complete replaced) in one move, so Back from
 * there never returns to Review or Steps, then `finish` in place of the page
 * it started from (a deep link may have started it from another page). A
 * flow with fewer entries behind it replaces its own with `finish`.
 */
export class FinishFlow extends Command.Service<FinishFlow>()(
  "@stakekit/widget/features/yield-transaction-flow/FinishFlow",
  {
    args: { finish: YieldFlowRoute, depth: Schema.Number },
    success: Router.Outcome,
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(Router.Router, (router) => ({ finish, depth }) => {
      const { index } = router.location();
      if (index < depth) return router.replace(finish);
      // One move: leaving the flow's routes ends the flow, which must not
      // interrupt the replace.
      return Effect.uninterruptible(
        router
          .retry({ _tag: "Go", index: index - depth })
          .pipe(
            Effect.flatMap((outcome) =>
              outcome === "navigated"
                ? router.replace(finish)
                : Effect.succeed(outcome)
            )
          )
      );
    })
  );
}

/**
 * Leaves a flow with nothing to show, replacing its entry: for Earn, or,
 * from a continuation's Steps or Complete, for the action's details. An
 * action's details stay: they show the action without a continuation.
 */
const leaveFlow = (route: YieldFlowRoute) => {
  const action = continuedActionOf(route);
  if (action === null) {
    return Router.replace(YieldFlowRoute, YieldFlowRoute.Earn()).pipe(
      Command.asNoop
    );
  }
  return route._tag === "ActivityAction"
    ? null
    : Router.replace(
        YieldFlowRoute,
        YieldFlowRoute.ActivityAction({ params: action })
      ).pipe(Command.asNoop);
};

/** Continue to draw the last page while the flow animates out. */
const arrive = (
  model: YieldFlowModel,
  route: YieldFlowRoute,
  props: YieldFlowProps
) => {
  const page = pageOf(route);
  const arrived = flow.arrive(
    model,
    route,
    props.owner,
    reviewIntakeOf(route, props.continuation ?? null)
  );
  return {
    model: {
      ...arrived.model,
      shown: page === "Outside" ? model.shown : route,
      planning: false,
      ...(page === "Review" ? { subject: null, exit: null } : {}),
    },
    leave: arrived.leave ? leaveFlow(route) : null,
  };
};

const YieldFlowProps = Schema.Struct({
  route: YieldFlowRoute,
  /** The connected wallet's scope; a flow it does not own leaves. */
  owner: Schema.NullOr(WalletScopeKeySchema),
  /**
   * On an action's details: the action Activity read, to continue; none for
   * any other flow, or an action that can't continue.
   */
  continuation: Schema.optional(Schema.NullOr(ContinuationIntake)),
  /**
   * The tab the flow's pages lead back to in their breadcrumb, where the
   * page around the flow gives one; none, and the shell offers Back.
   */
  trail: Schema.optional(Schema.NullOr(TransactionFlowTrail)),
  /** A pane owns the whole receipt and transitions between stages in place. */
  placement: Schema.optional(Schema.Literals(["page", "pane"])),
});
type YieldFlowProps = typeof YieldFlowProps.Type;

/** The same receipt card with or without a continuation's controls. */
export const ReceiptPane = <M, R = never>(
  h: Html.H<M>,
  {
    receipt,
    actions,
  }: Readonly<{
    receipt: View.Input<M, R>;
    actions?: View.Input<M, R>;
  }>
) =>
  PageContainer(h, { testId: "activity-details" }).children(
    Card(h, {
      grow: true,
      padding: 24,
      testId: "activity-details-receipt",
    }).children(Stack(h, { gap: 20 }).children(receipt, actions))
  );

export const YieldFlowNoDeps = flow.component(
  Html.component({
    name: "YieldFlow",
    props: YieldFlowProps,
    slots: ["receipt"],
    model: YieldFlowModel,
    message: YieldFlowMessage,
    reads: { instance: WidgetInstanceKey, wallet: WalletKey },
  }).make({
    init: ($) => {
      const { model, leave } = arrive(
        {
          route: $.props.route,
          shown: $.props.route,
          ...flow.initial,
          subject: null,
          planning: false,
          ledger: makeDirectTransactionLedger(),
          exit: null,
          finishing: false,
        },
        $.props.route,
        $.props
      );
      // Mounted without a Session to show (Back or Forward into an ended
      // flow, a link): nothing to show, so it leaves the flow.
      return leave === null ? $.set(model) : $.set(model).run(leave);
    },
    update: ($, message) => {
      switch (message._tag) {
        case "ChangedRoute": {
          const { route } = message;
          // A different action replaces the entire pane. Its route must not
          // advance the outgoing action's Session or animate a second exit.
          if (
            $.props.placement === "pane" &&
            pageOf(route) !== "Outside" &&
            continuedActionOf(route)?.actionId !==
              continuedActionOf($.model.shown)?.actionId
          ) {
            return $.model;
          }
          // However Back was pressed, the flow goes on to where it started.
          // Its Execution may still run and guard leaving: without the
          // Handoff, its block can't stop the navigation.
          if (wouldSendAgain($.model, route)) {
            return $.evolve({ route, handoff: null, finishing: true }).run(
              FinishFlow.make({ finish: finishOf(route), depth: 1 }).pipe(
                Command.asNoop
              )
            );
          }
          const { model, leave } = arrive($.model, route, $.props);
          // A changed intake cannot use the plan for the previous Review.
          const arrived = $.model.planning
            ? $.set(model).run(Command.interrupt(PlanConfidentialHandoff))
            : $.set(model);
          return leave === null ? arrived : arrived.run(leave);
        }
        case "ConfirmedReview": {
          const { action, preparation, subject } = message;
          if (
            $.model.handoff !== null ||
            $.model.planning ||
            !flow.owns($.props.owner, $.model)
          )
            return $.model;
          const confirmed = { ...$.model, subject };
          if (preparation !== null) {
            // A confidential vault's Steps list every step at once: planned now.
            return $.set({ ...confirmed, planning: true }).run(
              PlanConfidentialHandoff.make({
                preparation,
                prepared: action,
                ledger: $.model.ledger,
              }).pipe(
                Command.map((source) =>
                  YieldFlowMessage.PlannedHandoff({ source })
                )
              )
            );
          }
          // Only a confidential vault's Steps prepare an action Review had not.
          if (action === null) return $.model;
          const handed = flow.handOff(confirmed, $.props.owner, {
            _tag: "Action",
            action,
          });
          return handed === null
            ? $.model
            : $.set(handed.model).run(handed.push);
        }
        case "PlannedHandoff": {
          const handed = flow.handOff($.model, $.props.owner, message.source);
          return handed === null
            ? $.evolve({ planning: false })
            : $.set({ ...handed.model, planning: false }).run(handed.push);
        }
        case "PressedExit": {
          const sent = $.model.subject !== null && $.model.state?.sent;
          // What is sent cannot be called back: leaving lets it run on, out of
          // the flow, rather than back to a Review that could send it again.
          const exited = (outcome: Router.Outcome) =>
            YieldFlowMessage.NavigatedExit({ outcome });
          return sent
            ? $.evolve({ exit: "Leave" }).run(
                FinishFlow.make({
                  finish: finishOf($.model.route),
                  depth: 2,
                }).pipe(Command.map(exited))
              )
            : $.evolve({ exit: "Cancel" }).run(
                Router.Back.make().pipe(Command.map(exited))
              );
        }
        // An unguarded Execution ends on the way out without asking.
        case "NavigatedExit":
          return message.outcome === "navigated" && $.model.exit === "Cancel"
            ? $.evolve({ exit: null }).run(trackEvent("Action steps cancelled"))
            : $.model;
        case "PressedLeaveUnavailable": {
          const leave = leaveFlow($.model.route);
          return leave === null ? $.model : $.run(leave);
        }
        case "PressedTrailBack":
          return $.run(Router.Back.make().pipe(Command.asNoop));
        case "FinishedFlow":
          return $.run(
            FinishFlow.make({ finish: finishOf($.model.route), depth: 2 }).pipe(
              Command.asNoop
            )
          );
        // A continuation hands off the action itself: nothing is previewed.
        case "PressedContinue": {
          const { intake } = $.model;
          if (intake?._tag !== "Continue" || $.model.handoff !== null) {
            return $.model;
          }
          const { action, yieldDto, validators } = intake.intake;
          const handed = flow.handOff(
            {
              ...$.model,
              subject: {
                yieldDto,
                validators,
                provider: null,
                prices: null,
                campaign: null,
              },
            },
            $.props.owner,
            { _tag: "Action", action }
          );
          return handed === null
            ? $.model
            : $.set(handed.model).run(handed.push);
        }
        case "PressedContinuationTerms":
          return $.run(trackEvent("Terms clicked"));
        case "ViewedPosition":
          return $.model.subject === null
            ? $.model
            : $.run(
                Router.push(
                  YieldFlowRoute,
                  YieldFlowRoute.PositionDetails({
                    params: {
                      integrationId: $.model.subject.yieldDto.id,
                      balanceId: message.balanceId,
                    },
                  })
                ).pipe(Command.asNoop)
              );
        default: {
          const { model } = $;
          const next = flow.update(
            model,
            $.props.owner,
            message,
            // A sent Execution must finish past Review, not just retry Back.
            model.exit === "Leave"
              ? () =>
                  FinishFlow.make({
                    finish: finishOf(model.route),
                    depth: 2,
                  }).pipe(Command.asNoop)
              : undefined
          );
          const confirmed =
            message._tag === "ConfirmedLeave" && model.leaving !== null;
          // A declined signature or Stay drops the exit along with its question.
          const dropped = model.leaving !== null && next.model.leaving === null;
          const changed = $.set(
            dropped || message._tag === "CancelledLeave"
              ? { ...next.model, exit: null }
              : next.model
          );
          if (next.command === null) return changed;
          const navigated = changed.run(next.command);
          return confirmed && model.exit === "Cancel"
            ? navigated.run(trackEvent("Action steps cancelled"))
            : navigated;
        }
      }
    },
    subscriptions: ({ model, props }) => {
      const { subject, intake } = model;
      return [
        ...flow.subscriptions(
          model,
          props.owner,
          subject === null
            ? null
            : (intake, source, owner) =>
                workflowInputOf({
                  flow: intake,
                  source,
                  owner,
                  validators: subject.validators,
                  ledger: model.ledger,
                })
        ),
        pageOf(model.route) === "Steps" &&
          intake !== null &&
          trackPage(trackedPages.Steps[trackedTag(intake)]),
      ];
    },
    view: (h, model) => {
      const { instance, wallet } = h.reads;
      const { configuration, translator } = instance;
      const { t } = translator;
      const pane = h.props.placement === "pane";
      if (model.finishing && !pane) return PageContainer(h);
      const trail = h.props.trail ?? null;
      const header = (
        page: "Review" | "Steps" | "Complete",
        back: YieldFlowMessage
      ) =>
        trail !== null &&
        TransactionFlowPageHeader(h, { trail, page, back, translator });
      const starting = () =>
        PageContainer(h, { testId: "yield-steps" }).children(
          Stack(h, { align: "center", justify: "center", grow: true }).children(
            Spinner(h, { size: "lg", label: t("transaction_steps.starting") })
          )
        );
      const pageKey = pageOf(model.shown);
      const stage = <R>(content: View.Content<YieldFlowMessage, R>) =>
        pane ? PaneTransition(h, { pageKey, content }) : content;
      switch (pageKey) {
        case "Review": {
          const { intake } = model;
          // A mismatched link is being replaced. Never paint that wallet's
          // submitted amount or start its preview while navigation catches up.
          if (
            intake === null ||
            h.props.owner === null ||
            !flow.owns(h.props.owner, model)
          ) {
            return stage(
              pane && model.shown._tag === "ActivityAction"
                ? ReceiptPane(h, { receipt: h.slots.receipt })
                : PageContainer(h)
            );
          }
          // A continuation's Review is the action's receipt, which Activity
          // draws: the flow adds its call to continue under it.
          if (intake._tag === "Continue") {
            const label = t("activity.review.continue");
            const actions = Stack(h, { gap: 12 }).children(
              PageCtaButton(h, {
                cta: {
                  label,
                  disabled: false,
                  loading: model.handoff !== null,
                  onPress: YieldFlowMessage.PressedContinue(),
                },
              }),
              TransactionTerms(h, {
                action: label,
                onTermsPress: YieldFlowMessage.PressedContinuationTerms(),
                translator,
              })
            );
            return pane
              ? stage(ReceiptPane(h, { receipt: h.slots.receipt, actions }))
              : actions;
          }
          const review = ReviewPage(h, {
            key: YieldFlowRoute.print(model.shown),
            props: { flow: intake, owner: h.props.owner, ledger: model.ledger },
            onEmit: {
              Confirmed: ({ action, preparation, subject }) =>
                YieldFlowMessage.ConfirmedReview({
                  action,
                  preparation,
                  subject,
                }),
            },
          });
          return stage(
            trail === null
              ? review
              : Stack(h, { gap: 24, grow: true }).children(
                  header("Review", YieldFlowMessage.PressedTrailBack()),
                  review
                )
          );
        }
        case "Steps": {
          const { intake, subject, handoff, state } = model;
          if (model.failed) {
            return stage(
              PageContainer(h, { testId: "yield-steps" }).children(
                ErrorState(h, {
                  title: t("transaction_steps.execution_unavailable.title"),
                  body: t(
                    "transaction_steps.execution_unavailable.description"
                  ),
                  action: {
                    label: t("shared.continue"),
                    onPress: YieldFlowMessage.PressedLeaveUnavailable(),
                  },
                  fill: true,
                })
              )
            );
          }
          if (
            intake === null ||
            subject === null ||
            handoff === null ||
            state === null
          ) {
            return stage(starting());
          }
          const steps = getYieldTransactionStepsView(state, {
            plannedStepTypes: plannedStepsOf(handoff.source),
            yieldId: subject.yieldDto.id,
          });
          const presentation = { t, locale: translator.language };
          const content = TransactionFlowStepsPage(h, {
            translator,
            header: header("Steps", YieldFlowMessage.PressedExit()),
            title: t(
              state.phase === "awaiting"
                ? "steps.transaction_status"
                : "steps.title"
            ),
            notice:
              state.phase === "awaiting"
                ? null
                : PendingApprovalsNotice(h, {
                    translator,
                    configuration,
                    acceptsExternalRequest:
                      state.current?.acceptsExternalRequest === true,
                  }),
            rows: stepsRows(t, steps),
            numbered: steps.numbered,
            execution: state,
            slowStepId: model.slowStep,
            onRetry: YieldFlowMessage.PressedRetry(),
            onExit: YieldFlowMessage.PressedExit(),
            summary: stepsSummary({
              ...presentation,
              flow: intake,
              subject,
              tokenLogo: (token) => tokenLogo(configuration, token),
            }),
            details: stepsDetails({
              ...presentation,
              flow: intake,
              subject,
              source: handoff.source,
            }),
            wallet: signingWallet(wallet.connection),
            leave: {
              open: model.leaving !== null,
              resumable: steps.resumable,
              onLeave: YieldFlowMessage.ConfirmedLeave(),
              onStay: YieldFlowMessage.CancelledLeave(),
            },
          });
          return stage(content);
        }
        case "Complete": {
          const { intake, subject, state } = model;
          if (
            intake === null ||
            subject === null ||
            state === null ||
            h.props.owner === null
          ) {
            return stage(starting());
          }
          const complete = CompletePage(h, {
            key: "complete",
            props: {
              flow: intake,
              subject,
              state,
              completedAt: model.completedAt,
              position: positionOf(model.shown)?.balanceId ?? null,
              owner: h.props.owner,
            },
            onEmit: {
              Done: () => YieldFlowMessage.FinishedFlow(),
              ViewPosition: ({ balanceId }) =>
                YieldFlowMessage.ViewedPosition({ balanceId }),
            },
          });
          return stage(
            trail === null
              ? complete
              : Stack(h, { gap: 24, grow: true }).children(
                  header("Complete", YieldFlowMessage.FinishedFlow()),
                  complete
                )
          );
        }
        case "Outside":
          return PageContainer(h);
      }
    },
  })
);

/** The Yield Transaction Flow, with its Review's, Steps' and Complete's Commands. */
export const YieldFlow = Component.provide(YieldFlowNoDeps, [
  PreviewYieldAction.layer,
  ...reviewPageLayers,
  PlanReviewConversion.layer,
  PlanConfidentialHandoff.layer,
  FinishFlow.layer,
  OpenLedgerLiveEarn.layer,
]);
