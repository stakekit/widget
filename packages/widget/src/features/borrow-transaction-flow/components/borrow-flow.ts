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
import { Effect, Option, Schema } from "effect";
import { Command, Component, Route, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ActionCommand } from "../../../domain/borrow/action-command.ts";
import {
  Action,
  isTerminalBorrowActionStatus,
} from "../../../domain/borrow/action.ts";
import { WalletScopeKeySchema } from "../../../domain/wallet/wallet-scope.ts";
import {
  BorrowOperations,
  getApiRejectionReason,
} from "../../../services/api/operations.ts";
import { borrowRoutes } from "../../../services/navigation/routes.ts";
import { BorrowTransactionWorkflowInput } from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import {
  formatTokenAmount,
  formatUsd,
} from "../../../shared/lib/number-format.ts";
import { InlineIcon, Notice, Spinner, Text } from "../../../ui/index.ts";
import { trackEvent, trackPage } from "../../tracking/views.ts";
import {
  defineTransactionFlow,
  transactionFlowStepsPage,
} from "../../transaction-flow/views.ts";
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

const flow = defineTransactionFlow({
  name: "borrow-flow",
  routes: BorrowFlowRoute,
  stages: [
    {
      base: "Borrow",
      review: "BorrowReview",
      steps: "BorrowSteps",
      complete: "BorrowComplete",
      finish: "Borrow",
    },
    // A position's flow ends on its page, which returns to the positions
    // list once the position is closed.
    {
      base: "BorrowPosition",
      review: "BorrowPositionReview",
      steps: "BorrowPositionSteps",
      complete: "BorrowPositionComplete",
      finish: "BorrowPosition",
    },
  ],
  intake: BorrowFlowIntake,
  source: Schema.toType(Action),
  ownerOf: intakeOwner,
  finished: (state) => state.phase === "completed",
});

const BorrowFlowModel = Schema.Struct({
  ...flow.fields,
  /** Review's action is being created: a second confirmation waits. */
  confirming: Schema.Boolean,
  /** Why the last confirmation failed, as Review explains it. */
  failure: Schema.NullOr(
    Schema.Union([ActionCreation.cases.Rejected, ActionCreation.cases.Failed])
  ),
  /** Review's gas fee explanation is open. */
  gasTipOpen: Schema.Boolean,
});

export const BorrowFlowMessage = UiSchema.TaggedEnum({
  ...flow.messages,
  ChangedOwner: {},
  PressedConfirm: {},
  CreatedAction: { creation: ActionCreation },
  PressedTerms: {},
  ToggledGasTip: { open: Schema.Boolean },
});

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

/**
 * Bound to the active Review, not to its animated pane: the old pane can
 * still be visible after a collateral switch. Replacing Review or losing
 * its wallet closes the Command's scope before it can hand off an action.
 */
export const ReviewConfirmation = Component.define({
  name: "BorrowReviewConfirmation",
  props: Schema.Struct({ command: Schema.toType(ActionCommand) }),
  model: Schema.Null,
  message: ActionCreation,
  events: ActionCreation,
}).logic({
  init: ($) => $.set(null).run(CreateBorrowAction.make($.props)),
  update: ($, creation) => $.emit(creation),
});

const BorrowFlowProps = Schema.Struct({
  route: BorrowFlowRoute,
  /** The connected wallet's scope; a flow it does not own leaves. */
  owner: Schema.NullOr(WalletScopeKeySchema),
});
type BorrowFlowProps = typeof BorrowFlowProps.Type;

const hostOf = ({ owner }: BorrowFlowProps) => ({
  owner,
  intakeOf: reviewIntakeOf,
});

