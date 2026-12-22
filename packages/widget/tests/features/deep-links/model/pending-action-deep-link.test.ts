import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { EarnBalance } from "../../../../src/domain/earn/balance.ts";
import { ValidatorAddress } from "../../../../src/domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../../src/domain/portfolio/positions.ts";
import { findPendingActionDeepLinkTarget } from "../../../../src/features/deep-links/model/pending-action-deep-link.ts";
import {
  yieldApiValidatorFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";

const decodeBalanceDataKey = Schema.decodeSync(BalanceDataKey);

describe("findPendingActionDeepLinkTarget", () => {
  const claimAction = (passthrough: string) => ({
    intent: "manage" as const,
    passthrough,
    type: "CLAIM_REWARDS" as const,
  });
  const validatorA = yieldApiValidatorFixture({ address: "validator-a" });
  const validatorB = yieldApiValidatorFixture({ address: "validator-b" });
  const balances = [
    yieldBalanceFixture({
      pendingActions: [claimAction("claim-a")],
      type: "claimable",
      validator: validatorA,
    }),
    yieldBalanceFixture({
      pendingActions: [],
      type: "active",
      validator: validatorB,
    }),
    yieldBalanceFixture({
      pendingActions: [claimAction("claim-b")],
      type: "claimable",
      validator: validatorB,
    }),
  ].map((balance) => Schema.decodeSync(EarnBalance)(balance));

  it("targets the balance matching balanceId even when an earlier balance has the same action", () => {
    const target = findPendingActionDeepLinkTarget({
      balanceId: decodeBalanceDataKey("validator::validator-b"),
      balances,
      pendingActionType: "CLAIM_REWARDS",
      validator: null,
    });

    expect(target?.pendingAction.passthrough).toBe("claim-b");
    expect(target?.balance.validator?.address).toBe("validator-b");
  });

  it("returns no action for an unknown balanceId", () => {
    expect(
      findPendingActionDeepLinkTarget({
        balanceId: decodeBalanceDataKey("validator::unknown"),
        balances,
        pendingActionType: "CLAIM_REWARDS",
        validator: null,
      })
    ).toBeNull();
  });

  it("returns no action when the matching balance lacks the action type", () => {
    expect(
      findPendingActionDeepLinkTarget({
        balanceId: decodeBalanceDataKey("validator::validator-b"),
        balances,
        pendingActionType: "UNLOCK_LOCKED",
        validator: null,
      })
    ).toBeNull();
  });

  it("keeps the first balance with the action when balanceId is absent", () => {
    expect(
      findPendingActionDeepLinkTarget({
        balanceId: null,
        balances,
        pendingActionType: "CLAIM_REWARDS",
        validator: null,
      })?.pendingAction.passthrough
    ).toBe("claim-a");
  });

  it.each(["validator", "validators"] as const)(
    "finds an EVM validator in the balance's %s whatever the link's casing",
    (field) => {
      const validator = yieldApiValidatorFixture({
        address: "0xa6e768fEf2D1aF36c0cfdb276422E7881a83e951",
      });
      const balance = Schema.decodeSync(EarnBalance)(
        yieldBalanceFixture({
          pendingActions: [claimAction("claim-evm")],
          type: "claimable",
          ...(field === "validator"
            ? { validator }
            : { validators: [validator] }),
        })
      );
      expect(
        findPendingActionDeepLinkTarget({
          balanceId: null,
          balances: [balance],
          pendingActionType: "CLAIM_REWARDS",
          validator: ValidatorAddress.make(
            "0xA6E768FEF2D1AF36C0CFDB276422E7881A83E951"
          ),
        })?.pendingAction.passthrough
      ).toBe("claim-evm");
    }
  );
});
