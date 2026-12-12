/**
 * The Borrow Transaction Flow (spec §5): one component under one key across
 * a flow's Review, Steps and Complete, drawn by the page the flow began on
 * (the Borrow entry, a market position) in its primary column. Its Model is
 * the Flow Session; Review's intake comes from Review's search, Steps and
 * Complete carry no route data. Confirming creates the action once and hands
 * it to Steps, whose Execution is a Subscription keyed by the Handoff; a
 * refused creation shows the API's reason on Review. Leaving a leave-guarded
 * Execution asks first (Leave Confirmation, `Router.blocked`).
 */
import { Effect, Option, Schema, Stream } from "effect";
import {
  Command,
  Component,
  Route,
  Router,
  Subscription,
  UiSchema,
} from "effect/ui";
import { Html } from "effect/ui/html";

import { ActionCommand } from "../../../domain/borrow/action-command.ts";
import {
  Action,
  isTerminalBorrowActionStatus,
} from "../../../domain/borrow/action.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeKey,
  WalletScopeKeySchema,
} from "../../../domain/wallet/wallet-scope.ts";
import {
  BorrowOperations,
  getApiRejectionReason,
} from "../../../services/api/operations.ts";
import { borrowRoutes } from "../../../services/navigation/routes.ts";
import { TransactionExecutions } from "../../../services/transaction-workflow/transaction-executions.ts";
import {
  BorrowTransactionWorkflowInput,
  isTransactionWorkflowLeaveGuarded,
  type TransactionWorkflowState,
} from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { isHostExternalProvider } from "../../../services/wallet/external-provider-connector-id.ts";
import type { NormalizedWalletState } from "../../../services/wallet/wallet-state.ts";
import {
  formatTokenAmount,
  formatUsd,
} from "../../../shared/lib/number-format.ts";
import {
  ErrorState,
  InlineIcon,
  Notice,
  PageHeader,
  PaneTransition,
  Spinner,
  Stack,
  Text,
} from "../../../ui/index.ts";
import { trackEvent, trackPage } from "../../tracking/views.ts";
import {
  arriveAt,
  confirmHandoff,
  endExecution,
  type FlowPage,
  Handoff,
  heldLeave,
  isLeaveGuarded,
  releaseBlockedHandoff,
  reportWorkflow,
  startFlowSession,
} from "../../transaction-flow/index.ts";
import { TransactionFlowStepsPage } from "../../transaction-flow/views.ts";
import { getInFlightTransactionStepId } from "../../transaction-steps/index.ts";
import { slowStepSubscription } from "../../transaction-steps/views.ts";
import { WalletKey } from "../../wallet/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { PageContainer } from "../../widget-shell/views.ts";
import { getBorrowFlowHeadline } from "../model/completion.ts";
import { ActionCreation } from "../model/confirmation.ts";
import { projectBorrowExecution } from "../model/execution.ts";
import {
  getBorrowReviewRiskBlock,
  getBorrowTransactionFlowTitle,
  projectBorrowTransactionFlowSummary,
} from "../model/review.ts";
import { BorrowFlowIntake, intakeOwner } from "../model/session.ts";
import { BorrowCompletePage, RefreshSettledPosition } from "./complete-page.ts";
import { BorrowReviewPage, borrowFlowDestination } from "./review-page.ts";
import { WorkflowStateSchema } from "./schemas.ts";

/**
 * The routes of the Borrow flows, and the pages they begin on: the Borrow
 * entry, and a market position, where its flows finish.
 */
export const BorrowFlowRoute = Route.union({
  Borrow: borrowRoutes.Borrow,
  BorrowReview: borrowRoutes.BorrowReview,
  BorrowSteps: borrowRoutes.BorrowSteps,
  BorrowComplete: borrowRoutes.BorrowComplete,
  BorrowPosition: borrowRoutes.BorrowPosition,
  BorrowPositionReview: borrowRoutes.BorrowPositionReview,
  BorrowPositionSteps: borrowRoutes.BorrowPositionSteps,
  BorrowPositionComplete: borrowRoutes.BorrowPositionComplete,
});
export type BorrowFlowRoute = typeof BorrowFlowRoute.Type;

