/**
 * A Borrow flow's Review: what the prepared action moves and the position
 * it leaves, its constraint warnings, the Risk Gate's block, and why a
 * confirmation failed, the API's own reason when it gave one.
 */
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { exactDecimal } from "../../../domain/finance/exact.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { formatNetworkName } from "../../../shared/lib/formatters.ts";
import {
  formatNumber,
  formatTokenAmount,
  formatUsd,
} from "../../../shared/lib/number-format.ts";
import {
  InfoTip,
  Notice,
  ReviewSummary,
  Stack,
  Text,
} from "../../../ui/index.ts";
import { formatBorrowProviderName } from "../../borrow-presentation/index.ts";
import { TransactionTerms } from "../../transaction-flow/views.ts";
import { PageContainer, PageCtaButton } from "../../widget-shell/views.ts";
import {
  getBorrowFlowHeadline,
  getExpectedRepayment,
} from "../model/completion.ts";
import type { ConfirmationFailure } from "../model/confirmation.ts";
import {
  type BorrowConstraintWarning,
  type BorrowTransactionFlowReview,
  getBorrowReviewRiskBlock,
  getBorrowTransactionFlowTitle,
  projectBorrowTransactionFlowSummary,
} from "../model/review.ts";
import {
  getBorrowFlowCollateralAmountRow,
  getBorrowFlowOriginationRows,
  getBorrowImpact,
} from "../model/summary-rows.ts";

/** Where the action runs: its provider and network. */
export const borrowFlowDestination = ({
  summary,
}: BorrowTransactionFlowReview) =>
  `${formatBorrowProviderName(summary.providerName)} · ${formatNetworkName(summary.network)}`;

