import { describe, expect, it } from "vitest";

import type { YieldPendingActionType } from "../../../src/domain/earn/action-models.ts";
import type { YieldBalanceType } from "../../../src/domain/earn/balance.ts";
import {
  getPendingActionUrgency,
  getPositionAttention,
  getPositionCallout,
  toInactiveValidatorStatus,
} from "../../../src/domain/portfolio/position-callout.ts";

type ValidatorStatus = "active" | "jailed" | "inactive" | "deactivating";

const pendingAction = (
  type: YieldPendingActionType,
  balanceType: YieldBalanceType,
  validatorStatus: ValidatorStatus | null = null
) => ({
  type,
  balance: {
    isEncrypted: false,
    type: balanceType,
    ...(validatorStatus === null
      ? {}
      : { validator: { status: validatorStatus } }),
  },
});

describe("Pending Action urgency", () => {
  it("leaves a Redelegation from an earning validator optional", () => {
    for (const status of ["active", "deactivating"] as const) {
      expect(
        getPendingActionUrgency(pendingAction("RESTAKE", "active", status))
      ).toBeNull();
    }
  });

  it("requires a Redelegation away from a Non-earning Validator", () => {
    for (const status of ["jailed", "inactive"] as const) {
      expect(
        getPendingActionUrgency(pendingAction("RESTAKE", "active", status))
      ).toBe("required");
    }
  });

  it("still requires recovering stuck shares on a locked balance", () => {
    expect(getPendingActionUrgency(pendingAction("RESTAKE", "locked"))).toBe(
      "required"
    );
  });

  it("needs nothing of a healthy staked position offering a Redelegation", () => {
    const attention = getPositionAttention({
      balanceTypes: ["active", "claimable"],
      pendingActions: [
        pendingAction("RESTAKE", "active", "active"),
        pendingAction("RESTAKE_REWARDS", "claimable"),
      ],
    });

    expect(attention.requiredAction).toBeNull();
  });

  it("needs nothing of a staked position offering to wrap or unwrap it", () => {
    const attention = getPositionAttention({
      balanceTypes: ["active"],
      pendingActions: [
        pendingAction("WRAP", "active"),
        pendingAction("UNWRAP", "active"),
      ],
    });

    expect(attention.requiredAction).toBeNull();
  });

  it("calls out the jailed validator a required Redelegation moves away from", () => {
    const attention = getPositionAttention({
      balanceTypes: ["active", "claimable"],
      pendingActions: [
        pendingAction("RESTAKE", "active", "jailed"),
        pendingAction("CLAIM_REWARDS", "claimable"),
      ],
    });

    expect(attention.requiredAction).not.toBeNull();
    expect(
      getPositionCallout({
        attention,
        inactiveValidator: toInactiveValidatorStatus([{ status: "jailed" }]),
      })
    ).toBe("validatorsJailed");
  });

  it("finds the jailed validator past one of unknown status", () => {
    expect(toInactiveValidatorStatus([{}, { status: "jailed" }])).toBe(
      "jailed"
    );
  });

  it("calls out the validator that requires the Redelegation, past one merely not active", () => {
    expect(
      toInactiveValidatorStatus([
        { status: "deactivating" },
        { status: "jailed" },
      ])
    ).toBe("jailed");
    expect(toInactiveValidatorStatus([{ status: "deactivating" }])).toBe(
      "other"
    );
  });
});