/** Which page of its flow a route shows. */
const borrowFlowPageOf = (route: BorrowFlowRoute): FlowPage => {
  switch (route._tag) {
    case "BorrowReview":
    case "BorrowPositionReview":
      return "Review";
    case "BorrowSteps":
    case "BorrowPositionSteps":
      return "Steps";
    case "BorrowComplete":
    case "BorrowPositionComplete":
      return "Complete";
    case "Borrow":
    case "BorrowPosition":
      return "Outside";
  }
};

/** The intake a Review route carries; null on any other route or without one. */
const reviewIntakeOf = (route: BorrowFlowRoute): BorrowFlowIntake | null => {
  switch (route._tag) {
    case "BorrowReview": {
      const { intake } = route.search;
      return intake === undefined
        ? null
        : {
            review: intake.review,
            entry: { _tag: "BorrowEntry", details: intake.details },
          };
    }
    case "BorrowPositionReview": {
      const { intake } = route.search;
      return intake === undefined
        ? null
        : {
            review: intake,
            entry: {
              _tag: "MarketPosition",
              marketId: route.params.marketId,
            },
          };
    }
    default:
      return null;
  }
};

/** The Steps of the flow a Review route starts; null on any other route. */
const stepsOf = (route: BorrowFlowRoute): BorrowFlowRoute | null => {
  switch (route._tag) {
    case "BorrowReview":
      return BorrowFlowRoute.BorrowSteps();
    case "BorrowPositionReview":
      return BorrowFlowRoute.BorrowPositionSteps({ params: route.params });
    default:
      return null;
  }
};

/** The Complete of the flow a Steps route runs; null on any other route. */
const completeOf = (route: BorrowFlowRoute): BorrowFlowRoute | null => {
  switch (route._tag) {
    case "BorrowSteps":
      return BorrowFlowRoute.BorrowComplete();
    case "BorrowPositionSteps":
      return BorrowFlowRoute.BorrowPositionComplete({ params: route.params });
    default:
      return null;
  }
};

/** The page a flow began on, where it leaves for and finishes. */
const baseOf = (route: BorrowFlowRoute): BorrowFlowRoute =>
  "marketId" in route.params
    ? BorrowFlowRoute.BorrowPosition({ params: route.params })
    : BorrowFlowRoute.Borrow();

/** The tab a flow's breadcrumb starts from: Borrow, or Manage for a position. */
const trailOf = (route: BorrowFlowRoute) =>
  "marketId" in route.params ? "tabs.manage" : "tabs.borrow";

const pageTitleKeys = {
  Review: "transaction_steps.page_title.review",
  Steps: "transaction_steps.page_title.steps",
  Complete: "transaction_steps.page_title.complete",
} as const;

const BorrowFlowModel = Schema.Struct({
  route: BorrowFlowRoute,
  /** The Flow Session: the intake, the Handoff, the next Handoff's id, the workflow's state. */
  intake: Schema.NullOr(BorrowFlowIntake),
  handoff: Schema.NullOr(Handoff(Schema.toType(Action))),
  nextHandoff: Schema.Number,
  state: Schema.NullOr(WorkflowStateSchema),
  /** A different collateral can open another Review before creation returns. */
  reviewId: Schema.Number,
  /** Review's action is being created: a second confirmation waits. */
  confirming: Schema.Boolean,
  /** Why the last confirmation failed, as Review explains it. */
  failure: Schema.NullOr(
    Schema.Union([ActionCreation.cases.Rejected, ActionCreation.cases.Failed])
  ),
  /** Review's gas fee explanation is open. */
  gasTipOpen: Schema.Boolean,
  /** The Execution could not start. */
  failed: Schema.Boolean,
  /** The step sent to the network for longer than usual. */
  slowStep: Schema.NullOr(Schema.String),
  /** A navigation the Leave Confirmation asks about. */
  leaving: Schema.NullOr(Router.Attempt),
});
type BorrowFlowModel = typeof BorrowFlowModel.Type;

