import type { RiskProjection as DomainRiskProjection } from "../../../../domain/borrow/risk-model.ts";
import type { RiskPosition } from "../../../../domain/borrow/risk-position.ts";
import type { BorrowRiskProjection } from "./types.ts";

/** An unavailable assessment may carry the *current* totals unchanged. Only
 * a missing oracle anchor still supplies the action's display-price deltas. */
export const projectedTotals = (projection: DomainRiskProjection) =>
  projection.status === "available" || projection.reason === "missingRiskAnchor"
    ? projection
    : null;

export const toBorrowRiskProjection = ({
  current,
  projected,
}: {
  readonly current: RiskPosition["current"];
  readonly projected: DomainRiskProjection;
}): BorrowRiskProjection => {
  if (projected.status === "unavailable") {
    return {
      currentLtv: current.status === "available" ? current.ltv : null,
      status: "unavailable",
    };
  }

  return {
    currentHealthFactor:
      current.status === "available" ? current.healthFactor : null,
    currentLtv: current.status === "available" ? current.ltv : null,
    maxLtv: projected.maxLtv,
    projectedHealthFactor: projected.healthFactor,
    projectedLtv: projected.ltv,
    status: "available",
  };
};
