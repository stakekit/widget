import type { TFunction } from "i18next";

import { classifyRiskBand } from "../../../domain/borrow/risk-band.ts";
import { exactDecimal } from "../../../domain/finance/exact.ts";
import {
  formatFigureChange,
  formatNumber,
  formatTokenAmount,
  formatUsd,
  unavailableFigure,
  withFigureUnit,
} from "../../../shared/lib/number-format.ts";
import {
  formatHealthFactor,
  formatLtv,
} from "../../borrow-presentation/index.ts";
import {
  type BorrowPositionChange,
  estimateBorrowPositionChange,
} from "./completion.ts";
import {
  type BorrowTransactionFlowReview,
  type ProjectedBorrowTransactionFlowSummary,
  projectBorrowTransactionFlowSummary,
} from "./review.ts";
import { type LtvMeter, riskValueTone, toLtvMeter } from "./risk-display.ts";

/** One label-value row of a Borrow flow's Review or Complete summary. */
export type BorrowFlowRow = {
  readonly label: string;
  readonly value: string;
  readonly caption?: string;
  readonly wrap?: boolean;
  /** A risk figure, LTV or health factor, in caution or danger after the action. */
  readonly tone?: "warning" | "danger";
  /** The LTV the action leaves, as a thin gauge under the row. */
  readonly meter?: LtvMeter;
};

type Formatting = {
  readonly locale: string;
  readonly t: TFunction;
};

type SummaryAmount = {
  readonly amount: string;
  readonly symbol: string;
};

/** The collateral the action moves: rounded down, as never more than moves. */
export const getBorrowFlowCollateralAmountRow = ({
  collateral,
  locale,
  t,
}: Formatting & {
  readonly collateral: SummaryAmount;
}): BorrowFlowRow => ({
  label: t("borrow.review_page.collateral_amount"),
  value: `${formatNumber(collateral.amount, locale)} ${collateral.symbol}`,
  wrap: true,
});

/**
 * What opening debt costs and the debt it opens: rounded up, as never less
 * than is owed. Null when the action opens no debt.
 */
export const getBorrowFlowOriginationRows = ({
  locale,
  origination,
  t,
}: Formatting & {
  readonly origination: {
    readonly feeAmount: string;
    readonly feeUsd: string | null;
    readonly principalAmount: string;
    readonly symbol: string;
  } | null;
}): {
  readonly fee: BorrowFlowRow;
  readonly principal: BorrowFlowRow;
} | null => {
  if (!origination) return null;

  const feeUsd = origination.feeUsd
    ? formatUsd(origination.feeUsd, locale)
    : unavailableFigure;
  const fee = `${formatTokenAmount(origination.feeAmount, locale, "up")} ${origination.symbol}`;

  return {
    fee: {
      label: t("borrow.review_page.origination_fee"),
      value: feeUsd === unavailableFigure ? fee : `${fee} (${feeUsd})`,
    },
    principal: {
      label: t("borrow.review_page.debt_principal"),
      value: `${formatTokenAmount(origination.principalAmount, locale, "up")} ${origination.symbol}`,
    },
  };
};

/**
 * Collateral, debt, LTV, and health factor as they move with the action. The
 * LTV and health factor read in the one band of the position the action
 * leaves, and the LTV of a position with debt carries a meter of it.
 */