export const BorrowFlowMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: BorrowFlowRoute },
  PressedConfirm: {},
  CreatedAction: { reviewId: Schema.Number, creation: ActionCreation },
  NavigatedToSteps: { outcome: Router.Outcome },
  ChangedWorkflow: { state: WorkflowStateSchema },
  FailedExecution: {},
  WentSlow: { stepId: Schema.String },
  PressedRetry: {},
  PressedBack: {},
  PressedExit: {},
  RequestedLeave: { attempt: Router.Attempt },
  ConfirmedLeave: {},
  CancelledLeave: {},
  PressedLeaveUnavailable: {},
  FinishedFlow: {},
  ViewedPosition: {},
  PressedTerms: {},
  ToggledGasTip: { open: Schema.Boolean },
});
type BorrowFlowMessage = typeof BorrowFlowMessage.Type;

/**
 * Creates the reviewed action with the Borrow API. A refusal the API
 * explained keeps its reason; an action that ended at once, or any other
 * failure, is a plain failure.
 */
export class CreateBorrowAction extends Command.Service<CreateBorrowAction>()(
  "@stakekit/widget/features/borrow-transaction-flow/CreateBorrowAction",
  {
    args: { command: Schema.toType(ActionCommand) },
    success: ActionCreation,
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      BorrowOperations,
      (operations) =>
        ({ command }) =>
          operations.executeAction(command).pipe(
            Effect.map((action): ActionCreation =>
              isTerminalBorrowActionStatus(action.status)
                ? ActionCreation.cases.Failed.make({})
                : ActionCreation.cases.Created.make({ action })
            ),
            Effect.catch((cause) =>
              Effect.succeed(
                Option.match(
                  cause._tag === "ApiRequestError"
                    ? getApiRejectionReason(cause.failure)
                    : Option.none(),
                  {
                    onNone: (): ActionCreation =>
                      ActionCreation.cases.Failed.make({}),
                    onSome: (reason): ActionCreation =>
                      ActionCreation.cases.Rejected.make({ reason }),
                  }
                )
              )
            )
          )
    )
  );
}

/** Retries the failed step of the running Execution. */
export class RetryBorrowExecution extends Command.Service<RetryBorrowExecution>()(
  "@stakekit/widget/features/borrow-transaction-flow/RetryBorrowExecution",
  { args: { id: Schema.String } }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      TransactionExecutions,
      (executions) =>
        ({ id }) =>
          executions.retry(id)
    )
  );
}

/**
 * Leaves the flow for the page it began on, back through the entries it
 * pushed (`depth`: Review, then Steps), so Back from there never returns to
 * the flow. A flow with fewer entries behind it replaces its own with
 * `base`.
 */
export class LeaveBorrowFlow extends Command.Service<LeaveBorrowFlow>()(
  "@stakekit/widget/features/borrow-transaction-flow/LeaveBorrowFlow",
  {
    args: { base: BorrowFlowRoute, depth: Schema.Number },
    success: Router.Outcome,
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(Router.Router, (router) => ({ base, depth }) => {
      const { index } = router.location();
      return index >= depth
        ? router.retry({ _tag: "Go", index: index - depth })
        : router.replace(base);
    })
  );
}

/** Replaces the flow's entry with `route`: where it finishes or what it opens. */
const replaceWith = (route: BorrowFlowRoute) =>
  Router.replace(BorrowFlowRoute, route).pipe(Command.asNoop);

/** Whether the connected wallet owns the Session's intake. */
const ownsSession = (owner: WalletScopeKey | null, model: BorrowFlowModel) =>
  model.intake === null ||
  (owner !== null && sameWalletScopeOwner(owner, intakeOwner(model.intake)));

/** The Execution's id with the Transaction Workflow: its Handoff's, in this flow. */
const executionId = (handoff: number) => `borrow-flow:${handoff}`;

const isFinished = (state: TransactionWorkflowState) =>
  state._tag === "Completed";

