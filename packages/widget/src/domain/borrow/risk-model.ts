import type BigNumber from "bignumber.js";
import { Schema } from "effect";

import { Decimal } from "../finance/scalars.ts";
import { MarketId, TokenId } from "./ids.ts";

export type RiskUnavailableReason =
  | "conflictingParameters"
  | "conflictingCollateralTotal"
  | "conflictingPositionState"
  | "invalidAmount"
  | "missingParameters"
  | "missingPositionState"
  | "missingRiskAnchor"
  | "missingPrice"
  | "unknownCollateral"
  | "unknownMarket";

export type AvailableRiskProjection = {
  readonly borrowCapacityUsd: BigNumber;
  readonly healthFactor: BigNumber | null;
  readonly liquidationCapacityUsd: BigNumber;
  readonly liquidationThreshold: BigNumber | null;
  readonly ltv: BigNumber;
  readonly maxLtv: BigNumber | null;
  readonly status: "available";
  readonly totalCollateralUsd: BigNumber;
  readonly totalDebtUsd: BigNumber;
};

type UnavailableRiskProjection = {
  readonly reason: RiskUnavailableReason;
  readonly status: "unavailable";
  readonly totalCollateralUsd: BigNumber | null;
  readonly totalDebtUsd: BigNumber | null;
};

export type RiskProjection =
  | AvailableRiskProjection
  | UnavailableRiskProjection;

const NonNegativeDecimal = Decimal.check(
  Schema.makeFilter((amount) =>
    amount.isFinite() && amount.isGreaterThanOrEqualTo(0)
      ? true
      : "expected a finite non-negative decimal"
  )
);

const RiskChangeSchema = Schema.Union([
  Schema.Struct({
    amount: NonNegativeDecimal,
    marketId: MarketId,
    type: Schema.Literals(["borrow", "repay"]),
  }),
  Schema.Struct({
    amount: NonNegativeDecimal,
    tokenId: TokenId,
    type: Schema.Literals(["supply", "withdraw"]),
  }),
  Schema.Struct({
    tokenId: TokenId,
    type: Schema.Literals(["disableCollateral", "enableCollateral"]),
  }),
]);

export type RiskChange = typeof RiskChangeSchema.Type;

/** Whether projected debt fits the borrow capacity of projected collateral. */
type RiskCapacity = "withinCapacity" | "exceedsCapacity";

/**
 * The prices a projection rests on: the protocol oracle anchored on the
 * on-chain position, or display prices that can differ from it.
 */
export type RiskPricing = "display" | "oracle";

/**
 * A Risk Position's projection of a proposed change. It describes the change;
 * the Risk Gate decides whether the change may proceed.
 */
export type RiskAssessment = {
  /** The change grows debt; protocols check max LTV only then. */
  readonly addsDebt: boolean;
  readonly capacity: RiskCapacity;
  readonly pricing: RiskPricing;
  readonly projection: RiskProjection;
  /** The change adds debt or removes collateral capacity. */
  readonly riskIncreasing: boolean;
};

export type CollateralDefinition = {
  readonly liquidationThreshold: BigNumber;
  readonly maxLtv: BigNumber;
  readonly priceUsd: BigNumber;
  readonly tokenId: TokenId;
};

export type CollateralExposure = CollateralDefinition & {
  readonly collateralUsd: BigNumber;
  readonly enabled: boolean;
};

export type RiskState = {
  readonly collateral: ReadonlyArray<CollateralExposure>;
  readonly debtUsd: BigNumber;
};

/**
 * Isolated-market collateral valued in loan-token units at the oracle price
 * implied by the current on-chain position snapshot.
 */
export type OracleRiskAnchor = {
  readonly collateralAmount: BigNumber;
  readonly collateralTokenId: TokenId;
  readonly debtAmount: BigNumber;
  readonly liquidationThreshold: BigNumber;
  readonly loanPriceUsd: BigNumber;
  readonly marketId: MarketId;
  readonly oraclePrice: BigNumber;
};

export type RiskValuation =
  | { readonly type: "display" }
  | { readonly anchor: OracleRiskAnchor; readonly type: "oracle" }
  | { readonly type: "unanchored" };

export type RiskStateResult =
  | {
      readonly state: RiskState;
      readonly status: "available";
    }
  | {
      readonly reason: RiskUnavailableReason;
      readonly status: "unavailable";
    };

export const decodeChanges = Schema.decodeUnknownOption(
  Schema.Array(RiskChangeSchema)
);

export const unavailable = ({
  reason,
  totalCollateralUsd,
  totalDebtUsd,
}: {
  readonly reason: RiskUnavailableReason;
  readonly totalCollateralUsd: BigNumber | null;
  readonly totalDebtUsd: BigNumber | null;
}): UnavailableRiskProjection => ({
  reason,
  status: "unavailable",
  totalCollateralUsd,
  totalDebtUsd,
});