export const getBorrowFlowPositionChangeRows = ({
  change,
  locale,
  t,
  summary,
}: Formatting & {
  readonly change: BorrowPositionChange;
  /** Only an estimate has the prepared token movements, never settled totals. */
  readonly summary?: BorrowTransactionFlowReview["summary"];
}): ReadonlyArray<BorrowFlowRow> => {
  const collateral = formatFigureChange(
    formatUsd,
    change.collateralUsd,
    locale
  );
  const debt = formatFigureChange(formatUsd, change.debtUsd, locale);
  const ltv = formatFigureChange(formatLtv, change.ltv, locale);
  // Whenever the position had one, even when both round alike, so a position
  // the action barely moves still reads as measured rather than unchanged.
  const healthFactor = formatFigureChange(
    formatHealthFactor,
    change.healthFactor,
    locale,
    { showWhenEqual: true }
  );
  const maxLtv = change.maxLtv ? exactDecimal(change.maxLtv) : null;
  const ltvAfter = change.ltv ? exactDecimal(change.ltv.after) : null;
  const band = classifyRiskBand({
    healthFactor: change.healthFactor
      ? exactDecimal(change.healthFactor.after)
      : null,
    ltv: ltvAfter,
    maxLtv,
  });
  const riskTone = riskValueTone(band);
  const withRiskTone = (row: BorrowFlowRow): BorrowFlowRow =>
    riskTone === "default" ? row : { ...row, tone: riskTone };
  const getLtvRow = (): BorrowFlowRow | null => {
    if (!ltv || !ltvAfter) return null;
    const row = withRiskTone({
      label: t("borrow.review_page.ltv"),
      value: ltv,
      ...(summary?.riskStatus === "available" && summary.riskIsEstimate
        ? { caption: t("borrow.form.projection_estimate") }
        : {}),
    });
    if (band === null) return row;
    return { ...row, meter: toLtvMeter({ locale, ltv: ltvAfter, maxLtv, t }) };
  };
  const ltvRow = getLtvRow();
  const debtBalance =
    summary?.action === "repay"
      ? formatBalanceChange(
          summary.debtBalance,
          summary.loanTokenSymbol,
          locale,
          "up"
        )
      : null;
  const debtValue = debtBalance ?? debt;

  return [
    ...(summary?.action === "withdraw"
      ? [
          {
            label: t("borrow.position_details.supplied"),
            value: formatBalanceChange(
              summary.suppliedBalance,
              summary.collateralTokenSymbol,
              locale,
              "down"
            ),
          },
        ]
      : []),
    ...(collateral
      ? [
          {
            label: t("borrow.form.collateral_value"),
            value: collateral,
          },
        ]
      : []),
    ...(debtValue !== null
      ? [
          {
            label: t("borrow.position_details.debt"),
            value: debtValue,
            ...(debtBalance && debt ? { caption: debt } : {}),
          },
        ]
      : []),
    ...(ltvRow ? [ltvRow] : []),
    ...(summary?.riskStatus === "unavailable"
      ? [
          {
            label: t("borrow.review_page.ltv"),
            value: unavailableFigure,
            caption: t("borrow.form.projection_unavailable"),
          },
          {
            label: t("borrow.review_page.health_factor"),
            value: unavailableFigure,
          },
        ]
      : []),
    ...(healthFactor
      ? [
          withRiskTone({
            label: t("borrow.review_page.health_factor"),
            value: healthFactor,
          }),
        ]
      : []),
  ];
};

/** Two distinct token balances can both round to the same amount (or both
 * read as dust). Show the exact figures in that case, never a false tie. */
const formatBalanceChange = (
  change: { readonly before: string; readonly after: string },
  symbol: string,
  locale: string,
  rounding: "down" | "up"
) => {
  const before = formatTokenAmount(change.before, locale, rounding);
  const after = formatTokenAmount(change.after, locale, rounding);
  return withFigureUnit(
    before === after
      ? formatFigureChange(formatNumber, change, locale)
      : `${before} → ${after}`,
    symbol
  );
};

/** A prepared action's one estimate, in the amount form and in Review. */
export const getBorrowImpact = ({
  summary,
  projected = projectBorrowTransactionFlowSummary(summary),
  t,
  locale,
}: Formatting & {
  readonly summary: BorrowTransactionFlowReview["summary"];
  readonly projected?: ProjectedBorrowTransactionFlowSummary;
}) => ({
  heading: t("borrow.success_page.position.estimated"),
  rows: getBorrowFlowPositionChangeRows({
    change: estimateBorrowPositionChange(projected),
    summary,
    t,
    locale,
  }).map((row) => ({ ...row, wrap: true })),
});
