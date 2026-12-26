import BigNumber from "bignumber.js";

import { decodeTokenId } from "../../../../domain/borrow/ids.ts";
import { getBorrowMarketPairLabel } from "../../../../domain/borrow/market.ts";
import { assessRiskGate } from "../../../../domain/borrow/risk-gate.ts";
import {
  exactZero,
  truncateToTokenDecimals,
} from "../../../../domain/finance/exact.ts";
import { toBorrowTransactionFlowReview } from "./review.ts";
import { projectedTotals, toBorrowRiskProjection } from "./risk-projection.ts";
import type {
  BorrowActionPreparation,
  BorrowConstraintWarning,
  WithdrawDraft,
  WithdrawProjection,
} from "./types.ts";

export const prepareWithdrawAction = (
  input: WithdrawDraft
): BorrowActionPreparation<WithdrawProjection> => {
  const { address, amount, context, token } = input;
  const { position } = context;
  const executableAmount = truncateToTokenDecimals(
    amount,
    token.collateralToken.token.decimals
  );
  const withdrawUsd = executableAmount.multipliedBy(
    token.collateralToken.priceUsd
  );
  const currentCollateralUsd =
    position.risk.current.totalCollateralUsd ??
    position.metrics.totalCollateralUsd;
  const assessment = position.risk.assess([
    {
      amount: executableAmount,
      tokenId: decodeTokenId(token.collateralToken.token),
      type: "withdraw",
    },
  ]);
  const projectedCollateralUsd =
    projectedTotals(assessment.projection)?.totalCollateralUsd ?? null;
  const risk = toBorrowRiskProjection({
    current: position.risk.current,
    projected: assessment.projection,
  });
  const projection: WithdrawProjection = {
    _tag: "Withdraw",
    amount: executableAmount,
    financials: {
      existingCollateralUsd: currentCollateralUsd,
      projectedCollateralUsd,
    },
    risk,
    withdrawUsd,
  };

  if (!executableAmount.gt(0)) {
    return { _tag: "Idle", projection };
  }

  const warnings: BorrowConstraintWarning[] = [];
  if (executableAmount.gt(token.availableAmount)) {
    warnings.push("AmountExceedsPositionBalance");
  }
  const riskVerdict = assessRiskGate(assessment);
  if (riskVerdict._tag === "Warn") {
    warnings.push(...riskVerdict.warnings);
  }

  return {
    _tag: "Ready",
    projection,
    review: toBorrowTransactionFlowReview({
      _tag: "Withdraw",
      address,
      amount: executableAmount,
      amountUsd: withdrawUsd,
      suppliedBalance: {
        before: token.supplyBalance.balance,
        after: BigNumber.maximum(
          token.supplyBalance.balance.minus(executableAmount),
          exactZero()
        ),
      },
      collateralTokenAddress: token.action.args.tokenAddress,
      collateralTokenSymbol: token.supplyBalance.tokenSymbol,
      existingCollateralUsd: currentCollateralUsd,
      integrationId: position.integration.id,
      marketId: token.action.args.marketId,
      marketLabel: getBorrowMarketPairLabel(position.market),
      network: position.market.network,
      projectedCollateralUsd,
      providerName: position.integration.name,
      risk,
      riskVerdict,
      warnings,
    }),
    warnings,
  };
};
