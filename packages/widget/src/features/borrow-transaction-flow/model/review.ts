import type {
  BorrowReview,
  BorrowReviewSummary,
} from "../../../domain/borrow-flow/review-intake.ts";
import type { ActionMetadata } from "../../../domain/borrow/action.ts";
import type { RiskGateBlockReason } from "../../../domain/borrow/risk-gate.ts";
import { exactDecimal } from "../../../domain/finance/exact.ts";

type BorrowTransactionFlowSummary = typeof BorrowReviewSummary.Type;

export type BorrowConstraintWarning =
  BorrowTransactionFlowSummary["warnings"][number];

/** The requested borrow is net; debt opens at the gross principal. */
type BorrowReviewOrigination = {
  readonly debtPrincipalAmount: string;
  readonly loanTokenPriceUsd: string;
  readonly originationFeeAmount: string;
};

/**
 * A prepared action as Review shows and confirms it; its Risk Gate verdict
 * is the one at preparation, which Review never re-derives.
 */
export type BorrowTransactionFlowReview = BorrowReview;

export const getBorrowTransactionFlowAmountLabelKey = (
  action: BorrowTransactionFlowSummary["action"]
) =>
  action === "repay"
    ? ("borrow.review_page.repay_amount" as const)
    : ("borrow.review_page.borrow_amount" as const);

/** The asset an action is about: the loan for debt actions, else collateral. */
export const getBorrowTransactionFlowTitle = (
  summary: BorrowTransactionFlowSummary
) => {
  switch (summary.action) {
    case "borrow":
    case "borrowAndSupply":
    case "repay":
      return {
        key: `borrow.review_page.titles.${summary.action}`,
        symbol: summary.loanTokenSymbol,
      } as const;
    case "supply":
    case "withdraw":
    case "disableCollateral":
    case "enableCollateral":
      return {
        key: `borrow.review_page.titles.${summary.action}`,
        symbol: summary.collateralTokenSymbol,
      } as const;
  }
};

/**
 * The limit Review refuses to confirm past: the Risk Gate's Block verdict
 * carried from preparation. Review never re-derives it from display figures.
 */
export const getBorrowReviewRiskBlock = (
  review: BorrowTransactionFlowReview
): RiskGateBlockReason | null =>
  review.riskVerdict._tag === "Block" ? review.riskVerdict.reason : null;

const projectOrigination = (
  summary: BorrowReviewOrigination & { readonly loanTokenSymbol: string },
  metadata: ActionMetadata | undefined
) => {
  const feeAmount =
    metadata?.originationFeeAmount ??
    exactDecimal(summary.originationFeeAmount);
  if (!feeAmount.isGreaterThan(0)) return null;

  const loanTokenPriceUsd = exactDecimal(summary.loanTokenPriceUsd);
  const principalAmount =
    metadata?.effectivePrincipalAmount ??
    exactDecimal(summary.debtPrincipalAmount);

  return {
    feeAmount: feeAmount.toString(10),
    feeUsd: loanTokenPriceUsd.isGreaterThan(0)
      ? feeAmount.multipliedBy(loanTokenPriceUsd).toString(10)
      : null,
    principalAmount: principalAmount.toString(10),
    symbol: summary.loanTokenSymbol,
  };
};

const projectCollateralFee = (
  summary: {
    readonly collateralAmount: string;
    readonly collateralFeeAmount: string;
    readonly effectiveCollateralAmount: string;
  },
  metadata: ActionMetadata | undefined
) => {
  const feeAmount = metadata?.feeAmount;
  const effectiveAmount =
    metadata?.effectiveCollateralAmount ??
    (feeAmount === undefined
      ? undefined
      : exactDecimal(summary.collateralAmount).minus(feeAmount));

  return {
    effectiveAmount:
      effectiveAmount?.toString(10) ?? summary.effectiveCollateralAmount,
    feeAmount: feeAmount?.toString(10) ?? summary.collateralFeeAmount,
  };
};

type ProjectedAmount = {
  readonly amount: string;
  readonly symbol: string;
};

