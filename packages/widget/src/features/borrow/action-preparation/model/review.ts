import type BigNumber from "bignumber.js";

import type { CollateralToken } from "../../../../domain/borrow/collateral-token.ts";
import type { TokenAddress } from "../../../../domain/borrow/ids.ts";
import type { Market } from "../../../../domain/borrow/market.ts";
import type { BorrowTransactionFlowReview } from "../../../borrow-transaction-flow/index.ts";
import type {
  BorrowActionRisk,
  OpenPositionFinancialFacts,
  OpenPositionOriginationFacts,
  PreparedActionCommonFacts,
  PreparedActionFacts,
} from "./types.ts";

export const makeOpenPositionFacts = ({
  borrowAmount,
  collateralAmount,
  collateralFeeAmount,
  collateralToken,
  common,
  debtPrincipalAmount,
  effectiveCollateralAmount,
  market,
  originationFeeAmount,
}: {
  readonly borrowAmount: BigNumber;
  readonly collateralAmount: BigNumber;
  readonly collateralFeeAmount: BigNumber;
  readonly collateralToken: CollateralToken;
  readonly common: PreparedActionCommonFacts & OpenPositionFinancialFacts;
  readonly debtPrincipalAmount: BigNumber;
  readonly effectiveCollateralAmount: BigNumber;
  readonly market: Market;
  readonly originationFeeAmount: BigNumber;
}): PreparedActionFacts => {
  const origination = {
    debtPrincipalAmount,
    loanTokenPriceUsd: market.loanTokenPriceUsd,
    originationFeeAmount,
  };

  if (borrowAmount.gt(0) && collateralAmount.gt(0)) {
    return {
      ...common,
      ...origination,
      _tag: "BorrowAndSupply",
      borrowAmount,
      collateralAmount,
      collateralFeeAmount,
      collateralTokenAddress: collateralToken.token.address,
      collateralTokenSymbol: collateralToken.token.symbol,
      effectiveCollateralAmount,
      loanTokenAddress: market.loanToken.address,
      loanTokenSymbol: market.loanToken.symbol,
    };
  }

  if (borrowAmount.gt(0)) {
    return {
      ...common,
      ...origination,
      _tag: "Borrow",
      amount: borrowAmount,
      loanTokenAddress: market.loanToken.address,
      loanTokenSymbol: market.loanToken.symbol,
    };
  }

  return {
    ...common,
    _tag: "Supply",
    amount: collateralAmount,
    amountUsd: collateralAmount.multipliedBy(collateralToken.priceUsd),
    collateralFeeAmount,
    collateralTokenAddress: collateralToken.token.address,
    collateralTokenSymbol: collateralToken.token.symbol,
    effectiveCollateralAmount,
  };
};

const optionalTokenAddress = (tokenAddress: TokenAddress | undefined) =>
  tokenAddress ? { tokenAddress } : {};

const optionalCollateralTokenAddress = (
  collateralTokenAddress: TokenAddress | undefined
) => (collateralTokenAddress ? { collateralTokenAddress } : {});

const getRiskSummary = (
  risk: BorrowActionRisk | null
):
  | {
      readonly currentHealthFactor?: string;
      readonly currentLtv?: string;
      readonly maxLtv?: string;
      readonly projectedHealthFactor?: string;
      readonly projectedLtv: string;
      readonly riskIsEstimate?: true;
      readonly riskStatus: "available";
    }
  | { readonly riskStatus: "unavailable" } => {
  const projected = risk?.proposal.figures;
  if (!risk || !projected) return { riskStatus: "unavailable" };
  const { current } = risk;

  return {
    ...(current?.healthFactor == null
      ? {}
      : { currentHealthFactor: current.healthFactor.toString(10) }),
    ...(current == null ? {} : { currentLtv: current.ltv.toString(10) }),
    ...(projected.maxLtv == null
      ? {}
      : { maxLtv: projected.maxLtv.toString(10) }),
    ...(projected.healthFactor == null
      ? {}
      : { projectedHealthFactor: projected.healthFactor.toString(10) }),
    projectedLtv: projected.ltv.toString(10),
    ...(risk.proposal.isEstimate ? { riskIsEstimate: true as const } : {}),
    riskStatus: "available",
  };
};

const serializeOpenPositionFinancials = (
  facts: OpenPositionFinancialFacts
): { readonly [K in keyof OpenPositionFinancialFacts]: string | null } => ({
  existingCollateralUsd: facts.existingCollateralUsd?.toString(10) ?? null,
  existingDebtUsd: facts.existingDebtUsd?.toString(10) ?? null,
  projectedCollateralUsd: facts.projectedCollateralUsd?.toString(10) ?? null,
  projectedDebtUsd: facts.projectedDebtUsd?.toString(10) ?? null,
});

const serializeOrigination = (
  facts: OpenPositionOriginationFacts
): { readonly [K in keyof OpenPositionOriginationFacts]: string } => ({
  debtPrincipalAmount: facts.debtPrincipalAmount.toString(10),
  loanTokenPriceUsd: facts.loanTokenPriceUsd.toString(10),
  originationFeeAmount: facts.originationFeeAmount.toString(10),
});

