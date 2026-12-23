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
import { Effect, Schema, Stream } from "effect";
import {
  Command,
  Component,
  Route,
  Subscription,
  UiSchema,
  type View,
} from "effect/ui";
import { Html } from "effect/ui/html";

import { otherReceiver } from "../../../domain/activity/action-capabilities.ts";
import { YieldAction } from "../../../domain/earn/action-models.ts";
import { WalletScopeKeySchema } from "../../../domain/wallet/wallet-scope.ts";
import { hostClosesYield } from "../../../services/config/external-provider-snapshot.ts";
import {
  borrowRoutes,
  yieldRoutes,
} from "../../../services/navigation/routes.ts";
import { TransactionExecutions } from "../../../services/transaction-workflow/transaction-executions.ts";
import { canTrackExternalRequests } from "../../../services/wallet/external-provider.ts";
import { yieldActionSupport } from "../../../services/wallet/yield-action-support.ts";
import { Card, Notice, Stack } from "../../../ui/index.ts";
import { PendingApprovalsNotice } from "../../preferences/views.ts";
import { trackEvent, trackPage } from "../../tracking/views.ts";
import {
  defineTransactionFlow,
  transactionFlowStepsPage,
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
  sameFlowAction,
  trackedTag,
} from "../model/continuation.ts";
import {
  completeTitle,
  stepsDetails,
  stepsRows,
  stepsSummary,
  trackedPages,
} from "../model/execution-view.ts";
import {
  awaitsWallet,
  getYieldTransactionStepsView,
  hasExecutionEnded,
  isYieldTransactionWorkflowFinished,
  wrappedTokenOf,
} from "../model/execution.ts";
import { ReviewStatusKey } from "../model/review.ts";
import { plannedStepsOf, workflowInputOf } from "../model/workflow-input.ts";
import {
  CompletePage,
  OpenLedgerLiveEarn,
  ReportDone,
  RefreshPositions,
} from "./complete-page.ts";
import {
  PlanConfidentialHandoff,
  PlanReviewConversion,
} from "./confidential-handoff.ts";
import {
  ExecutionSourceSchema,
  ExecutionSubjectSchema,
  ConfidentialPreparationSchema,
} from "./execution-schemas.ts";
import {
  PreviewYieldAction,
  ReviewPage,
  reviewPageLayers,
} from "./review-page.ts";

/**
 * Every route, not only the Yield flows' own: the Router tells a flow
 * nothing of a route its union lacks, and one the user left for would go
 * unnoticed while the page still draws its exit.
 */
export const YieldFlowRoute = Route.union({ ...yieldRoutes, ...borrowRoutes });
export type YieldFlowRoute = typeof YieldFlowRoute.Type;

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

const flow = defineTransactionFlow({
  name: "yield-flow",
  routes: YieldFlowRoute,
  stages: [
    {
      base: "Earn",
      review: "EarnReview",
      steps: "EarnSteps",
      complete: "EarnComplete",
      finish: "Earn",
    },
    {
      base: "PositionDetails",
      review: "PositionStakeReview",
      steps: "PositionStakeSteps",
      complete: "PositionStakeComplete",
      finish: "PositionDetails",
    },
    {
      base: "PositionDetails",
      review: "PositionExitReview",
      steps: "PositionExitSteps",
      complete: "PositionExitComplete",
      finish: "PositionDetails",
    },
    {
      base: "PositionDetails",
      review: "PositionManageReview",
      steps: "PositionManageSteps",
      complete: "PositionManageComplete",
      finish: "PositionDetails",
    },
    // An action's details are its continuation's Review.
    {
      base: "ActivityAction",
      review: "ActivityAction",
      steps: "ActivityActionSteps",
      complete: "ActivityActionComplete",
      finish: "Activity",
    },
  ],
  intake: FlowIntake,
  source: ExecutionSourceSchema,
  ownerOf: flowOwner,
  sameAction: sameFlowAction,
  finished: isYieldTransactionWorkflowFinished,
});

/** The action a continuation continues; null for any other flow. */
const continuedActionOf = (route: YieldFlowRoute) =>
  "actionId" in route.params ? route.params.actionId : null;

