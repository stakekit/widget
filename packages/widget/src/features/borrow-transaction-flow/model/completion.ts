import type BigNumber from "bignumber.js";
import type { TFunction } from "i18next";

import type { ActionMetadata } from "../../../domain/borrow/action.ts";
import type { BorrowPositions } from "../../../domain/borrow/borrow-positions.ts";
import type { MarketId } from "../../../domain/borrow/ids.ts";
import type { Market } from "../../../domain/borrow/market.ts";
import { exactDecimal, exactZero } from "../../../domain/finance/exact.ts";
import type { Token } from "../../../domain/token/token.ts";
import {
  type BorrowTransactionFlowReview,
  type ProjectedBorrowTransactionFlowSummary as ProjectedSummary,
  projectBorrowTransactionFlowSummary,
} from "./review.ts";
import type { BorrowTransactionFlowEntry } from "./session.ts";

type Summary = BorrowTransactionFlowReview["summary"];

/** A position figure before the action and after it. */
type FigureChange = {
  readonly after: string;
  readonly before: string | null;
};

export type BorrowPositionChange = {
  readonly collateralUsd: FigureChange | null;
  readonly debtUsd: FigureChange | null;
  readonly healthFactor: FigureChange | null;
  readonly ltv: FigureChange | null;
  readonly maxLtv: string | null;
};

/** The position as the Borrow API reports it after the action. */
export type BorrowSettledPosition = {
  readonly collateralUsd: string | null;
  readonly debtUsd: string | null;
  readonly healthFactor: string | null;
  readonly ltv: string | null;
  readonly maxLtv: string | null;
  /** Whether the position the flow returns to still has balances. */
  readonly positionOpen: boolean;
};

/**
 * Settles figures in the scope Review projected them: the market's risk
 * position, which for a pooled market is the whole account, so a collateral
 * reserve settles even though its supply shows under the debt it backs.
 * Repayment is the exception: Review projects the repaid reserve's own debt.
 * A market the API no longer has leaves no position, and no figure but a
 * repaid debt's; one that couldn't be read, or whose integration wasn't,
 * settles nothing.
 */
export const settleBorrowPosition = ({
  action,
  marketId,
  markets,
  positionMarketId,
  positions,
}: {
  readonly action: Summary["action"];
  readonly marketId: MarketId;
  readonly markets: ReadonlyArray<Market>;
  /** The position page's market; a pool collateral action targets another. */
  readonly positionMarketId: MarketId;
  readonly positions: BorrowPositions;
}): BorrowSettledPosition | null => {
  if (
    positions.unknownMarketIds.has(marketId) ||
    positions.unknownMarketIds.has(positionMarketId)
  ) {
    return null;
  }

  const market = markets.find((candidate) => candidate.id === marketId);
  if (!market) {
    const debt = positions.unmanagedBalances.find(
      ({ balance, side }) => side === "debt" && balance.marketId === marketId
    );
    return {
      collateralUsd: null,
      debtUsd:
        action === "repay"
          ? (debt?.balance.balanceUsd ?? exactZero()).toString(10)
          : null,
      healthFactor: null,
      ltv: null,
      maxLtv: null,
      positionOpen: false,
    };
  }

  const risk = positions.riskFor(market);
  if (risk === null) return null;
  const { current, totals } = risk;
  const reserveDebtUsd =
    positions.items.find((position) => position.id === marketId)?.balances.debt
      ?.balanceUsd ?? exactZero();
  const debtUsd = action === "repay" ? reserveDebtUsd : totals.debtUsd;

  return {
    collateralUsd: totals.collateralUsd.toString(10),
    debtUsd: debtUsd.toString(10),
    healthFactor: current?.healthFactor?.toString(10) ?? null,
    ltv: current?.ltv.toString(10) ?? null,
    maxLtv: current?.maxLtv?.toString(10) ?? null,
    positionOpen: positions.items.some(
      (position) => position.id === positionMarketId
    ),
  };
};

const change = (
  before: string | null,
  after: string | null
): FigureChange | null => (after === null ? null : { after, before });

/** The figures Review projected the action to leave. */
export const estimateBorrowPositionChange = ({
  financials,
  risk,
}: ProjectedSummary): BorrowPositionChange => ({
  collateralUsd: change(
    financials.existingCollateralUsd,
    financials.projectedCollateralUsd
  ),
  debtUsd: change(financials.existingDebtUsd, financials.projectedDebtUsd),
  healthFactor: change(risk.currentHealthFactor, risk.projectedHealthFactor),
  ltv: change(risk.currentLtv, risk.projectedLtv),
  maxLtv: risk.maxLtv,
});

const settledPositionChange = (
  { financials, risk }: ProjectedSummary,
  settled: BorrowSettledPosition
): BorrowPositionChange => ({
  collateralUsd: change(
    financials.existingCollateralUsd,
    settled.collateralUsd
  ),
  debtUsd: change(financials.existingDebtUsd, settled.debtUsd),
  healthFactor: change(risk.currentHealthFactor, settled.healthFactor),
  ltv: change(risk.currentLtv, settled.ltv),
  maxLtv: settled.maxLtv ?? risk.maxLtv,
});

const isZero = (value: string | null) =>
  value !== null && exactDecimal(value).isZero();

/** A figure that was and stays zero says nothing about this action. */
const withoutStaticZero = (figure: FigureChange | null) =>
  figure &&
  isZero(figure.after) &&
  (figure.before === null || isZero(figure.before))
    ? null
    : figure;

