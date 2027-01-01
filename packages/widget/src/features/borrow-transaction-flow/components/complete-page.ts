import { Effect, Schema } from "effect";
import { Command, Query, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  type WalletScopeKey,
  WalletScopeKeySchema,
} from "../../../domain/wallet/wallet-scope.ts";
import {
  BorrowPositionData,
  borrowPositionsQueries,
  type BorrowPositionsResults,
  borrowPositionsAreFresh,
  lastBorrowPositionsOf,
} from "../../../queries/borrow-positions/borrow-positions.ts";
import {
  WalletScopeOwnerArgs,
  walletScopeOwnerArgs,
} from "../../../queries/conventions.ts";
/**
 * A Borrow flow's Complete: what the action did, the position it left, and
 * its transactions. The position reads Review's estimate until the Borrow
 * API reports it after the action, then the settled figures; Done and View
 * position lead back once that position is known.
 */
import { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";
import { formatTransactionHash } from "../../../shared/lib/general.ts";
import {
  formatTokenAmount,
  formatUsd,
} from "../../../shared/lib/number-format.ts";
import { CompleteSummary } from "../../../ui/index.ts";
import { trackEvent, trackPage } from "../../tracking/views.ts";
import { tokenLogo, WidgetInstanceKey } from "../../widget-instance/index.ts";
import { PageIntent, PageIntentKey } from "../../widget-shell/index.ts";
import { PageContainer, PageCtaButton } from "../../widget-shell/views.ts";
import {
  borrowCompleteTitle,
  getBorrowCompletionLogos,
  getExpectedRepayment,
  projectBorrowCompletion,
  settleBorrowPosition,
} from "../model/completion.ts";
import { getBorrowTransactionFlowAmountLabelKey } from "../model/review.ts";
import { BorrowFlowIntake } from "../model/session.ts";
import {
  getBorrowFlowOriginationRows,
  getBorrowFlowPositionChangeRows,
} from "../model/summary-rows.ts";
import { borrowFlowDestination } from "./review-page.ts";

/**
 * Reads the owner's Borrow positions afresh: cached ones may predate the
 * action, and the workflow's own invalidation can land after Complete
 * shows. A failed read settles on a later refresh.
 */
export class RefreshSettledPosition extends Command.Service<RefreshSettledPosition>()(
  "@stakekit/widget/features/borrow-transaction-flow/RefreshSettledPosition",
  { args: WalletScopeOwnerArgs }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      // The Widget Instance's query cache and the positions' fetcher.
      const context = yield* Effect.context<Query.Cache | BorrowPositionData>();
      return (owner) =>
        BorrowPositionData.invalidate(owner).pipe(
          Effect.andThen(BorrowPositionData.get(owner)),
          Effect.ignore,
          Effect.provide(context)
        );
    })
  );
}

const CompleteMessage = UiSchema.TaggedEnum({
  Refreshed: {},
  ChangedPositions: {},
  PressedDone: {},
  ApproachedPage: PageIntent,
  PressedViewPosition: {},
  OpenedTransaction: {},
});

/** What Complete tells its flow. */
const CompleteEvents = UiSchema.TaggedEnum({
  /** Finish the flow where it began. */
  Done: {},
  /** Open the position a new loan opened. */
  ViewPosition: {},
});

/** The position the last read shows. */
const settledFrom = (
  { review, entry }: BorrowFlowIntake,
  queries: BorrowPositionsResults
) => {
  const last = lastBorrowPositionsOf(queries);
  const { marketId } = review.command.args;
  return (
    last &&
    settleBorrowPosition({
      ...last,
      action: review.summary.action,
      marketId,
      positionMarketId:
        entry._tag === "MarketPosition" ? entry.marketId : marketId,
    })
  );
};