const WalletRequestStatus = Schema.Literals(["Unanswered", "Sent", "Unsent"]);

const YieldFlowModel = Schema.Struct({
  ...flow.fields,
  /** What Review read about the handed-off action. */
  subject: Schema.NullOr(ExecutionSubjectSchema),
  /** What Review says beside Confirm, for the flow's status region. */
  reviewStatus: Schema.Array(ReviewStatusKey),
  /** A confidential Handoff is being planned: Confirm is refused meanwhile. */
  planning: Schema.Boolean,
  /** What became of the account's latest requests to a Raw External Provider. */
  walletRequest: Schema.NullOr(WalletRequestStatus),
});

export const YieldFlowMessage = UiSchema.TaggedEnum({
  ...flow.messages,
  ConfirmedReview: {
    action: Schema.NullOr(Schema.toType(YieldAction)),
    previewedAt: Schema.NullOr(Schema.DateTimeUtc),
    preparation: Schema.NullOr(ConfidentialPreparationSchema),
    subject: ExecutionSubjectSchema,
  },
  PlannedHandoff: { source: ExecutionSourceSchema },
  ChangedWalletRequest: { status: WalletRequestStatus },
  ChangedReviewStatus: { status: Schema.Array(ReviewStatusKey) },
  /** Activity read the action on its details again, or its wait ran out. */
  ChangedContinuation: {},
  PressedContinue: {},
  PressedContinuationTerms: {},
});
type YieldFlowMessage = typeof YieldFlowMessage.Type;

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

const hostOf = ({ owner, continuation = null }: YieldFlowProps) => ({
  owner,
  intakeOf: (route: YieldFlowRoute) => reviewIntakeOf(route, continuation),
});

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

