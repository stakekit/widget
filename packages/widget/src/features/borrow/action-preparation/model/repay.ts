import BigNumber from "bignumber.js";

import { getDebtUsd } from "../../../../domain/borrow/collateral-state.ts";
import { getBorrowMarketPairLabel } from "../../../../domain/borrow/market.ts";
import { isDebtBelowMarketMinimum } from "../../../../domain/borrow/minimum-debt.ts";
import {
  exactZero,
  truncateToTokenDecimals,
} from "../../../../domain/finance/exact.ts";
import { toBorrowTransactionFlowReview } from "./review.ts";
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
  // Repaying more than is owed takes only the debt.
  const effectiveAmount = BigNumber.minimum(
    requestedAmount,
    debtBalance.balance
  );
  const walletBalance = deriveBorrowTokenWalletBalance({
    balances: tokenBalances ?? [],
    network: position.market.network,
    token: position.market.loanToken,
  });
  const { loanTokenPriceUsd } = position.market;
  const repayUsd = requestedAmount.multipliedBy(loanTokenPriceUsd);
  const effectiveUsd = effectiveAmount.multipliedBy(loanTokenPriceUsd);
  const remainingDebt = debtBalance.balance.minus(effectiveAmount);
  const proposal = position.risk.propose([
    {
      amount: effectiveAmount,
      marketId: action.args.marketId,
      type: "repay",
    },
  ]);
  const existingDebtUsd = getDebtUsd({ debtBalance, loanTokenPriceUsd });
  // Keep the snapshot as the baseline. A full repayment clears even interest
  // dust, while the API's cent rounding cannot erase a remaining token amount.
  const debtAfter = () => {
    if (remainingDebt.isZero()) return exactZero();
    if (!loanTokenPriceUsd.gt(0)) return null;
    const remainingUsd = existingDebtUsd.minus(effectiveUsd);
    return remainingUsd.gt(0)
      ? remainingUsd
      : remainingDebt.multipliedBy(loanTokenPriceUsd);
  };
  const projectedDebtUsd = debtAfter();
  const risk = { current: position.risk.current, proposal };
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
  if (requestedAmount.gt(debtBalance.balance)) {
    warnings.push("AmountExceedsPositionBalance");
  }
  if (tokenBalances && requestedAmount.gt(walletBalance.amountValue)) {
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
    amountUsd: effectiveUsd,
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
    requestedAmount,
    risk,
    warnings,
  };

  return {
    _tag: "Ready",
    projection,
    review: toBorrowTransactionFlowReview(facts),
    warnings,
  };
};
