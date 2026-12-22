import { Schema, Struct } from "effect";

import * as BorrowApi from "../../generated/api/borrow.ts";
import {
  ExactBaseUnitAmount,
  ExactDecimal,
  NonNegativeExactDecimal,
} from "../finance/scalars.ts";
import { CollateralToken } from "./collateral-token.ts";
import { decodeTokenId, IntegrationId, MarketId } from "./ids.ts";
import { BorrowNetwork } from "./network.ts";
import { NonNegativeRiskValue, RiskRatio } from "./risk-values.ts";
import { BorrowToken } from "./token.ts";

// oxlint-disable-next-line widget/no-financial-finite-from-string -- integer basis-point count, not a token amount
const OriginationFeeBps = Schema.FiniteFromString.check(
  Schema.isInt(),
  Schema.isGreaterThanOrEqualTo(0),
  Schema.isLessThan(10_000)
);

export const Market = Schema.Struct({
  ...Struct.pick(BorrowApi.MarketDto.fields, [
    "type",
    "poolAddress",
    "isBorrowEnabled",
    "originationFeeWrapperAddress",
  ]),
  availableLiquidity: ExactDecimal,
  availableLiquidityRaw: ExactBaseUnitAmount,
  blueBundleOriginationFeeBps: Schema.NullOr(OriginationFeeBps),
  borrowRate: ExactDecimal,
  collateralTokens: Schema.Array(CollateralToken),
  id: MarketId,
  integrationId: IntegrationId,
  loanToken: BorrowToken,
  loanTokenPriceUsd: NonNegativeExactDecimal,
  minLoan: Schema.NullOr(NonNegativeRiskValue),
  network: BorrowNetwork,
  originationFeeBps: OriginationFeeBps,
  // oxlint-disable-next-line widget/no-financial-finite-from-string -- integer basis-point count, not a token amount
  supplyCollateralFeeBps: Schema.FiniteFromString.check(
    Schema.isInt(),
    Schema.isGreaterThanOrEqualTo(0),
    Schema.isLessThanOrEqualTo(500)
  ),
  totalBorrow: ExactDecimal,
  totalBorrowRaw: ExactBaseUnitAmount,
  totalSupply: ExactDecimal,
  totalSupplyRaw: ExactBaseUnitAmount,
  utilizationRate: RiskRatio,
});
export type Market = typeof Market.Type;

/** Which markets the catalog lists: every supported market or only project-enabled ones. */
export type BorrowMarketsScope = "all" | "enabled";

// Below this, a meaningful borrow would exhaust the market and its rate is noise.
const MIN_LISTED_LIQUIDITY_USD = 10_000;
// Rates above 100% come from markets pinned at full utilization.
const MAX_LISTED_BORROW_RATE = 1;
// Below this, a collateral backs almost no debt (e.g. Aave's 0.05% syrupUSDT).
const MIN_LISTED_COLLATERAL_MAX_LTV = 0.01;

export const getMarketAvailableLiquidityUsd = (market: Market) =>
  market.availableLiquidity.multipliedBy(market.loanTokenPriceUsd);

/** Collateral offered for new borrows: excludes near-zero LTV and the loan token itself. */
export const getListedCollateralTokens = (market: Market) => {
  const loanTokenId = decodeTokenId(market.loanToken);

  return market.collateralTokens.filter(
    (collateralToken) =>
      collateralToken.maxLtv.gte(MIN_LISTED_COLLATERAL_MAX_LTV) &&
      decodeTokenId(collateralToken.token) !== loanTokenId
  );
};

/** Whether a borrow can start in the market at all. */
export const isOpenBorrowMarket = (market: Market) =>
  market.isBorrowEnabled && getListedCollateralTokens(market).length > 0;

/** Markets offered for new borrows. Unpriced loan tokens count as no liquidity. */
export const isListedBorrowMarket = (market: Market) =>
  isOpenBorrowMarket(market) &&
  getMarketAvailableLiquidityUsd(market).gte(MIN_LISTED_LIQUIDITY_USD) &&
  market.borrowRate.lte(MAX_LISTED_BORROW_RATE);

// Only isolated markets have a single collateral; pool markets list every
// eligible collateral, so naming one of them would invent a pair.
export const getBorrowMarketPairLabel = (market: Market) => {
  const collateralToken =
    market.type === "isolated" ? market.collateralTokens[0] : undefined;

  return collateralToken
    ? `${collateralToken.token.symbol} / ${market.loanToken.symbol}`
    : market.loanToken.symbol;
};