/** A page under the flow's header, where the page around it gives a trail. */
const underHeader = <M, R>(
  h: Html.H<M>,
  header: View.Input<M>,
  page: View.Content<M, R>
): View.Content<M, R> =>
  header ? Stack(h, { gap: 24, grow: true }).children(header, page) : page;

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
      const { model, commands } = flow.open($.props.route, hostOf($.props));
      return $.set({
        ...model,
        subject: null,
        reviewStatus: [],
        planning: false,
        walletRequest: null,
      }).run(...commands);
    },
    onPropsChange: ({ continuation }, previous) =>
      continuation === previous.continuation
        ? undefined
        : YieldFlowMessage.ChangedContinuation(),
    update: ($, message) => {
      switch (message._tag) {
        case "ChangedRoute": {
          // A different action replaces the entire pane. Its route must not
          // advance the outgoing action's Session or animate a second exit,
          // but the Execution ends as on any other way out.
          if (
            $.props.placement === "pane" &&
            flow.pageOf(message.route) !== null &&
            continuedActionOf(message.route) !==
              continuedActionOf($.model.shown)
          ) {
            return $.evolve({ handoff: null });
          }
          // The next Review says its own status, not the one left here.
          const next =
            flow.pageOf(message.route) === "Review"
              ? $
              : $.evolve({ reviewStatus: [] });
          // A changed intake cannot use the plan for the previous Review.
          return $.model.planning
            ? flow.update(
                next
                  .evolve({ planning: false })
                  .run(Command.interrupt(PlanConfidentialHandoff)),
                hostOf($.props),
                message
              )
            : flow.update(next, hostOf($.props), message);
        }
        case "ChangedReviewStatus":
          return $.evolve({ reviewStatus: message.status });
        case "ConfirmedReview": {
          const { action, preparation, previewedAt, subject } = message;
          const { owner } = $.props;
          if (
            $.model.handoff !== null ||
            $.model.planning ||
            $.model.walletRequest === "Unanswered" ||
            owner === null ||
            !flow.owns(owner, $.model)
          )
            return $.model;
          if (preparation !== null) {
            // A confidential vault's Steps list every step at once: planned now.
            return $.evolve({ subject, planning: true }).run(
              PlanConfidentialHandoff.make({
                preparation,
                prepared: action,
                owner,
              }).pipe(
                Command.map((source) =>
                  YieldFlowMessage.PlannedHandoff({ source })
                )
              )
            );
          }
          // Only a confidential vault's Steps prepare an action Review had not.
          return action === null
            ? $.model
            : flow.handOff($.evolve({ subject }), owner, {
                _tag: "Action",
                action,
                previewedAt,
              });
        }
        case "ChangedWalletRequest": {
          const { handoff, walletRequest } = $.model;
          const next = $.evolve({ walletRequest: message.status });
          // The user left its Steps, came to this Review, and only then let the
          // wallet send it. Confirm would now ask for a second transaction,
          // which they may think is the same one, so the flow ends.
          return handoff === null &&
            walletRequest === "Unanswered" &&
            message.status === "Sent"
            ? flow.leave(next)
            : next;
        }
        case "PlannedHandoff":
          return flow.handOff(
            $.evolve({ planning: false }),
            $.props.owner,
            message.source
          );
        // An action's details follow it as Activity shows it now, until it is
        // handed off.
        case "ChangedContinuation": {
          const { handoff, route } = $.model;
          return handoff === null && route._tag === "ActivityAction"
            ? $.evolve({ intake: hostOf($.props).intakeOf(route) })
            : $.model;
        }
        // A continuation hands off the action itself: nothing is previewed.
        // Only an action that pays its owner, and whose steps the wallet can
        // sign, reaches signing.
        case "PressedContinue": {
          const { intake } = $.model;
          if (intake?._tag !== "Continue" || $.model.handoff !== null) {
            return $.model;
          }
          const { action, yieldDto, validators, owner } = intake.intake;
          if (
            otherReceiver(action, owner) !== null ||
            !yieldActionSupport($.reads.wallet.connection).continuation(action)
          ) {
            return $.model;
          }
          return flow.handOff(
            $.evolve({
              subject: {
                yieldDto,
                validators,
                provider: null,
                prices: null,
                campaign: null,
              },
            }),
            $.props.owner,
            { _tag: "Action", action, previewedAt: null }
          );
        }
        case "PressedContinuationTerms":
          return $.run(trackEvent("Terms clicked"));
        default:
          return flow.update($, hostOf($.props), message);
      }
    },
    subscriptions: ({ model, props }) => {
      const { subject, intake } = model;
      const { owner } = props;
      const page = flow.pageOf(model.route);
      return [
        // A continuation asks for the same transaction again, which joins it.
        owner !== null &&
          intake !== null &&
          intake._tag !== "Continue" &&
          (page === "Review" || page === "Steps") &&
          Subscription.make(
            "wallet-request",
            [owner.address, owner.network],
            () =>
              Stream.unwrap(
                Effect.map(TransactionExecutions, (executions) =>
                  executions.walletRequest(owner)
                )
              ).pipe(
                Stream.map((status) =>
                  YieldFlowMessage.ChangedWalletRequest({ status })
                )
              )
          ),
        ...flow.subscriptions(
          model,
          owner,
          subject === null
            ? null
            : (intake, source, owner) =>
                workflowInputOf({
                  flow: intake,
                  source,
                  owner,
                  subject,
                })
        ),
        page === "Steps" &&
          intake !== null &&
          trackPage(trackedPages.Steps[trackedTag(intake)]),
      ];
    },
    view: (h, model) => {
      const { instance, wallet } = h.reads;
      const { configuration, translator } = instance;
      const { t } = translator;
      const { owner } = h.props;
      const pane = h.props.placement === "pane";
      const { subject } = model;
      return flow.page(h, model, {
        owner,
        stepsTestId: "yield-steps",
        trail: h.props.trail ?? null,
        translator,
        wallet: wallet.connection,
        review: (header) => {
          const { intake } = model;
          // A mismatched link is being replaced. Never paint that wallet's
          // submitted amount or start its preview while navigation catches up.
          if (intake === null || owner === null || !flow.owns(owner, model)) {
            return {
              content:
                pane && model.shown._tag === "ActivityAction"
                  ? ReceiptPane(h, { receipt: h.slots.receipt })
                  : PageContainer(h),
              status: "",
            };
          }
          // A continuation's Review is the action's receipt, which Activity
          // draws: the flow adds its call to continue under it, or why the
          // wallet can't.
          if (intake._tag === "Continue") {
            const { connection } = wallet;
            const label = t("activity.review.continue");
            const actions = yieldActionSupport(connection).continuation(
              intake.intake.action
            )
              ? Stack(h, { gap: 12 }).children(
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
                )
              : Notice(h, {
                  tone: "neutral",
                  body: t("activity.details.continuation_wallet_unsupported", {
                    wallet: connection.connector?.name,
                  }),
                });
            return {
              content: pane
                ? ReceiptPane(h, { receipt: h.slots.receipt, actions })
                : actions,
              status: "",
            };
          }
          return {
            content: underHeader(
              h,
              header,
              ReviewPage(h, {
                key: YieldFlowRoute.print(model.shown),
                props: {
                  flow: intake,
                  owner,
                  closed:
                    intake._tag === "Enter" &&
                    hostClosesYield(
                      configuration.externalProviders,
                      intake.intake.request.yieldId
                    ),
                  walletUnanswered: model.walletRequest === "Unanswered",
                },
                onEmit: {
                  Confirmed: ({ action, preparation, previewedAt, subject }) =>
                    YieldFlowMessage.ConfirmedReview({
                      action,
                      previewedAt,
                      preparation,
                      subject,
                    }),
                  ChangedStatus: ({ status }) =>
                    YieldFlowMessage.ChangedReviewStatus({ status }),
                },
              })
            ),
            status: model.reviewStatus.map((key) => t(key)).join(" "),
          };
        },
        steps: ({ intake, source, state, session, leave }) => {
          if (subject === null)
            return { content: PageContainer(h), status: "" };
          const steps = getYieldTransactionStepsView(state, {
            plannedStepTypes: plannedStepsOf(source),
            yieldId: subject.yieldDto.id,
          });
          const presentation = { t, locale: translator.language };
          const acceptsExternalRequest =
            state.current?.acceptsExternalRequest === true;
          // Its wallet answered: nothing waits there, or in Activity.
          const requestAnswered =
            acceptsExternalRequest &&
            canTrackExternalRequests(configuration.externalProviders) &&
            !awaitsWallet(state);
          return transactionFlowStepsPage(h, {
            ...session,
            translator,
            title: t(
              state.phase === "awaiting"
                ? "steps.transaction_status"
                : "steps.title"
            ),
            notice:
              state.phase === "awaiting" ||
              hasExecutionEnded(state) ||
              requestAnswered
                ? null
                : PendingApprovalsNotice(h, {
                    translator,
                    configuration,
                    acceptsExternalRequest,
                  }),
            rows: stepsRows(t, steps),
            numbered: steps.numbered,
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
              source,
              hideGasFee: configuration.hideGasFee,
            }),
            leave: {
              ...leave,
              resumable: steps.resumable,
              wrappedToken: wrappedTokenOf(state, subject.yieldDto),
            },
          });
        },
        complete: ({ header, intake, state, owner }) => {
          if (subject === null)
            return { content: PageContainer(h), status: "" };
          const page = CompletePage(h, {
            key: "complete",
            props: {
              flow: intake,
              subject,
              state,
              completedAt: model.completedAt,
              position:
                "balanceId" in model.shown.params
                  ? model.shown.params.balanceId
                  : null,
              owner,
            },
            onEmit: {
              Done: () => YieldFlowMessage.FinishedFlow({}),
              ViewPosition: ({ balanceId }) =>
                YieldFlowMessage.FinishedFlow({
                  open: YieldFlowRoute.PositionDetails({
                    params: { integrationId: subject.yieldDto.id, balanceId },
                  }),
                }),
            },
          });
          return {
            content: underHeader(h, header, page),
            status: completeTitle({
              flow: intake,
              subject,
              t,
              locale: translator.language,
            }),
          };
        },
      });
    },
  })
);

/** The Yield Transaction Flow, with its Review's, Steps' and Complete's Commands. */
export const YieldFlow = Component.provide(YieldFlowNoDeps, [
  PreviewYieldAction.layer,
  ...reviewPageLayers,
  PlanReviewConversion.layer,
  PlanConfidentialHandoff.layer,
  OpenLedgerLiveEarn.layer,
  ReportDone.layer,
  RefreshPositions.layer,
]);
