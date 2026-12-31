import { Schema } from "effect";

/**
 * The Borrow Constraint Warning the Risk Gate raises: past a limit but not
 * surely rejected, or added risk it can't project on a position already in
 * caution or danger.
 */
export const RiskGateWarning = Schema.Literals([
  "RiskCapacityExceeded",
  "RiskUnavailable",
]);
export type RiskGateWarning = typeof RiskGateWarning.Type;

/** The protocol limit a blocked change would cross. */
const RiskGateBlockReason = Schema.Literals(["healthFactor", "ltv"]);
export type RiskGateBlockReason = typeof RiskGateBlockReason.Type;

/** The Risk Gate's decision on a proposed Borrow change. */
export const RiskGateVerdict = Schema.Union([
  Schema.TaggedStruct("Allow", {}),
  Schema.TaggedStruct("Warn", { warnings: Schema.Array(RiskGateWarning) }),
  Schema.TaggedStruct("Block", { reason: RiskGateBlockReason }),
]);
export type RiskGateVerdict = typeof RiskGateVerdict.Type;