const withoutStaticZeros = (
  position: BorrowPositionChange
): BorrowPositionChange => ({
  collateralUsd: withoutStaticZero(position.collateralUsd),
  debtUsd: withoutStaticZero(position.debtUsd),
  healthFactor: withoutStaticZero(position.healthFactor),
  ltv: withoutStaticZero(position.ltv),
  maxLtv: position.maxLtv,
});

/** A positive USD figure as an exact string; null for none. */
const positiveUsd = (value: BigNumber) =>
  value.isGreaterThan(0) ? value.toString(10) : null;

/** Value the amount moved, not a delta in the collateral backing the debt:
 * a withdrawal of disabled collateral, for example, has no such delta. */
const getHeadlineUsd = (summary: Summary): string | null => {
  switch (summary.action) {
    case "borrow":
    case "borrowAndSupply":
      return positiveUsd(
        exactDecimal(summary.borrowAmount).multipliedBy(
          summary.loanTokenPriceUsd
        )
      );
    case "repay":
    case "supply":
    case "withdraw":
      return positiveUsd(exactDecimal(summary.amountUsd));
    case "disableCollateral":
    case "enableCollateral":
      return null;
  }
};

/**
 * What a repayment that sends more than the known debt is expected to take:
 * that debt, as last read. Null when all of what it sends is.
 */
export const getExpectedRepayment = (summary: Summary) => {
  if (summary.action !== "repay") return null;
  const sent = exactDecimal(summary.borrowAmount);
  const debt = exactDecimal(summary.debtBalance.before);
  return sent.isGreaterThan(debt)
    ? {
        amount: summary.debtBalance.before,
        symbol: summary.loanTokenSymbol,
        usd: positiveUsd(
          exactDecimal(summary.amountUsd).multipliedBy(debt).dividedBy(sent)
        ),
      }
    : null;
};

/**
 * The amount an action is about, its symbol, and its USD value: the loan
 * for debt actions, else the collateral; a collateral toggle names only it.
 */
export const getBorrowFlowHeadline = (
  summary: Summary,
  projected: ProjectedSummary
) => {
  const usd = getHeadlineUsd(summary);
  switch (summary.action) {
    case "borrow":
    case "borrowAndSupply":
    case "repay":
    case "supply":
    case "withdraw": {
      const amount = projected.borrow ?? projected.collateral;
      return {
        amount: amount?.amount ?? null,
        symbol: amount?.symbol ?? "",
        usd,
      };
    }
    case "disableCollateral":
    case "enableCollateral":
      return { amount: null, symbol: summary.collateralTokenSymbol, usd };
  }
};

/** Complete's title, which the flow also announces as Complete shows. */
export const borrowCompleteTitle = (
  summary: Summary,
  metadata: ActionMetadata | undefined,
  t: TFunction
) =>
  t(`borrow.success_page.titles.${summary.action}`, {
    symbol: getBorrowFlowHeadline(
      summary,
      projectBorrowTransactionFlowSummary(summary, metadata)
    ).symbol,
  });

const getCollateralFee = (projected: ProjectedSummary) => {
  const collateral = projected.collateral;
  if (!collateral || !("feeAmount" in collateral)) return null;
  if (!exactDecimal(collateral.feeAmount).isGreaterThan(0)) return null;

  return { amount: collateral.feeAmount, symbol: collateral.symbol };
};

/**
 * The logos a completed action's summary leads with, from the market the
 * flow started on: the token the action is about (the loan for debt actions,
 * else the collateral) and the provider's. A flow started from a position
 * keeps only the market's id, so it has neither.
 */
export const getBorrowCompletionLogos = (
  summary: Summary,
  entry: BorrowTransactionFlowEntry
): { readonly token: Token | null; readonly providerSrc: string | null } => {
  if (entry._tag === "MarketPosition")
    return { providerSrc: null, token: null };
  const { integration, market } = entry.details;
  const borrowToken = (() => {
    switch (summary.action) {
      case "borrow":
      case "borrowAndSupply":
      case "repay":
        return market.loanToken;
      case "supply":
      case "withdraw":
      case "disableCollateral":
      case "enableCollateral":
        return market.collateralTokens.find(
          (collateral) =>
            collateral.token.symbol === summary.collateralTokenSymbol
        )?.token;
    }
  })();

  return {
    providerSrc: integration?.metadata.logoURI || null,
    token: borrowToken
      ? {
          decimals: borrowToken.decimals,
          name: borrowToken.name,
          network: market.network,
          symbol: borrowToken.symbol,
          ...(borrowToken.address ? { address: borrowToken.address } : {}),
          ...(borrowToken.logoURI ? { logoURI: borrowToken.logoURI } : {}),
        }
      : null,
  };
};

/**
 * What a completed action did and the position it left. The settled position,
 * once the Borrow API reports it, replaces Review's estimate; until then the
 * estimate stands in.
 */
export const projectBorrowCompletion = ({
  metadata,
  settled,
  summary,
}: {
  readonly metadata?: ActionMetadata | undefined;
  readonly settled?: BorrowSettledPosition | null;
  readonly summary: Summary;
}) => {
  const projected = projectBorrowTransactionFlowSummary(summary, metadata);

  return {
    details: {
      collateralFee: getCollateralFee(projected),
      collateralSupplied:
        summary.action === "borrowAndSupply" && projected.collateral
          ? {
              amount: projected.collateral.amount,
              symbol: projected.collateral.symbol,
            }
          : null,
      origination: projected.origination,
    },
    headline: getBorrowFlowHeadline(summary, projected),
    position: settled
      ? {
          change: withoutStaticZeros(settledPositionChange(projected, settled)),
          source: "settled" as const,
        }
      : {
          change: withoutStaticZeros(estimateBorrowPositionChange(projected)),
          source: "estimated" as const,
        },
  };
};
