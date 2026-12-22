import type BigNumber from "bignumber.js";

import { exactZero } from "../finance/exact.ts";

/**
 * How close a position sits to liquidation: `safe`, `caution` once a modest
 * price move would liquidate it, `danger` once a small one would. Every
 * figure of a position reads in its one band.
 */
export type RiskBand = "safe" | "caution" | "danger";

/** Health factor below which a position is in caution. */
const CAUTION_HEALTH_FACTOR = 1.5;
/** Health factor below which a position is in danger. */
const DANGER_HEALTH_FACTOR = 1.1;
/** Fraction of max LTV from which an LTV is in caution. */
const CAUTION_MAX_LTV_RATIO = 0.9;

/**
 * The band of a position's risk figures; null without debt, as nothing is at
 * risk. The health factor alone decides when there is one: collateral that
 * lends nothing lowers max LTV but still holds off a liquidation, so an LTV
 * past max LTV is no liquidation risk by itself.
 */
export const classifyRiskBand = ({
  healthFactor,
  ltv,
  maxLtv,
}: {
  readonly healthFactor: BigNumber | null;
  readonly ltv: BigNumber | null;
  readonly maxLtv: BigNumber | null;
}): RiskBand | null => {
  if (healthFactor !== null) {
    if (healthFactor.lt(DANGER_HEALTH_FACTOR)) return "danger";
    return healthFactor.lt(CAUTION_HEALTH_FACTOR) ? "caution" : "safe";
  }
  if (!ltv?.gt(0)) return null;

  if (ltv.gte(1) || (maxLtv && ltv.gt(maxLtv))) return "danger";
  return maxLtv && ltv.gte(maxLtv.multipliedBy(CAUTION_MAX_LTV_RATIO))
    ? "caution"
    : "safe";
};

/**
 * The share a collateral's price can fall before the position is liquidated,
 * from its health factor: at 1.25 a 20% drop liquidates it. Zero once the
 * health factor is at or below 1.
 */
export const liquidationPriceDrop = (healthFactor: BigNumber): BigNumber =>
  healthFactor.lte(1)
    ? exactZero()
    : healthFactor.minus(1).dividedBy(healthFactor);
