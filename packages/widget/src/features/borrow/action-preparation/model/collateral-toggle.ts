import { decodeTokenId } from "../../../../domain/borrow/ids.ts";
import { getBorrowMarketPairLabel } from "../../../../domain/borrow/market.ts";
import { assessRiskGate } from "../../../../domain/borrow/risk-gate.ts";
import { toBorrowTransactionFlowReview } from "./review.ts";
import { projectedTotals, toBorrowRiskProjection } from "./risk-projection.ts";
import type {
  BorrowActionPreparation,
  CollateralToggleIntent,
  CollateralToggleProjection,
} from "./types.ts";

export const prepareCollateralToggleAction = (
  input: CollateralToggleIntent
): BorrowActionPreparation<CollateralToggleProjection> => {
  const { address, context } = input;
  const { action, position, supplyBalance } = context;
  const assessment = position.risk.assess([
    {
      tokenId: decodeTokenId({
        address: action.args.tokenAddress,
        symbol: supplyBalance.tokenSymbol,
      }),
      type: context.type,
    },
  ]);
  const existingCollateralUsd =
    position.risk.current.totalCollateralUsd ??
    position.metrics.totalCollateralUsd;
  const risk = toBorrowRiskProjection({
    current: position.risk.current,
    projected: assessment.projection,
  });
  const projection: CollateralToggleProjection = {
    _tag: "CollateralToggle",
    financials: { existingCollateralUsd },
    risk,
  };
  const riskVerdict = assessRiskGate(assessment);
  const warnings = riskVerdict._tag === "Warn" ? riskVerdict.warnings : [];

  return {
    _tag: "Ready",
    projection,
    review: toBorrowTransactionFlowReview({
      _tag:
        context.type === "disableCollateral"
          ? "DisableCollateral"
          : "EnableCollateral",
      address,
      collateralTokenAddress: action.args.tokenAddress,
      collateralTokenSymbol: supplyBalance.tokenSymbol,
      existingCollateralUsd,
      projectedCollateralUsd:
        projectedTotals(assessment.projection)?.totalCollateralUsd ?? null,
      integrationId: position.integration.id,
      marketId: action.args.marketId,
      marketLabel: getBorrowMarketPairLabel(position.market),
      network: position.market.network,
      providerName: position.integration.name,
      risk,
      riskVerdict,
      warnings,
    }),
    warnings,
  };
};