/**
 * Arriving at `route`: the same rules run at mount (from props) and on
 * every route change (from the Router).
 */
const arrive = (
  model: BorrowFlowModel,
  route: BorrowFlowRoute,
  owner: WalletScopeKey | null
) => {
  const page = borrowFlowPageOf(route);
  const { session, leave } = arriveAt(
    model,
    page,
    reviewIntakeOf(route),
    isFinished
  );
  const next: BorrowFlowModel = {
    ...model,
    ...session,
    route,
    slowStep: null,
    leaving: null,
    reviewId: model.reviewId + 1,
    confirming: false,
    ...(page === "Review"
      ? { failure: null, failed: false, gasTipOpen: false }
      : {}),
  };
  return { model: next, leave: leave || !ownsSession(owner, next) };
};

/** The wallet a signature is asked of: its name and logo, once known. */
const signingWallet = (connection: NormalizedWalletState) => {
  const { connector } = connection;
  if (connector === null || isHostExternalProvider(connector)) return null;
  const icon = connector.icon;
  return {
    name: connector.name,
    logo: typeof icon === "string" ? icon : undefined,
  };
};

/** The flow page's breadcrumb, from the tab it sits under, and its back button. */
const flowHeader = (
  h: Html.H<BorrowFlowMessage>,
  { t }: Translator,
  route: BorrowFlowRoute,
  page: keyof typeof pageTitleKeys,
  back: BorrowFlowMessage
) =>
  PageHeader(h, {
    parent: t(trailOf(route)),
    title: t(pageTitleKeys[page]),
    back: {
      label: t("shared.back"),
      onPress: back,
      testId: "transaction-flow-back",
    },
  });