const toCommandAndSummary = (
  facts: PreparedActionFacts
): Omit<BorrowTransactionFlowReview, "riskVerdict"> => {
  const commonSummary = {
    marketLabel: facts.marketLabel,
    network: facts.network,
    providerName: facts.providerName,
    warnings: facts.warnings,
    ...getRiskSummary(facts.risk),
  };

  switch (facts._tag) {
    case "Borrow":
      return {
        command: {
          action: "borrow",
          address: facts.address,
          args: {
            amount: facts.amount.toString(10),
            marketId: facts.marketId,
            ...optionalTokenAddress(facts.loanTokenAddress),
          },
          integrationId: facts.integrationId,
        },
        summary: {
          ...commonSummary,
          ...serializeOpenPositionFinancials(facts),
          ...serializeOrigination(facts),
          action: "borrow",
          borrowAmount: facts.amount.toString(10),
          loanTokenSymbol: facts.loanTokenSymbol,
        },
      };
    case "BorrowAndSupply":
      return {
        command: {
          action: "borrow",
          address: facts.address,
          args: {
            amount: facts.borrowAmount.toString(10),
            collateralAmount: facts.collateralAmount.toString(10),
            marketId: facts.marketId,
            ...optionalTokenAddress(facts.loanTokenAddress),
            ...optionalCollateralTokenAddress(facts.collateralTokenAddress),
          },
          integrationId: facts.integrationId,
        },
        summary: {
          ...commonSummary,
          ...serializeOpenPositionFinancials(facts),
          ...serializeOrigination(facts),
          action: "borrowAndSupply",
          borrowAmount: facts.borrowAmount.toString(10),
          collateralAmount: facts.collateralAmount.toString(10),
          collateralFeeAmount: facts.collateralFeeAmount.toString(10),
          collateralTokenSymbol: facts.collateralTokenSymbol,
          effectiveCollateralAmount:
            facts.effectiveCollateralAmount.toString(10),
          loanTokenSymbol: facts.loanTokenSymbol,
        },
      };
    case "Supply":
      return {
        command: {
          action: "supply",
          address: facts.address,
          args: {
            amount: facts.amount.toString(10),
            marketId: facts.marketId,
            ...optionalTokenAddress(facts.collateralTokenAddress),
          },
          integrationId: facts.integrationId,
        },
        summary: {
          ...commonSummary,
          ...serializeOpenPositionFinancials(facts),
          action: "supply",
          collateralAmount: facts.amount.toString(10),
          amountUsd: facts.amountUsd.toString(10),
          collateralFeeAmount: facts.collateralFeeAmount.toString(10),
          collateralTokenSymbol: facts.collateralTokenSymbol,
          effectiveCollateralAmount:
            facts.effectiveCollateralAmount.toString(10),
        },
      };
    case "Repay":
      return {
        command: {
          action: "repay",
          address: facts.address,
          args: {
            marketId: facts.marketId,
            ...(facts.repayAll
              ? { repayAll: true as const }
              : { amount: facts.requestedAmount.toString(10) }),
            tokenAddress: facts.loanTokenAddress,
          },
          integrationId: facts.integrationId,
        },
        summary: {
          ...commonSummary,
          action: "repay",
          amountUsd: facts.amountUsd.toString(10),
          debtBalance: {
            before: facts.debtBalance.before.toString(10),
            after: facts.debtBalance.after.toString(10),
          },
          borrowAmount: facts.amount.toString(10),
          existingDebtUsd: facts.existingDebtUsd.toString(10),
          loanTokenSymbol: facts.loanTokenSymbol,
          projectedDebtUsd: facts.projectedDebtUsd?.toString(10) ?? null,
        },
      };
    case "Withdraw":
      return {
        command: {
          action: "withdraw",
          address: facts.address,
          args: {
            amount: facts.amount.toString(10),
            marketId: facts.marketId,
            tokenAddress: facts.collateralTokenAddress,
          },
          integrationId: facts.integrationId,
        },
        summary: {
          ...commonSummary,
          action: "withdraw",
          amountUsd: facts.amountUsd.toString(10),
          suppliedBalance: {
            before: facts.suppliedBalance.before.toString(10),
            after: facts.suppliedBalance.after.toString(10),
          },
          collateralAmount: facts.amount.toString(10),
          collateralTokenSymbol: facts.collateralTokenSymbol,
          existingCollateralUsd: facts.existingCollateralUsd.toString(10),
          projectedCollateralUsd:
            facts.projectedCollateralUsd?.toString(10) ?? null,
        },
      };
    case "DisableCollateral":
    case "EnableCollateral": {
      const action =
        facts._tag === "DisableCollateral"
          ? ("disableCollateral" as const)
          : ("enableCollateral" as const);

      return {
        command: {
          action,
          address: facts.address,
          args: {
            marketId: facts.marketId,
            tokenAddress: facts.collateralTokenAddress,
          },
          integrationId: facts.integrationId,
        },
        summary: {
          ...commonSummary,
          action,
          collateralTokenSymbol: facts.collateralTokenSymbol,
          existingCollateralUsd: facts.existingCollateralUsd.toString(10),
          projectedCollateralUsd:
            facts.projectedCollateralUsd?.toString(10) ?? null,
        },
      };
    }
  }
};

export const toBorrowTransactionFlowReview = (
  facts: PreparedActionFacts
): BorrowTransactionFlowReview => ({
  ...toCommandAndSummary(facts),
  // A supply without debt can proceed without a position read.
  riskVerdict: facts.risk?.proposal.verdict ?? { _tag: "Allow" },
});
