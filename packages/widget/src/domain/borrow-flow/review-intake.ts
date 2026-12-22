import { Schema } from "effect";

import { ActionCommand } from "../borrow/action-command.ts";
import { CollateralToken } from "../borrow/collateral-token.ts";
import { Integration } from "../borrow/integration.ts";
import { Market } from "../borrow/market.ts";
import { BorrowNetwork } from "../borrow/network.ts";

/** The Borrow Constraint Warnings a Review lists (the Risk Gate's among them). */
const BorrowConstraintWarning = Schema.Literals([
  "AmountExceedsAvailableLiquidity",
  "AmountExceedsPositionBalance",
  "AmountExceedsWalletBalance",
  "ProjectedDebtBelowMarketMinimum",
  "RemainingDebtBelowMarketMinimum",
  "RiskCapacityExceeded",
  "RiskUnavailable",
]);

const common = {
  marketLabel: Schema.String,
  network: BorrowNetwork,
  providerName: Schema.String,
  warnings: Schema.Array(BorrowConstraintWarning),
};

const availableRisk = {
  currentHealthFactor: Schema.optionalKey(Schema.String),
  currentLtv: Schema.optionalKey(Schema.String),
  maxLtv: Schema.optionalKey(Schema.String),
  projectedHealthFactor: Schema.optionalKey(Schema.String),
  projectedLtv: Schema.String,
  /** Projected from display prices, with no protocol figure behind it. */
  riskIsEstimate: Schema.optionalKey(Schema.Literal(true)),
  riskStatus: Schema.Literal("available"),
};

const unavailableRisk = { riskStatus: Schema.Literal("unavailable") };

// Supply alone needs no position read. Missing totals never mean zero.
const openPositionFinancials = {
  existingCollateralUsd: Schema.NullOr(Schema.String),
  existingDebtUsd: Schema.NullOr(Schema.String),
  projectedCollateralUsd: Schema.NullOr(Schema.String),
  projectedDebtUsd: Schema.NullOr(Schema.String),
};

// The affected reserve's token balance, separate from pooled risk totals.
const balanceChange = Schema.Struct({
  before: Schema.String,
  after: Schema.String,
});

/** The requested borrow is net; debt opens at the gross principal. */
const origination = {
  debtPrincipalAmount: Schema.String,
  loanTokenPriceUsd: Schema.String,
  originationFeeAmount: Schema.String,
};

const suppliedCollateral = {
  collateralAmount: Schema.String,
  collateralFeeAmount: Schema.String,
  collateralTokenSymbol: Schema.String,
  effectiveCollateralAmount: Schema.String,
};

/** One action's summary, with the risk available and without it. */
const withRisk = <const Fields extends Schema.Struct.Fields>(fields: Fields) =>
  [
    Schema.Struct({ ...common, ...availableRisk, ...fields }),
    Schema.Struct({ ...common, ...unavailableRisk, ...fields }),
  ] as const;

/**
 * What Review shows of a prepared Borrow action: its market, the amounts it
 * moves and the position it projects, as exact decimal strings.
 */
export const BorrowReviewSummary = Schema.Union([
  ...withRisk({
    ...openPositionFinancials,
    ...origination,
    action: Schema.Literal("borrow"),
    borrowAmount: Schema.String,
    loanTokenSymbol: Schema.String,
  }),
  ...withRisk({
    ...openPositionFinancials,
    ...origination,
    ...suppliedCollateral,
    action: Schema.Literal("borrowAndSupply"),
    borrowAmount: Schema.String,
    loanTokenSymbol: Schema.String,
  }),
  ...withRisk({
    ...openPositionFinancials,
    ...suppliedCollateral,
    action: Schema.Literal("supply"),
    amountUsd: Schema.String,
  }),
  ...withRisk({
    action: Schema.Literal("repay"),
    amountUsd: Schema.String,
    debtBalance: balanceChange,
    borrowAmount: Schema.String,
    existingDebtUsd: Schema.String,
    loanTokenSymbol: Schema.String,
    projectedDebtUsd: Schema.NullOr(Schema.String),
  }),
  ...withRisk({
    action: Schema.Literal("withdraw"),
    amountUsd: Schema.String,
    suppliedBalance: balanceChange,
    collateralAmount: Schema.String,
    collateralTokenSymbol: Schema.String,
    existingCollateralUsd: Schema.String,
    projectedCollateralUsd: Schema.NullOr(Schema.String),
  }),
  ...withRisk({
    action: Schema.Literals(["disableCollateral", "enableCollateral"]),
    collateralTokenSymbol: Schema.String,
    existingCollateralUsd: Schema.String,
    projectedCollateralUsd: Schema.NullOr(Schema.String),
  }),
]);

/** The Risk Gate's verdict on the prepared action (`RiskGateVerdict`). */
const RiskGateVerdict = Schema.Union([
  Schema.TaggedStruct("Allow", {}),
  Schema.TaggedStruct("Warn", {
    warnings: Schema.Array(
      Schema.Literals(["RiskCapacityExceeded", "RiskUnavailable"])
    ),
  }),
  Schema.TaggedStruct("Block", {
    reason: Schema.Literals(["healthFactor", "ltv"]),
  }),
]);

/**
 * A prepared Borrow action as Review shows and confirms it: the command
 * that creates it, the Risk Gate's verdict at preparation (Review never
 * re-derives it) and its summary.
 */
export const BorrowReview = Schema.Struct({
  command: ActionCommand,
  riskVerdict: RiskGateVerdict,
  summary: BorrowReviewSummary,
});
export type BorrowReview = typeof BorrowReview.Type;

/**
 * An integration as a flow carries it: its networks as read, since the
 * API's tolerant decoding of them has no encoding.
 */
const FlowIntegration = Schema.Struct({
  ...Integration.fields,
  networks: Schema.toType(Integration.fields.networks),
});

/**
 * What the Borrow entry's details described when the flow started. The
 * flow's details keep describing this market even if the catalog later
 * drops it or the entry form changes its selection.
 */
export const BorrowEntryFlowDetails = Schema.Struct({
  collateralToken: Schema.NullOr(CollateralToken),
  integration: Schema.NullOr(FlowIntegration),
  market: Market,
});
export type BorrowEntryFlowDetails = typeof BorrowEntryFlowDetails.Type;

/** The Borrow entry's intake: the prepared action and its market's details. */
export const BorrowEntryReviewIntake = Schema.Struct({
  review: BorrowReview,
  details: BorrowEntryFlowDetails,
});
export type BorrowEntryReviewIntake = typeof BorrowEntryReviewIntake.Type;

/** The Borrow entry Review's search field: the intake as a JSON string. */
export const BorrowEntryReviewIntakeSearch = Schema.fromJsonString(
  Schema.toCodecJson(BorrowEntryReviewIntake)
);

/** A market position Review's search field: its action as a JSON string. */
export const BorrowPositionReviewIntakeSearch = Schema.fromJsonString(
  Schema.toCodecJson(BorrowReview)
);
