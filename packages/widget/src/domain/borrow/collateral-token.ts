import { Schema } from "effect";

import { ExactDecimal, NonNegativeExactDecimal } from "../finance/scalars.ts";
import { RiskRatio } from "./risk-values.ts";
import { BorrowToken } from "./token.ts";

export const CollateralToken = Schema.Struct({
  liquidationPenalty: RiskRatio,
  liquidationThreshold: RiskRatio,
  maxLtv: RiskRatio,
  priceUsd: NonNegativeExactDecimal,
  supplyRate: ExactDecimal,
  token: BorrowToken,
});
export type CollateralToken = typeof CollateralToken.Type;
