import BigNumber from "bignumber.js";

import { decodeTokenId } from "../../../../domain/borrow/ids.ts";
import { getBorrowMarketPairLabel } from "../../../../domain/borrow/market.ts";
import {
  exactZero,
  truncateToTokenDecimals,
} from "../../../../domain/finance/exact.ts";
import { toBorrowTransactionFlowReview } from "./review.ts";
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
  const currentCollateralUsd = position.risk.totals.collateralUsd;
  const proposal = position.risk.propose([
    {
      amount: executableAmount,
      tokenId: decodeTokenId(token.collateralToken.token),
      type: "withdraw",
    },
  ]);
  const projectedCollateralUsd = proposal.totals.collateralUsd;
  const risk = { current: position.risk.current, proposal };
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
  if (proposal.verdict._tag === "Warn") {
    warnings.push(...proposal.verdict.warnings);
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
      warnings,
    }),
    warnings,
  };
};