export const BorrowFlowNoDeps = flow.component(
  Html.component({
    name: "BorrowFlow",
    props: BorrowFlowProps,
    model: BorrowFlowModel,
    message: BorrowFlowMessage,
    reads: { instance: WidgetInstanceKey, wallet: WalletKey },
    children: ({ model, props }) => ({
      confirmation:
        model.confirming &&
        model.intake !== null &&
        flow.owns(props.owner, model) &&
        Component.child(ReviewConfirmation, {
          key: BorrowFlowRoute.print(model.route),
          props: { command: model.intake.review.command },
          onEmit: (creation) => BorrowFlowMessage.CreatedAction({ creation }),
        }),
    }),
  }).make({
    onPropsChange: ({ owner }, previous) =>
      owner !== previous.owner ? BorrowFlowMessage.ChangedOwner() : undefined,
    init: ($) => {
      const { model, commands } = flow.open($.props.route, hostOf($.props));
      return $.set({
        ...model,
        confirming: false,
        failure: null,
        gasTipOpen: false,
      }).run(...commands);
    },
    update: ($, message) => {
      const { model } = $;
      switch (message._tag) {
        case "ChangedRoute":
          return flow.update(
            $.evolve({
              confirming: false,
              ...(flow.pageOf(message.route) === "Review"
                ? { failure: null, gasTipOpen: false }
                : {}),
            }),
            hostOf($.props),
            message
          );
        case "ChangedOwner":
          return model.confirming && !flow.owns($.props.owner, model)
            ? $.evolve({ confirming: false })
            : model;
        case "PressedConfirm":
          return model.intake === null ||
            flow.pageOf(model.route) !== "Review" ||
            !flow.owns($.props.owner, model) ||
            model.confirming ||
            model.handoff !== null ||
            getBorrowReviewRiskBlock(model.intake.review) !== null
            ? model
            : $.evolve({ confirming: true, failure: null });
        case "CreatedAction": {
          if (!model.confirming || !flow.owns($.props.owner, model))
            return model;
          const { creation } = message;
          if (creation._tag !== "Created") {
            return $.evolve({ confirming: false, failure: creation });
          }
          return flow.handOff(
            $.evolve({ confirming: false }),
            $.props.owner,
            creation.action
          );
        }
        case "PressedTerms":
          return $.run(trackEvent("Terms clicked"));
        case "ToggledGasTip":
          return $.evolve({ gasTipOpen: message.open });
        default:
          return flow.update($, hostOf($.props), message);
      }
    },
    subscriptions: ({ model, props }) => {
      const page = flow.pageOf(model.route);
      return [
        ...flow.subscriptions(
          model,
          props.owner,
          (_, action, walletScope) =>
            new BorrowTransactionWorkflowInput({ action, walletScope })
        ),
        page === "Review" && trackPage("Borrow review"),
        page === "Steps" && trackPage("Borrow steps"),
      ];
    },
    view: (h, model) => {
      const { instance, wallet } = h.reads;
      const { configuration, translator } = instance;
      const { t, language: locale } = translator;
      const { intake } = model;
      // A switch in the details can open another collateral's Review while
      // Review is already showing. Only the action and token identify it.
      const positionReview =
        intake?.entry._tag === "MarketPosition" ? intake.review : null;
      return flow.page(h, model, {
        reviewKey:
          positionReview === null
            ? undefined
            : `Review:${positionReview.summary.action}:${positionReview.command.args.tokenAddress ?? ""}`,
        owner: h.props.owner,
        stepsTestId: "borrow-steps",
        trail: "marketId" in model.shown.params ? "tabs.manage" : "tabs.borrow",
        translator,
        wallet: wallet.connection,
        review: (header) =>
          intake === null || !flow.owns(h.props.owner, model)
            ? PageContainer(h)
            : BorrowReviewPage(h, {
                translator,
                hideGasFee: configuration.hideGasFee,
                review: intake.review,
                header,
                confirming: model.confirming || model.handoff !== null,
                failure: model.failure,
                gasTipOpen: model.gasTipOpen,
                onGasTip: (open) => BorrowFlowMessage.ToggledGasTip({ open }),
                onConfirm: BorrowFlowMessage.PressedConfirm(),
                onTerms: BorrowFlowMessage.PressedTerms(),
              }),
        complete: ({ header, intake, state, owner }) => ({
          content: PageContainer(h).children(
            header,
            BorrowCompletePage(h, {
              key: "complete",
              props: { intake, state, owner },
              onEmit: {
                Done: () => BorrowFlowMessage.FinishedFlow({}),
                ViewPosition: () =>
                  BorrowFlowMessage.FinishedFlow({
                    open: BorrowFlowRoute.BorrowPosition({
                      params: {
                        marketId: intake.review.command.args.marketId,
                      },
                    }),
                  }),
              },
            })
          ),
          status: t(
            `borrow.success_page.titles.${intake.review.summary.action}`,
            {
              symbol: getBorrowFlowHeadline(
                intake.review.summary,
                projectBorrowTransactionFlowSummary(
                  intake.review.summary,
                  state.borrowResult?.metadata
                )
              ).symbol,
            }
          ),
        }),
        steps: ({ intake, state, session, leave }) => {
          const { review } = intake;
          const { summary } = review;
          const { rows, collateralSupplied } = projectBorrowExecution(
            state,
            summary.action,
            t
          );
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
          return transactionFlowStepsPage(h, {
            translator,
            ...session,
            testId: "borrow-steps",
            retryTestId: "borrow-steps-retry",
            title: t(title.key, { symbol: title.symbol }),
            caption: borrowFlowDestination(review),
            notice:
              collateralSupplied &&
              Notice(h, { tone: "warning", body: partialOutcome }),
            status:
              state.phase === "advancing" &&
              state.failure === null &&
              Text(h, { tone: "muted" }).children(
                InlineIcon(h, { variant: "body", gap: 8 }).children(Spinner(h)),
                t("borrow.execution_page.preparing_next_step")
              ),
            rows,
            numbered: true,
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
            // Borrow actions are not continued from Activity.
            leave: { ...leave, resumable: false },
          });
        },
      });
    },
  })
);

/** The Borrow Transaction Flow, with its Review's, Steps' and Complete's Commands. */
export const BorrowFlow = Component.provide(BorrowFlowNoDeps, [
  CreateBorrowAction.layer,
  RefreshSettledPosition.layer,
]);

/**
 * What a Borrow entry's Review shows of the market it started on, for the
 * details beside the flow; null on any other route.
 */
export const borrowEntryReviewIntakeOf = (route: BorrowFlowRoute) =>
  route._tag === "BorrowReview" ? (route.search.intake ?? null) : null;