export const BorrowReviewPage = <M, R = never>(
  h: Html.H<M>,
  {
    translator,
    hideGasFee,
    review,
    header,
    confirming,
    failure,
    warnings,
    gasTipOpen,
    onGasTip,
    onConfirm,
    onTerms,
  }: Readonly<{
    translator: Translator;
    hideGasFee: boolean;
    review: BorrowTransactionFlowReview;
    /** The flow's breadcrumb with its back button. */
    header: View.Input<M, R>;
    /** The action is being created: Confirm waits. */
    confirming: boolean;
    /** Why the last confirmation failed; null when none did. */
    failure: ConfirmationFailure | null;
    /** The page's own warnings of the action, beside the review's. */
    warnings: ReadonlyArray<BorrowConstraintWarning>;
    gasTipOpen: boolean;
    onGasTip: (open: boolean) => M;
    onConfirm: M;
    onTerms: M;
  }>
) => {
  const { t, language: locale } = translator;
  const { summary } = review;
  const projected = projectBorrowTransactionFlowSummary(summary);
  const riskBlock = getBorrowReviewRiskBlock(review);
  const title = getBorrowTransactionFlowTitle(summary);
  const headline = getBorrowFlowHeadline(summary, projected);
  // A full repayment settles the debt including interest accrued after Review.
  const approximate =
    summary.action === "repay" && review.command.args.repayAll === true;
  const collateral = projected.collateral;
  const collateralFeeAmount =
    collateral !== null && "feeAmount" in collateral
      ? collateral.feeAmount
      : null;
  const hasCollateralFee =
    collateralFeeAmount !== null &&
    exactDecimal(collateralFeeAmount).isGreaterThan(0);
  const collateralFee =
    hasCollateralFee && collateral !== null
      ? `${formatTokenAmount(collateralFeeAmount, locale, "up")} ${collateral.symbol}`
      : null;
  const effectiveCollateral =
    hasCollateralFee && collateral !== null && "effectiveAmount" in collateral
      ? `${formatTokenAmount(collateral.effectiveAmount, locale, "down")} ${collateral.symbol}`
      : null;
  const origination = getBorrowFlowOriginationRows({
    locale,
    origination: projected.origination,
    t,
  });
  const expectedRepayment = getExpectedRepayment(summary);
  // The headline shows the amount the action is about; the rows show the
  // rest of what it moves and the position it leaves.
  const facts = [
    { label: t("borrow.review_page.market"), value: summary.marketLabel },
    ...(expectedRepayment === null
      ? []
      : [
          {
            label: t("borrow.review_page.expected_repayment"),
            value: `≈ ${formatNumber(expectedRepayment.amount, locale)} ${expectedRepayment.symbol}`,
            wrap: true,
          },
        ]),
    // A borrow's headline is the loan, so the collateral it supplies is a row.
    ...(projected.borrow !== null && collateral !== null
      ? [getBorrowFlowCollateralAmountRow({ collateral, locale, t })]
      : []),
    ...(effectiveCollateral === null
      ? []
      : [
          {
            label: t("borrow.review_page.effective_collateral"),
            value: effectiveCollateral,
          },
        ]),
    ...(origination === null ? [] : [origination.principal]),
  ];
  // Borrow builds its transactions on Confirm and lets the wallet estimate
  // their gas at signing, so Review has no figure to quote.
  const gasFeeRow = {
    info: InfoTip(h, {
      key: "gas-fee-tip",
      label: t("borrow.review_page.gas_fee_info_label"),
      content: t("borrow.review_page.gas_fee_info"),
      open: gasTipOpen,
      onOpenChange: onGasTip,
    }),
    label: t("borrow.review_page.gas_fee"),
    testId: "borrow-review-gas-fee",
    value: t("borrow.review_page.gas_fee_in_wallet"),
  };
  const feeRows = [
    ...(hideGasFee ? [] : [gasFeeRow]),
    ...(collateralFee === null
      ? []
      : [
          {
            label: t("borrow.review_page.collateral_fee"),
            value: collateralFee,
          },
        ]),
    ...(origination === null ? [] : [origination.fee]),
  ];
  const confirmLabel = t("borrow.review_page.confirm");

  return PageContainer(h, { testId: "borrow-review" }).children(
    Stack(h, { gap: 16 }).children(
      header,
      ReviewSummary(h, {
        title: t(title.key, { symbol: title.symbol }),
        amount:
          headline.amount === null
            ? headline.symbol
            : `${approximate ? "≈ " : ""}${formatNumber(headline.amount, locale)} ${headline.symbol}`,
        amountFiat:
          headline.usd === null ? undefined : formatUsd(headline.usd, locale),
        destination: borrowFlowDestination(review),
        facts,
        impact: getBorrowImpact({ summary, projected, locale, t }),
        fees:
          feeRows.length > 0
            ? { heading: t("shared.fees"), rows: feeRows }
            : undefined,
      }),
      failure !== null &&
        Notice(h, {
          tone: "danger",
          role: "alert",
          title: t(`borrow.execution_page.error_titles.${summary.action}`),
          body:
            failure._tag === "Rejected"
              ? failure.reason
              : t("borrow.review_page.confirmation_error_description"),
        }),
      ...[...summary.warnings, ...warnings].map((warning) =>
        Notice(h, {
          tone: "warning",
          title: t("borrow.review_page.warning_title"),
          body: t(`borrow.review_page.warnings.${warning}`),
        }).key(warning)
      ),
      riskBlock !== null &&
        Notice(h, {
          tone: "danger",
          title: t("borrow.risk_block.title"),
          body: t(`borrow.risk_block.${riskBlock}`),
        }),
      Text(h, { as: "p", variant: "caption", tone: "muted" }).children(
        t(`borrow.review_page.risk_disclosures.${summary.action}`)
      ),
      TransactionTerms(h, {
        action: confirmLabel,
        onTermsPress: onTerms,
        translator,
      })
    ),
    PageCtaButton(h, {
      cta: {
        disabled: confirming || riskBlock !== null,
        loading: confirming,
        label: confirming ? t("transaction_steps.starting") : confirmLabel,
        onPress: onConfirm,
      },
    })
  );
};
