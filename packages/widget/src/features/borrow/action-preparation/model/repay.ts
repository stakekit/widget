import BigNumber from "bignumber.js";

import { getDebtUsd } from "../../../../domain/borrow/collateral-state.ts";
import { getBorrowMarketPairLabel } from "../../../../domain/borrow/market.ts";
import { isDebtBelowMarketMinimum } from "../../../../domain/borrow/minimum-debt.ts";
import { assessRiskGate } from "../../../../domain/borrow/risk-gate.ts";
import {
  exactZero,
  truncateToTokenDecimals,
} from "../../../../domain/finance/exact.ts";
import { toBorrowTransactionFlowReview } from "./review.ts";
import { toBorrowRiskProjection } from "./risk-projection.ts";
import type {
  BorrowActionPreparation,
  BorrowConstraintWarning,
  PreparedActionFacts,
  RepayDraft,
  RepayProjection,
} from "./types.ts";
import { deriveBorrowTokenWalletBalance } from "./wallet-balances.ts";

export const prepareRepayAction = (
  input: RepayDraft
): BorrowActionPreparation<RepayProjection> => {
  const { address, amount, context, repayAll, tokenBalances } = input;
  const { action, debtBalance, position } = context;
  const requestedAmount = repayAll
    ? debtBalance.balance
    : truncateToTokenDecimals(amount, position.market.loanToken.decimals);
  const effectiveAmount = requestedAmount;
  const walletBalance = deriveBorrowTokenWalletBalance({
    balances: tokenBalances ?? [],
    network: position.market.network,
    token: position.market.loanToken,
  });
  const repayUsd = effectiveAmount.multipliedBy(
    position.market.loanTokenPriceUsd
  );
  const remainingDebt = BigNumber.maximum(
    debtBalance.balance.minus(effectiveAmount),
    exactZero()
  );
  const assessment = position.risk.assess([
    {
      amount: effectiveAmount,
      marketId: action.args.marketId,
      type: "repay",
    },
  ]);
  const { loanTokenPriceUsd } = position.market;
  const existingDebtUsd = getDebtUsd({ debtBalance, loanTokenPriceUsd });
  // Keep the snapshot as the baseline. A full repayment clears even interest
  // dust, while the API's cent rounding cannot erase a remaining token amount.
  const debtAfter = () => {
    if (remainingDebt.isZero()) return exactZero();
    if (!loanTokenPriceUsd.gt(0)) return null;
    const remainingUsd = existingDebtUsd.minus(repayUsd);
    return remainingUsd.gt(0)
      ? remainingUsd
      : remainingDebt.multipliedBy(loanTokenPriceUsd);
  };
  const projectedDebtUsd = debtAfter();
  const risk = toBorrowRiskProjection({
    current: position.risk.current,
    projected: assessment.projection,
  });
  const projection: RepayProjection = {
    _tag: "Repay",
    amount,
    effectiveAmount,
    financials: {
      existingDebtUsd,
      projectedDebtUsd,
    },
    remainingDebt,
    repayAll,
    repayUsd,
    risk,
  };

  if (!repayAll && !effectiveAmount.gt(0)) {
    return { _tag: "Idle", projection };
  }

  const warnings: BorrowConstraintWarning[] = [];
  if (effectiveAmount.gt(debtBalance.balance)) {
    warnings.push("AmountExceedsPositionBalance");
  }
  if (tokenBalances && effectiveAmount.gt(walletBalance.amountValue)) {
    warnings.push("AmountExceedsWalletBalance");
  }
  if (
    isDebtBelowMarketMinimum({
      debt: remainingDebt,
      minimum: position.market.minLoan ?? exactZero(),
    })
  ) {
    warnings.push("RemainingDebtBelowMarketMinimum");
  }

  const facts: PreparedActionFacts = {
    _tag: "Repay",
    address,
    amount: effectiveAmount,
    amountUsd: repayUsd,
    debtBalance: { before: debtBalance.balance, after: remainingDebt },
    existingDebtUsd,
    integrationId: position.integration.id,
    loanTokenAddress: action.args.tokenAddress,
    loanTokenSymbol: debtBalance.tokenSymbol,
    marketId: action.args.marketId,
    marketLabel: getBorrowMarketPairLabel(position.market),
    network: position.market.network,
    projectedDebtUsd,
    providerName: position.integration.name,
    repayAll,
    risk,
    riskVerdict: assessRiskGate(assessment),
    warnings,
  };

  return {
    _tag: "Ready",
    projection,
    review: toBorrowTransactionFlowReview(facts),
    warnings,
  };
};
