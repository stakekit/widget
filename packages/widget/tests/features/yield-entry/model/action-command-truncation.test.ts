import BigNumber from "bignumber.js";
import { Result, Schema } from "effect";
import { describe, expect, it } from "vitest";

import {
  getPendingActionStateKey,
  preparePendingActionCommand,
} from "../../../../src/domain/action/action-command.ts";
import { EarnBalance } from "../../../../src/domain/earn/balance.ts";
import type { EarnYield } from "../../../../src/domain/earn/yield-schema.ts";
import { WalletAddress } from "../../../../src/domain/identity/identifiers.ts";
import { projectYieldEntry } from "../../../../src/features/yield-entry/index.ts";
import {
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";
import { entryInput } from "./entry-fixture.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x1234567890123456789012345678901234567890"
);

// Enter amounts project against a 6-decimal token with a balance of 2.
const projectEnter = (
  amount: string,
  selectedYield: EarnYield = yieldApiYieldFixture()
) =>
  projectYieldEntry(
    entryInput({
      amount,
      token: { ...selectedYield.token, decimals: 6 },
      yieldDto: selectedYield,
    })
  );

// Manages a claimable balance, all of it claimable, with the amount typed.
const prepareClaim = ({
  amount,
  balance,
  decimals,
}: {
  readonly amount: string;
  readonly balance: string;
  readonly decimals?: number;
}) => {
  const integration = yieldApiYieldFixture();
  const yieldBalance = Schema.decodeSync(EarnBalance)(
    yieldBalanceFixture({
      address,
      amount: balance,
      pendingActions: [
        {
          intent: "manage" as const,
          passthrough: "claim",
          type: "CLAIM_REWARDS" as const,
          arguments: {
            fields: [
              {
                label: "Amount",
                maximum: balance,
                minimum: "0.1",
                name: "amount" as const,
                required: true,
                type: "string" as const,
              },
            ],
          },
        },
      ],
      token: {
        ...integration.token,
        decimals: decimals ?? integration.token.decimals,
      },
      type: "claimable",
    })
  );
  const pendingAction = yieldBalance.pendingActions[0]!;

  return preparePendingActionCommand({
    additionalAddresses: null,
    address,
    integration,
    pendingAction,
    pendingActionsState: new Map([
      [
        getPendingActionStateKey({
          actionType: pendingAction.type,
          balanceType: yieldBalance.type,
          passthrough: pendingAction.passthrough,
          token: yieldBalance.token,
        }),
        new BigNumber(amount),
      ],
    ]),
    selectedValidators: [],
    yieldBalance,
  });
};

describe("executable token amount truncation", () => {
  it("truncates excess Enter precision and rejects dust that becomes zero", () => {
    const precise = projectEnter("1.123456789");
    expect(precise.form.submission).toMatchObject({
      intake: { request: { arguments: { amount: "1.123456" } } },
    });
    expect(precise.simulations.fee?.arguments?.amount).toBe("1.123456");
    expect(
      projectEnter("0.0000001").form.validation.errors.stakeAmountIsZero
    ).toBe(true);
  });

  it("rejects Enter amounts that fall below the minimum after truncation", () => {
    const selectedYield = yieldApiYieldFixture({
      mechanics: {
        ...yieldApiYieldDtoFixture().mechanics,
        arguments: {
          enter: {
            fields: [
              {
                label: "Amount",
                minimum: "1.123457",
                name: "amount",
                required: true,
                type: "string",
              },
            ],
          },
          exit: { fields: [] },
        },
      },
    });
    const view = projectEnter("1.123456789", selectedYield);

    expect(view.simulations.fee).toBeNull();
    expect(view.form.submission._tag).toBe("Invalid");
    expect(view.form.validation.errors.stakeAmountLessThanMin).toBe(true);
  });

  it("preserves a high-precision Pending Action amount through Manage command construction", () => {
    const preciseAmount = "1.123456789012345678";
    const prepared = prepareClaim({
      amount: preciseAmount,
      balance: preciseAmount,
    });

    expect(Result.getOrThrow(prepared).command.arguments?.amount).toBe(
      preciseAmount
    );
  });

  it("truncates a Pending Action amount to the token's base unit", () => {
    const prepared = prepareClaim({
      amount: "1.123456789",
      balance: "2",
      decimals: 6,
    });

    expect(Result.getOrThrow(prepared).command.arguments?.amount).toBe(
      "1.123456"
    );
  });

  it("rejects a Manage amount that truncates below one base unit", () => {
    const prepared = prepareClaim({
      amount: "0.0000001",
      balance: "1",
      decimals: 6,
    });

    expect(Result.isFailure(prepared)).toBe(true);
  });

  it("sends no amount for a Pending Action that takes none, whatever its balance holds", () => {
    // One withdrawable balance carries a WITHDRAW per stake account, each
    // with its own amount in its passthrough; the balance is their sum.
    const integration = yieldApiYieldFixture();
    const yieldBalance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        address,
        amount: "0.023218103",
        pendingActions: [
          {
            amount: "0.00264645",
            arguments: {
              fields: [
                {
                  label: "Receiver Address",
                  name: "receiverAddress" as const,
                  required: false,
                  type: "string" as const,
                },
              ],
            },
            intent: "manage" as const,
            passthrough: "withdraw-stake-account",
            type: "WITHDRAW" as const,
          },
        ],
        type: "withdrawable",
      })
    );
    const prepared = preparePendingActionCommand({
      additionalAddresses: null,
      address,
      integration,
      pendingAction: yieldBalance.pendingActions[0]!,
      pendingActionsState: new Map(),
      selectedValidators: [],
      yieldBalance,
    });

    expect(Result.getOrThrow(prepared).command.arguments).toEqual({});
    expect(Result.getOrThrow(prepared).amount?.amount.toFixed()).toBe(
      "0.00264645"
    );
  });
});
