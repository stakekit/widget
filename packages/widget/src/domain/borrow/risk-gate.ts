/**
 * The Borrow Constraint Warning the Risk Gate raises: past a limit but not
 * surely rejected, or added risk it can't project on a position already in
 * caution or danger.
 */
export type RiskGateWarning = "RiskCapacityExceeded" | "RiskUnavailable";

/** The protocol limit a blocked change would cross. */
export type RiskGateBlockReason = "healthFactor" | "ltv";

/** The Risk Gate's decision on a proposed Borrow change. */
export type RiskGateVerdict =
  | { readonly _tag: "Allow" }
  | {
      readonly _tag: "Warn";
      readonly warnings: ReadonlyArray<RiskGateWarning>;
    }
  | { readonly _tag: "Block"; readonly reason: RiskGateBlockReason };
