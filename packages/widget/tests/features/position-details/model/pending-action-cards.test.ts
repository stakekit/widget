import { describe, expect, it } from "vitest";

import type { YieldPendingActionType } from "../../../../src/domain/earn/action-models.ts";
import type { YieldBalanceType } from "../../../../src/domain/earn/balance.ts";
import {
  getPendingActionCards,
  type PendingActionCard,
} from "../../../../src/features/position-details/model/pending-action-cards.ts";

const balance = (
  type: YieldBalanceType,
  validatorStatus: "active" | "jailed" | null = null
) => ({
  isEncrypted: false,
  type,
  ...(validatorStatus === null
    ? {}
    : { validator: { status: validatorStatus } }),
});

type Offer = {
  readonly id: string;
  readonly pendingAction: { readonly type: YieldPendingActionType };
  readonly yieldBalance: ReturnType<typeof balance>;
};

const offer = (
  id: string,
  type: YieldPendingActionType,
  yieldBalance: Offer["yieldBalance"]
): Offer => ({ id, pendingAction: { type }, yieldBalance });

const shape = (cards: ReadonlyArray<PendingActionCard<Offer>>) =>
  cards.map((card) => ({
    balance: card.balance.type,
    buttons: card.buttons.map(({ id }) => id),
    rows: card.rows.map(({ id }) => id),
    emphasis: card.emphasis,
  }));

describe("Pending action cards", () => {
  it("gives each balance one card holding every action it offers, the claim's leading", () => {
    const staked = balance("active", "active");
    const rewards = balance("claimable");

    expect(
      shape(
        getPendingActionCards([
          offer("redelegate", "RESTAKE", staked),
          offer("claim", "CLAIM_REWARDS", rewards),
          offer("restake", "RESTAKE_REWARDS", rewards),
        ])
      )
    ).toEqual([
      {
        balance: "claimable",
        buttons: ["claim", "restake"],
        rows: [],
        emphasis: "primary",
      },
      {
        balance: "active",
        buttons: ["redelegate"],
        rows: [],
        emphasis: null,
      },
    ]);
  });

  it("leads with a Redelegation away from a Non-earning Validator, as a warning", () => {
    const staked = balance("active", "jailed");
    const rewards = balance("claimable");

    expect(
      shape(
        getPendingActionCards([
          offer("claim", "CLAIM_REWARDS", rewards),
          offer("redelegate", "RESTAKE", staked),
        ])
      )
    ).toEqual([
      {
        balance: "active",
        buttons: ["redelegate"],
        rows: [],
        emphasis: "warning",
      },
      { balance: "claimable", buttons: ["claim"], rows: [], emphasis: null },
    ]);
  });

  it.each([
    ["after", ["claim", "withdraw", "redelegate"]],
    ["before", ["redelegate", "claim", "withdraw"]],
  ] as const)(
    "warns of a Redelegation away from a Non-earning Validator even when a payout leads, listed %s it",
    (_order, ids) => {
      const staked = balance("active", "jailed");
      const withdrawable = balance("withdrawable");
      const rewards = balance("claimable");
      const offers = {
        claim: offer("claim", "CLAIM_REWARDS", rewards),
        redelegate: offer("redelegate", "RESTAKE", staked),
        withdraw: offer("withdraw", "WITHDRAW", withdrawable),
      };

      expect(shape(getPendingActionCards(ids.map((id) => offers[id])))).toEqual(
        [
          {
            balance: "withdrawable",
            buttons: ["withdraw"],
            rows: [],
            emphasis: "primary",
          },
          {
            balance: "active",
            buttons: ["redelegate"],
            rows: [],
            emphasis: "warning",
          },
          {
            balance: "claimable",
            buttons: ["claim"],
            rows: [],
            emphasis: null,
          },
        ]
      );
    }
  );

  it("lists an action a balance offers more than once as rows, one each", () => {
    const unstaked = balance("withdrawable");

    expect(
      shape(
        getPendingActionCards([
          offer("withdraw-a", "WITHDRAW", unstaked),
          offer("merge", "MERGE", unstaked),
          offer("withdraw-b", "WITHDRAW", unstaked),
        ])
      )
    ).toEqual([
      {
        balance: "withdrawable",
        buttons: ["merge"],
        rows: ["withdraw-a", "withdraw-b"],
        emphasis: "primary",
      },
    ]);
  });

  it("keeps the API's order and leads with nothing when every action is optional", () => {
    const entering = balance("entering");
    const staked = balance("active", "active");

    expect(
      shape(
        getPendingActionCards([
          offer("cancel", "CANCEL_PENDING", entering),
          offer("redelegate", "RESTAKE", staked),
        ])
      )
    ).toEqual([
      { balance: "entering", buttons: ["cancel"], rows: [], emphasis: null },
      { balance: "active", buttons: ["redelegate"], rows: [], emphasis: null },
    ]);
  });
});