/** Review's summary in display form: amounts, fees, financials, and risk. */
export type ProjectedBorrowTransactionFlowSummary = {
  readonly borrow: ProjectedAmount | null;
  readonly collateral:
    | ProjectedAmount
    | (ProjectedAmount & {
        readonly effectiveAmount: string;
        readonly feeAmount: string;
      })
    | null;
  readonly financials: {
    readonly existingCollateralUsd: string | null;
    readonly existingDebtUsd: string | null;
    readonly projectedCollateralUsd: string | null;
    readonly projectedDebtUsd: string | null;
  };
  readonly origination: {
    readonly feeAmount: string;
    readonly feeUsd: string | null;
    readonly principalAmount: string;
    readonly symbol: string;
  } | null;
  readonly risk: {
    readonly currentHealthFactor: string | null;
    readonly currentLtv: string | null;
    readonly maxLtv: string | null;
    readonly projectedHealthFactor: string | null;
    readonly projectedLtv: string | null;
    readonly status: BorrowTransactionFlowSummary["riskStatus"];
  };
};

/**
 * Projects the review summary for display. Fee figures the created action
 * reports win over the widget's pre-creation estimate.
 */
export const projectBorrowTransactionFlowSummary = (
  summary: BorrowTransactionFlowSummary,
  metadata?: ActionMetadata
): ProjectedBorrowTransactionFlowSummary => {
  const risk =
    summary.riskStatus === "available"
      ? {
          currentHealthFactor: summary.currentHealthFactor ?? null,
          currentLtv: summary.currentLtv ?? null,
          maxLtv: summary.maxLtv ?? null,
          projectedHealthFactor: summary.projectedHealthFactor ?? null,
          projectedLtv: summary.projectedLtv,
          status: summary.riskStatus,
        }
      : {
          currentHealthFactor: null,
          currentLtv: null,
          maxLtv: null,
          projectedHealthFactor: null,
          projectedLtv: null,
          status: summary.riskStatus,
        };

  switch (summary.action) {
    case "borrow":
    case "borrowAndSupply":
    case "supply":
      return {
        borrow:
          summary.action === "supply"
            ? null
            : {
                amount: summary.borrowAmount,
                symbol: summary.loanTokenSymbol,
              },
        collateral:
          summary.action === "borrow"
            ? null
            : {
                ...projectCollateralFee(summary, metadata),
                amount: summary.collateralAmount,
                symbol: summary.collateralTokenSymbol,
              },
        financials: {
          existingCollateralUsd: summary.existingCollateralUsd,
          existingDebtUsd: summary.existingDebtUsd,
          projectedCollateralUsd: summary.projectedCollateralUsd,
          projectedDebtUsd: summary.projectedDebtUsd,
        },
        origination:
          summary.action === "supply"
            ? null
            : projectOrigination(summary, metadata),
        risk,
      };
    case "repay":
      return {
        borrow: {
          amount: summary.borrowAmount,
          symbol: summary.loanTokenSymbol,
        },
        collateral: null,
        financials: {
          existingCollateralUsd: null,
          existingDebtUsd: summary.existingDebtUsd,
          projectedCollateralUsd: null,
          projectedDebtUsd: summary.projectedDebtUsd,
        },
        origination: null,
        risk,
      };
    case "withdraw":
      return {
        borrow: null,
        collateral: {
          amount: summary.collateralAmount,
          symbol: summary.collateralTokenSymbol,
        },
        financials: {
          existingCollateralUsd: summary.existingCollateralUsd,
          existingDebtUsd: null,
          projectedCollateralUsd: summary.projectedCollateralUsd,
          projectedDebtUsd: null,
        },
        origination: null,
        risk,
      };
    case "disableCollateral":
    case "enableCollateral":
      return {
        borrow: null,
        collateral: null,
        financials: {
          existingCollateralUsd: summary.existingCollateralUsd,
          existingDebtUsd: null,
          projectedCollateralUsd: summary.projectedCollateralUsd,
          projectedDebtUsd: null,
        },
        origination: null,
        risk,
      };
  }
};