export const BorrowFlowNoDeps = Html.component({
  name: "BorrowFlow",
  props: Schema.Struct({
    route: BorrowFlowRoute,
    /** The connected wallet's scope; a flow it does not own leaves. */
    owner: Schema.NullOr(WalletScopeKeySchema),
  }),
  model: BorrowFlowModel,
  message: BorrowFlowMessage,
  reads: { instance: WidgetInstanceKey, wallet: WalletKey },
}).make({
  init: ($) => {
    const { model, leave } = arrive(
      {
        route: $.props.route,
        ...startFlowSession(null),
        reviewId: 0,
        confirming: false,
        failure: null,
        gasTipOpen: false,
        failed: false,
        slowStep: null,
        leaving: null,
      },
      $.props.route,
      $.props.owner
    );
    // Mounted without a Session to show (Back or Forward into an ended
    // flow, a link): nothing to show, so it leaves for where it began.
    return leave
      ? $.set(model).run(replaceWith(baseOf($.props.route)))
      : $.set(model);
  },
  update: ($, message) => {
    const { model } = $;
    switch (message._tag) {
      case "ChangedRoute": {
        const arrived = arrive(model, message.route, $.props.owner);
        return arrived.leave
          ? $.set(arrived.model).run(replaceWith(baseOf(message.route)))
          : $.set(arrived.model);
      }
      case "PressedConfirm":
        // One action at a time, and none past the Risk Gate's block or while
        // the Session holds a Handoff.
        return model.intake === null ||
          !ownsSession($.props.owner, model) ||
          model.confirming ||
          model.handoff !== null ||
          getBorrowReviewRiskBlock(model.intake.review) !== null
          ? model
          : $.evolve({ confirming: true, failure: null }).run(
              CreateBorrowAction.make({
                command: model.intake.review.command,
              }).pipe(
                Command.map((creation) =>
                  BorrowFlowMessage.CreatedAction({
                    reviewId: model.reviewId,
                    creation,
                  })
                )
              )
            );
      case "CreatedAction": {
        if (
          message.reviewId !== model.reviewId ||
          !ownsSession($.props.owner, model)
        )
          return model;
        const { creation } = message;
        if (creation._tag !== "Created") {
          return $.evolve({ confirming: false, failure: creation });
        }
        const steps = stepsOf(model.route);
        const session =
          steps === null
            ? null
            : confirmHandoff<
                BorrowFlowIntake,
                typeof creation.action,
                TransactionWorkflowState
              >(model, creation.action);
        if (steps === null || session === null) {
          return $.evolve({ confirming: false });
        }
        return $.set({ ...model, ...session, confirming: false }).run(
          Router.push(BorrowFlowRoute, steps).pipe(
            Command.map((outcome) =>
              BorrowFlowMessage.NavigatedToSteps({ outcome })
            )
          )
        );
      }
      // Steps never opened: release the Handoff so confirming again hands off.
      case "NavigatedToSteps":
        return $.set({
          ...model,
          ...releaseBlockedHandoff(model, message.outcome),
        });
      case "ChangedWorkflow": {
        const { session, complete } = reportWorkflow(
          model,
          message.state,
          isFinished
        );
        const next = $.set({
          ...model,
          ...session,
          leaving: heldLeave(
            session,
            model.leaving,
            isTransactionWorkflowLeaveGuarded
          ),
        });
        const completeRoute = completeOf(model.route);
        // Completion replaces Steps with Complete, on the same Execution.
        return complete && completeRoute !== null
          ? next.run(replaceWith(completeRoute))
          : next;
      }
      case "FailedExecution":
        return $.evolve({ failed: true });
      case "WentSlow":
        return $.evolve({ slowStep: message.stepId });
      case "PressedRetry":
        return model.handoff === null
          ? model
          : $.run(
              RetryBorrowExecution.make({
                id: executionId(model.handoff.id),
              }).pipe(Command.asNoop)
            );
      // Review's back returns to where the flow began.
      case "PressedBack":
        return $.run(Router.Back.make().pipe(Command.asNoop));
      // Cancel, Leave and Steps' back all leave for where the flow began,
      // past its Review; a leave-guarded Execution asks first.
      case "PressedExit":
        return $.run(
          LeaveBorrowFlow.make({ base: baseOf(model.route), depth: 2 }).pipe(
            Command.asNoop
          )
        );
      case "RequestedLeave":
        // A wallet that no longer owns the flow leaves it without asking.
        return ownsSession($.props.owner, model)
          ? $.evolve({ leaving: message.attempt })
          : $.set({ ...model, ...endExecution(model), leaving: null }).run(
              Router.Retry.make({ attempt: message.attempt }).pipe(
                Command.asNoop
              )
            );
      // Drop the block and Execution before retrying navigation. Keep the
      // last Steps figures on screen while the pane leaves.
      case "ConfirmedLeave":
        return model.leaving === null
          ? model
          : $.evolve({ handoff: null, leaving: null }).run(
              Router.Retry.make({ attempt: model.leaving }).pipe(Command.asNoop)
            );
      case "CancelledLeave":
        return $.evolve({ leaving: null });
      case "PressedLeaveUnavailable":
      case "FinishedFlow":
        // A position's flow ends on its page, which returns to the positions
        // list once the position is closed; a new borrow where it began.
        return $.run(replaceWith(baseOf(model.route)));
      case "ViewedPosition":
        return model.intake === null
          ? model
          : $.run(
              replaceWith(
                BorrowFlowRoute.BorrowPosition({
                  params: {
                    marketId: model.intake.review.command.args.marketId,
                  },
                })
              )
            );
      case "PressedTerms":
        return $.run(trackEvent("Terms clicked"));
      case "ToggledGasTip":
        return $.evolve({ gasTipOpen: message.open });
    }
  },
  subscriptions: ({ model, props }) => {
    const { handoff, intake, state } = model;
    const page = borrowFlowPageOf(model.route);
    const running =
      handoff?._tag === "Running" &&
      !model.failed &&
      intake !== null &&
      props.owner !== null
        ? { handoff, owner: props.owner }
        : null;
    const rows =
      state === null || intake === null
        ? []
        : projectBorrowExecution(state, intake.review.summary.action).steps.map(
            (step) => ({
              done: step.done,
              id: step.id,
              phases: step.progress.phases,
            })
          );
    return [
      Router.subscription(BorrowFlowRoute, model.route, (route) =>
        BorrowFlowMessage.ChangedRoute({ route })
      ),
      // The Execution: present while the Handoff runs, keyed by it.
      running !== null &&
        Subscription.make("execution", executionId(running.handoff.id), (id) =>
          Stream.unwrap(
            Effect.map(TransactionExecutions, (executions) =>
              executions.run(
                id,
                new BorrowTransactionWorkflowInput({
                  action: running.handoff.source,
                  walletScope: running.owner,
                })
              )
            )
          ).pipe(
            Stream.map((workflowState) =>
              BorrowFlowMessage.ChangedWorkflow({ state: workflowState })
            ),
            Stream.catch(() => Stream.make(BorrowFlowMessage.FailedExecution()))
          )
        ),
      isLeaveGuarded(model, isTransactionWorkflowLeaveGuarded) &&
        Router.blocked("execution", (attempt) =>
          BorrowFlowMessage.RequestedLeave({ attempt })
        ),
      page === "Steps" &&
        slowStepSubscription(getInFlightTransactionStepId(rows), (stepId) =>
          BorrowFlowMessage.WentSlow({ stepId })
        ),
      page === "Review" && trackPage("Borrow review"),
      page === "Steps" && trackPage("Borrow steps"),
    ];
  },
  view: (h, model) => {
    const { instance, wallet } = h.reads;
    const { configuration, translator } = instance;
    const { t, language: locale } = translator;
    const { intake, state } = model;
    // The Router sees Back before the parent finishes the flow's exit.
    // Keep drawing its last stage; Outside isn't a second navigation.
    const route =
      borrowFlowPageOf(model.route) === "Outside" ? h.props.route : model.route;
    const page = borrowFlowPageOf(route);
    const starting = () =>
      PageContainer(h, { testId: "borrow-steps" }).children(
        Stack(h, { align: "center", justify: "center", grow: true }).children(
          Spinner(h, { size: "lg", label: t("transaction_steps.starting") })
        )
      );
    const stage = () => {
      switch (page) {
        case "Outside":
          return PageContainer(h);
        case "Review":
          return intake === null || !ownsSession(h.props.owner, model)
            ? PageContainer(h)
            : BorrowReviewPage(h, {
                translator,
                hideGasFee: configuration.hideGasFee,
                review: intake.review,
                header: flowHeader(
                  h,
                  translator,
                  route,
                  "Review",
                  BorrowFlowMessage.PressedBack()
                ),
                confirming: model.confirming || model.handoff !== null,
                failure: model.failure,
                gasTipOpen: model.gasTipOpen,
                onGasTip: (open) => BorrowFlowMessage.ToggledGasTip({ open }),
                onConfirm: BorrowFlowMessage.PressedConfirm(),
                onTerms: BorrowFlowMessage.PressedTerms(),
              });
        case "Complete":
          if (intake === null || state === null || h.props.owner === null) {
            return starting();
          }
          return PageContainer(h).children(
            flowHeader(
              h,
              translator,
              route,
              "Complete",
              BorrowFlowMessage.FinishedFlow()
            ),
            BorrowCompletePage(h, {
              key: "complete",
              props: { intake, state, owner: h.props.owner },
              onEmit: {
                Done: () => BorrowFlowMessage.FinishedFlow(),
                ViewPosition: () => BorrowFlowMessage.ViewedPosition(),
              },
            })
          );
        case "Steps": {
          if (model.failed) {
            return PageContainer(h, { testId: "borrow-steps" }).children(
              ErrorState(h, {
                title: t("transaction_steps.execution_unavailable.title"),
                body: t("transaction_steps.execution_unavailable.description"),
                action: {
                  label: t("shared.continue"),
                  onPress: BorrowFlowMessage.PressedLeaveUnavailable(),
                },
                fill: true,
              })
            );
          }
          if (intake === null || state === null) return starting();
          const { review } = intake;
          const { summary } = review;
          const execution = projectBorrowExecution(state, summary.action);
          const projected = projectBorrowTransactionFlowSummary(summary);
          const headline = getBorrowFlowHeadline(summary, projected);
          const title = getBorrowTransactionFlowTitle(summary);
          // A borrow that stopped after its collateral went in says so, and
          // what the user can do about it; what failed shows on its step.
          const partialOutcome =
            projected.collateral === null
              ? t("borrow.execution_page.partial_supplied_without_amount")
              : t("borrow.execution_page.partial_supplied", {
                  amount: `${formatTokenAmount(projected.collateral.amount, locale, "down")} ${projected.collateral.symbol}`,
                });
          return TransactionFlowStepsPage(h, {
            translator,
            testId: "borrow-steps",
            retryTestId: "borrow-steps-retry",
            header: flowHeader(
              h,
              translator,
              route,
              "Steps",
              BorrowFlowMessage.PressedExit()
            ),
            title: t(title.key, { symbol: title.symbol }),
            caption: borrowFlowDestination(review),
            notice:
              execution.collateralSupplied &&
              Notice(h, { tone: "warning", body: partialOutcome }),
            status:
              execution.phase === "advancing" &&
              execution.isRunning &&
              Text(h, { tone: "muted" }).children(
                InlineIcon(h, { variant: "body", gap: 8 }).children(Spinner(h)),
                t("borrow.execution_page.preparing_next_step")
              ),
            rows: execution.steps.map((step) => ({
              done: step.done,
              explorerUrl: step.explorerUrl,
              hash: step.hash,
              id: step.id,
              phases: step.progress.phases,
              type: t(`borrow.execution_page.tx_type.${step.type}`),
            })),
            numbered: true,
            error: execution.error,
            slowStepId: model.slowStep,
            onRetry:
              execution.error === null
                ? null
                : BorrowFlowMessage.PressedRetry(),
            sent: execution.sent,
            onExit: BorrowFlowMessage.PressedExit(),
            // What Review showed, under the steps: the amount with its value,
            // and the market with who runs it.
            details: [
              ...(headline.amount === null
                ? []
                : [
                    {
                      label: t("steps.details.amount"),
                      testId: "steps-details-amount",
                      value: `${formatTokenAmount(headline.amount, locale, "down")} ${headline.symbol}`,
                      caption:
                        headline.usd === null
                          ? undefined
                          : formatUsd(headline.usd, locale),
                    },
                  ]),
              {
                caption: borrowFlowDestination(review),
                label: t("steps.details.market"),
                testId: "steps-details-market",
                value: summary.marketLabel,
              },
            ],
            wallet: signingWallet(wallet.connection),
            leave: {
              open: model.leaving !== null,
              // Borrow actions are not continued from Activity.
              resumable: false,
              onLeave: BorrowFlowMessage.ConfirmedLeave(),
              onStay: BorrowFlowMessage.CancelledLeave(),
            },
          });
        }
      }
    };
    // A switch in the details can open another collateral's Review while
    // Review is already showing. Only the action and token identify it.
    const positionReview =
      page === "Review" && intake?.entry._tag === "MarketPosition"
        ? intake.review
        : null;
    const pageKey =
      positionReview === null
        ? page
        : `Review:${positionReview.summary.action}:${positionReview.command.args.tokenAddress ?? ""}`;
    return PaneTransition(h, { pageKey, content: stage() });
  },
});

/** The Borrow Transaction Flow, with its Review's, Steps' and Complete's Commands. */
export const BorrowFlow = Component.provide(BorrowFlowNoDeps, [
  CreateBorrowAction.layer,
  RetryBorrowExecution.layer,
  LeaveBorrowFlow.layer,
  RefreshSettledPosition.layer,
]);

/**
 * What a Borrow entry's Review shows of the market it started on, for the
 * details beside the flow; null on any other route.
 */
export const borrowEntryReviewIntakeOf = (route: BorrowFlowRoute) =>
  route._tag === "BorrowReview" ? (route.search.intake ?? null) : null;