export const BorrowCompletePage = Html.component({
  name: "BorrowCompletePage",
  props: Schema.Struct({
    intake: BorrowFlowIntake,
    state: TransactionExecution,
    owner: WalletScopeKeySchema,
  }),
  model: Schema.Struct({
    /** The first read after the action ended, whether it succeeded or not. */
    refreshed: Schema.Boolean,
    /**
     * A read of the action's integration since then succeeded, so whatever the positions show from now
     * on, through a refetch or a failed one, is from after the action.
     */
    settled: Schema.Boolean,
  }),
  message: CompleteMessage,
  events: CompleteEvents,
  reads: {
    instance: WidgetInstanceKey,
    pageIntents: { provider: PageIntentKey, optional: true },
  },
  queries: borrowPositionsQueries(
    ({ props }: Readonly<{ props: Readonly<{ owner: WalletScopeKey }> }>) =>
      walletScopeOwnerArgs(props.owner),
    () => CompleteMessage.ChangedPositions()
  ),
}).make({
  init: ($) =>
    $.set({ refreshed: false, settled: false }).run(
      RefreshSettledPosition.make(walletScopeOwnerArgs($.props.owner)).pipe(
        Command.map(() => CompleteMessage.Refreshed())
      )
    ),
  update: {
    Refreshed: ($) =>
      $.evolve({
        refreshed: true,
        settled: borrowPositionsAreFresh(
          $.queries,
          $.props.intake.review.command.integrationId
        ),
      }),
    ChangedPositions: ($) =>
      $.model.refreshed &&
      !$.model.settled &&
      borrowPositionsAreFresh(
        $.queries,
        $.props.intake.review.command.integrationId
      )
        ? $.evolve({ settled: true })
        : $.model,
    PressedDone: ($) => $.emit(CompleteEvents.Done()),
    ApproachedPage: ($, message) => $.send(PageIntentKey, message),
    PressedViewPosition: ($) => $.emit(CompleteEvents.ViewPosition()),
    OpenedTransaction: ($) => $.run(trackEvent("View transaction clicked")),
  },
  subscriptions: () => [trackPage("Borrow complete")],
  view: (h, model) => {
    const { configuration, translator } = h.reads.instance;
    const { t, language: locale } = translator;
    const { intake } = h.props;
    const { review, entry } = intake;
    const { summary } = review;
    const settled = model.settled ? settledFrom(intake, h.queries) : null;
    const result = h.props.state.borrowResult;
    const completion = projectBorrowCompletion({
      metadata: result?.metadata,
      settled,
      summary,
    });
    const { collateralFee, collateralSupplied, origination } =
      completion.details;
    const { headline, position } = completion;
    const isPositionFlow = entry._tag === "MarketPosition";
    const logos = getBorrowCompletionLogos(summary, entry);
    const logo =
      logos.token === null
        ? null
        : tokenLogo(configuration, logos.token, { badge: "none" });
    // Complete leads back to the position only once the Borrow API reports
    // it open; while the refresh is unsettled the action may have closed it.
    const positionOpen = settled?.positionOpen === true;
    const positionClosed = settled?.positionOpen === false;
    const done = {
      disabled: false,
      loading: false,
      label:
        isPositionFlow && positionClosed
          ? t("borrow.success_page.back_to_positions")
          : t("borrow.success_page.done"),
      onPress: CompleteMessage.PressedDone(),
    };
    const positionRows = getBorrowFlowPositionChangeRows({
      change: position.change,
      locale,
      t,
    });
    const originationRows = getBorrowFlowOriginationRows({
      locale,
      origination,
      t,
    });
    // Debt actions are about the loan; the others about the collateral.
    const headlineIsLoan =
      summary.action === "borrow" ||
      summary.action === "borrowAndSupply" ||
      summary.action === "repay";
    const amountLabel = headlineIsLoan
      ? t(getBorrowTransactionFlowAmountLabelKey(summary.action))
      : t("borrow.review_page.collateral_amount");
    // A position's flow ends on the position, so Done is its way back; a
    // new loan offers its position beside Done.
    const offersPosition = positionOpen && !isPositionFlow;
    // A repayment that sent more than was owed took about the debt.
    const expectedRepayment = getExpectedRepayment(summary);
    const moved = expectedRepayment ?? headline;
    const rows = [
      ...(moved.amount === null
        ? []
        : [
            {
              label: amountLabel,
              testId: "borrow-complete-amount",
              value: `${expectedRepayment === null ? "" : "≈ "}${formatTokenAmount(moved.amount, locale, "down")} ${moved.symbol}`,
              caption:
                moved.usd === null ? undefined : formatUsd(moved.usd, locale),
            },
          ]),
      ...(collateralSupplied === null
        ? []
        : [
            {
              label: t("borrow.success_page.collateral_supplied"),
              value: `${formatTokenAmount(collateralSupplied.amount, locale, "down")} ${collateralSupplied.symbol}`,
            },
          ]),
      ...(collateralFee === null
        ? []
        : [
            {
              label: t("borrow.review_page.collateral_fee"),
              value: `${formatTokenAmount(collateralFee.amount, locale, "up")} ${collateralFee.symbol}`,
            },
          ]),
      ...(originationRows === null
        ? []
        : [originationRows.fee, originationRows.principal]),
    ];

    return PageContainer(h, { testId: "borrow-complete" }).children(
      result !== null &&
        CompleteSummary(h, {
          as: "h1",
          mark: {
            name: logo?.name ?? headline.symbol,
            tokenSrc: logo?.src,
            providerSrc: logos.providerSrc ?? undefined,
          },
          title: borrowCompleteTitle(summary, result.metadata, t),
          detail: borrowFlowDestination(review),
          rows,
          sections:
            positionRows.length === 0
              ? []
              : [
                  {
                    heading: t(
                      `borrow.success_page.position.${position.source}`
                    ),
                    rows: positionRows,
                  },
                ],
          transactions: {
            heading: t("borrow.success_page.transactions"),
            newTabLabel: t("shared.opens_in_new_tab"),
            onOpen: CompleteMessage.OpenedTransaction(),
            items: result.transactions.map((transaction) => {
              const type = t(
                `borrow.execution_page.tx_type.${transaction.type}`
              );
              return {
                id: transaction.id,
                label: type,
                href: transaction.explorerUrl,
                viewLabel: t("borrow.success_page.view_transaction", {
                  type,
                }),
                hash:
                  transaction.hash === null
                    ? undefined
                    : formatTransactionHash(transaction.hash),
              };
            }),
          },
        }),
      result !== null &&
        PageCtaButton(h, {
          cta: offersPosition
            ? {
                disabled: false,
                loading: false,
                label: t("complete.view_position"),
                onIntent: CompleteMessage.ApproachedPage({
                  page: "BorrowPosition",
                }),
                onPress: CompleteMessage.PressedViewPosition(),
              }
            : done,
          secondary: offersPosition ? { ...done, variant: "secondary" } : null,
        })
    );
  },
});
