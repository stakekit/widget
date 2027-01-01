import { decodeTokenId } from "../../../../domain/borrow/ids.ts";
import { isDebtBelowMarketMinimum } from "../../../../domain/borrow/minimum-debt.ts";
import { resolveBorrowOrigination } from "../../../../domain/borrow/origination-fee.ts";
import {
  exactZero,
  truncateToTokenDecimals,
} from "../../../../domain/finance/exact.ts";
import {
  makeOpenPositionFacts,
  toBorrowTransactionFlowReview,
} from "./review.ts";
import type {
  BorrowActionPreparation,
  BorrowConstraintWarning,
  OpenPositionDraft,
  OpenPositionFinancialFacts,
  OpenPositionProjection,
  PreparedActionCommonFacts,
} from "./types.ts";
import { deriveBorrowMarketWalletBalances } from "./wallet-balances.ts";

export const prepareOpenPositionAction = (
  input: OpenPositionDraft
): BorrowActionPreparation<OpenPositionProjection> => {
  const {
    address,
    borrowAmount,
    collateralAmount,
    collateralToken,
    integrations,
    market,
    positions,
    tokenBalances,
  } = input;
  const executableBorrowAmount = truncateToTokenDecimals(
    borrowAmount,
    market.loanToken.decimals
  );
  const executableCollateralAmount = truncateToTokenDecimals(
    collateralAmount,
    collateralToken.token.decimals
  );
  const marketPosition =
    positions?.items.find((position) => position.id === market.id) ?? null;
  const riskPosition = positions?.riskFor(market);
  const walletBalances = deriveBorrowMarketWalletBalances({
    balances: tokenBalances,
    market,
    selectedCollateralTokenId: decodeTokenId(collateralToken.token),
  });
  const borrowMaxAmount = market.availableLiquidity;
  const collateralMaxAmount =
    walletBalances.selectedCollateralToken?.amountValue ?? exactZero();
  const origination = resolveBorrowOrigination({
    market,
    netAmount: executableBorrowAmount,
  });
  const debtPrincipalAmount = origination.grossAmount;
  const borrowUsd = executableBorrowAmount.multipliedBy(
    market.loanTokenPriceUsd
  );
  // A borrow routed through BlueBundle supplies the full collateral.
  const chargesCollateralFee = !(
    executableBorrowAmount.gt(0) && origination.route === "BlueBundle"
  );
  const collateralFeeAmount = chargesCollateralFee
    ? truncateToTokenDecimals(
        executableCollateralAmount
          .multipliedBy(market.supplyCollateralFeeBps)
          .dividedBy(10_000),
        collateralToken.token.decimals
      )
    : exactZero();
  const effectiveCollateralAmount =
    executableCollateralAmount.minus(collateralFeeAmount);
  const collateralUsd = effectiveCollateralAmount.multipliedBy(
    collateralToken.priceUsd
  );
  const changes = [
    ...(executableBorrowAmount.gt(0)
      ? [
          {
            amount: debtPrincipalAmount,
            // The allocator's fee for this market can be lower than the
            // default the API publishes.
            ...(origination.route === "Allocator"
              ? { amountWithoutFee: executableBorrowAmount }
              : {}),
            marketId: market.id,
            type: "borrow" as const,
          },
        ]
      : []),
    ...(executableCollateralAmount.gt(0)
      ? [
          {
            amount: effectiveCollateralAmount,
            // A project can charge only the first deposit, which the API
            // doesn't publish.
            ...(collateralFeeAmount.gt(0)
              ? { amountWithoutFee: executableCollateralAmount }
              : {}),
            tokenId: decodeTokenId(collateralToken.token),
            type: "supply" as const,
          },
        ]
      : []),
  ];
  const risk = riskPosition
    ? {
        current: riskPosition.current,
        proposal: riskPosition.propose(changes),
      }
    : null;
  const existingCollateralUsd = riskPosition?.totals.collateralUsd ?? null;
  const existingDebtUsd = riskPosition?.totals.debtUsd ?? null;
  const projectedCollateralUsd = risk?.proposal.totals.collateralUsd ?? null;
  const projectedDebtUsd = risk?.proposal.totals.debtUsd ?? null;
  const projection: OpenPositionProjection = {
    _tag: "OpenPosition",
    borrowMaxAmount,
    borrowUsd,
    collateralMaxAmount,
    collateralUsd,
    financials: {
      existingCollateralUsd,
      existingDebtUsd,
      projectedCollateralUsd,
      projectedDebtUsd,
    },
    risk,
  };
  const hasBorrow = executableBorrowAmount.gt(0);
  const hasCollateral = executableCollateralAmount.gt(0);

  if ((!hasBorrow && !hasCollateral) || (hasBorrow && !risk)) {
    return { _tag: "Idle", projection };
  }

  const warnings: BorrowConstraintWarning[] = [];
  if (debtPrincipalAmount.gt(borrowMaxAmount)) {
    warnings.push("AmountExceedsAvailableLiquidity");
  }
  if (executableCollateralAmount.gt(collateralMaxAmount)) {
    warnings.push("AmountExceedsWalletBalance");
  }
  if (risk?.proposal.verdict._tag === "Warn") {
    warnings.push(...risk.proposal.verdict.warnings);
  }
  const existingDebtAmount =
    marketPosition?.balances.debt?.balance ?? exactZero();
  const projectedDebtAmount = existingDebtAmount.plus(debtPrincipalAmount);
  if (
    hasBorrow &&
    isDebtBelowMarketMinimum({
      debt: projectedDebtAmount,
      minimum: market.minLoan ?? exactZero(),
    })
  ) {
    warnings.push("ProjectedDebtBelowMarketMinimum");
  }

  const integration = integrations.find(
    (candidate) => candidate.id === market.integrationId
  );
  const commonFacts = {
    address,
    existingCollateralUsd,
    existingDebtUsd,
    integrationId: market.integrationId,
    marketId: market.id,
    marketLabel: `${collateralToken.token.symbol} / ${market.loanToken.symbol}`,
    network: market.network,
    projectedCollateralUsd,
    projectedDebtUsd,
    providerName: integration?.name ?? market.integrationId,
    risk,
    warnings,
  } satisfies PreparedActionCommonFacts & OpenPositionFinancialFacts;
  const facts = makeOpenPositionFacts({
    borrowAmount: executableBorrowAmount,
    collateralAmount: executableCollateralAmount,
    collateralFeeAmount,
    collateralToken,
    common: commonFacts,
    debtPrincipalAmount,
    effectiveCollateralAmount,
    market,
    originationFeeAmount: origination.feeAmount,
  });

  return {
    _tag: "Ready",
    projection,
    review: toBorrowTransactionFlowReview(facts),
    warnings,
  };
};
