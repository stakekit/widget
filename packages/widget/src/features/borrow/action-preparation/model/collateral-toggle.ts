import { decodeTokenId } from "../../../../domain/borrow/ids.ts";
import { getBorrowMarketPairLabel } from "../../../../domain/borrow/market.ts";
import { toBorrowTransactionFlowReview } from "./review.ts";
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
  const proposal = position.risk.propose([
    {
      tokenId: decodeTokenId({
        address: action.args.tokenAddress,
        symbol: supplyBalance.tokenSymbol,
      }),
      type: context.type,
    },
  ]);
  const existingCollateralUsd = position.risk.totals.collateralUsd;
  const risk = { current: position.risk.current, proposal };
  const projection: CollateralToggleProjection = {
    _tag: "CollateralToggle",
    financials: { existingCollateralUsd },
    risk,
  };
  const { verdict } = proposal;
  const warnings = verdict._tag === "Warn" ? verdict.warnings : [];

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
      projectedCollateralUsd: proposal.totals.collateralUsd,
      integrationId: position.integration.id,
      marketId: action.args.marketId,
      marketLabel: getBorrowMarketPairLabel(position.market),
      network: position.market.network,
      providerName: position.integration.name,
      risk,
      warnings,
    }),
    warnings,
  };
};
