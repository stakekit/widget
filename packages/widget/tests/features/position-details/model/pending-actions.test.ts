import BigNumber from "bignumber.js";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import type { PendingAction } from "../../../../src/domain/earn/action-models.ts";
import { EarnBalance } from "../../../../src/domain/earn/balance.ts";
import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { Prices } from "../../../../src/domain/finance/prices.ts";
import { WalletAddress } from "../../../../src/domain/identity/identifiers.ts";
import { toPositionBalancesByType } from "../../../../src/domain/portfolio/positions.ts";
import {
  enterPendingActionAmount,
  pendingActionDecision,
  type PendingActionAmount,
  positionPendingActions,
  toggleValidator,
  type ValidatorSelection,
} from "../../../../src/features/position-details/model/pending-actions.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";
import { tronStaking, votedBalance } from "../../../support/tron-wallets.ts";

const selectedYield = yieldApiYieldFixture();
const wallet = {
  address: Schema.decodeSync(WalletAddress)(
    "0x1234567890123456789012345678901234567890"
  ),
  additionalAddresses: null,
};

const balanceOf = (overrides: Partial<typeof EarnBalance.Encoded>) =>
  Schema.decodeSync(EarnBalance)(
    yieldBalanceFixture({ token: selectedYield.token, ...overrides })
  );

/** The position's offers with `amounts` entered, valued with `prices`. */
const offersOf = (
  balances: ReadonlyArray<EarnBalance>,
  amounts: ReadonlyArray<PendingActionAmount> = [],
  prices: Prices | null = null
) =>
  positionPendingActions({
    amounts,
    balancesByType: toPositionBalancesByType(
      balances.map((balance) => ({
        ...balance,
        tokenPriceInUsd: new BigNumber(1),
      }))
    ),
    integration: selectedYield,
    prices,
    pricesStatus: prices === null ? "Loading" : "Ready",
  });

const amountAction = (
  passthrough: string,
  limits: { maximum: string; minimum: string }
) => ({
  amount: "1",
  arguments: {
    fields: [
      {
        label: "Amount",
        name: "amount",
        required: true,
        type: "string",
        ...limits,
      },
    ],
  },
  intent: "manage",
  passthrough,
  type: "CLAIM_REWARDS",
});

const validatorsAction = (
  name: "validatorAddress" | "validatorAddresses",
  type: PendingAction["type"] = "CLAIM_REWARDS"
) => ({
  arguments: {
    fields: [{ label: name, name, required: true, type: "string" }],
  },
  intent: "manage",
  passthrough: "needs-validators",
  type,
});

const validatorOf = (address: string, overrides = {}) =>
  Schema.decodeSync(EarnValidator)(
    yieldApiValidatorFixture({ address, ...overrides })
  );

describe("Position pending actions", () => {
  it("keeps colliding server actions in independent amount slots", () => {
    const balance = balanceOf({
      amount: "10",
      pendingActions: [
        amountAction("claim-rewards", { maximum: "1", minimum: "0" }),
        amountAction("claim-rewards-second-tranche", {
          maximum: "6",
          minimum: "5",
        }),
      ],
    });
    const [first, second] = offersOf([balance]);
    if (!first || !second) throw new Error("Expected two offers");
    expect(first.key).not.toBe(second.key);

    const amounts = [first, second].reduce<ReadonlyArray<PendingActionAmount>>(
      (entered, offer) =>
        enterPendingActionAmount({
          amount: "4",
          amounts: entered,
          key: offer.key,
          offers: [first, second],
        }),
      []
    );
    const entered = offersOf([balance], amounts);

    expect(entered.map((offer) => offer.amount?.toFixed())).toEqual(["4", "4"]);
    expect(entered.map((offer) => offer.validation)).toEqual([
      "AboveMaximum",
      "BelowMinimum",
    ]);
    // Out of range, neither starts.
    expect(
      entered.map(
        (offer) =>
          pendingActionDecision({
            integration: selectedYield,
            offer,
            upToDate: true,
            validators: null,
            wallet,
          })._tag
      )
    ).toEqual(["Unavailable", "Unavailable"]);
    // In range, the second starts with its own amount.
    const inRange = enterPendingActionAmount({
      amount: "5",
      amounts,
      key: second.key,
      offers: entered,
    });
    expect(
      pendingActionDecision({
        integration: selectedYield,
        offer: offersOf([balance], inRange)[1],
        upToDate: true,
        validators: null,
        wallet,
      })
    ).toMatchObject({
      _tag: "Start",
      prepared: {
        command: {
          arguments: { amount: "5" },
          passthrough: "claim-rewards-second-tranche",
        },
      },
    });
  });

  it.each([
    {
      name: "the most it takes, untouched",
      limits: { maximum: "6", minimum: "0" },
      typed: null,
      sent: "6",
    },
    {
      name: "the whole balance it must, whatever was typed",
      limits: { maximum: "-1", minimum: "-1" },
      typed: "4",
      sent: "10",
    },
  ])("sends the amount it shows: $name", ({ limits, typed, sent }) => {
    const balance = balanceOf({
      amount: "10",
      pendingActions: [amountAction("claim", limits)],
    });
    const [untouched] = offersOf([balance]);
    if (!untouched) throw new Error("Expected an offer");
    const amounts =
      typed === null ? [] : [{ key: untouched.key, amount: typed }];
    const [offer] = offersOf([balance], amounts);

    expect(offer?.amount?.toFixed()).toBe(sent);
    expect(
      pendingActionDecision({
        integration: selectedYield,
        offer,
        upToDate: true,
        validators: null,
        wallet,
      })
    ).toMatchObject({
      _tag: "Start",
      prepared: { command: { arguments: { amount: sent } } },
    });
  });

  it("keeps no amount for an action the position does not offer", () => {
    const offers = offersOf([
      balanceOf({
        pendingActions: [amountAction("claim", { maximum: "1", minimum: "0" })],
      }),
    ]);
    const amounts = enterPendingActionAmount({
      amount: "1",
      amounts: [],
      key: "unknown" as PendingActionAmount["key"],
      offers,
    });

    expect(amounts).toEqual([]);
  });

  it("values each pending action with its own balance token", () => {
    const kmno = {
      ...selectedYield.token,
      address: "0x0000000000000000000000000000000000000008",
      symbol: "KMNO",
    };
    const priceKey = (token: { network: string; address?: string }) =>
      `${token.network}-${token.address?.toLowerCase() ?? ""}`;
    const offers = offersOf(
      [
        balanceOf({ amount: "1", amountUsd: "2000", type: "active" }),
        balanceOf({
          amount: "10",
          amountUsd: "5",
          pendingActions: [
            {
              amount: null,
              arguments: {
                fields: [
                  {
                    label: "Amount",
                    name: "amount",
                    required: true,
                    type: "string",
                  },
                ],
              },
              intent: "manage",
              passthrough: "claim-kmno",
              type: "CLAIM_REWARDS",
            },
          ],
          token: kmno,
          type: "claimable",
        }),
      ],
      [],
      new Prices(
        new Map([
          [
            priceKey(selectedYield.token),
            { price: new BigNumber(2000), price24H: undefined },
          ],
          [priceKey(kmno), { price: new BigNumber(0.5), price24H: undefined }],
        ])
      )
    );

    expect(offers.map((offer) => offer.amountUsd?.toString(10))).toEqual(["5"]);
  });

  it("starts nothing for an action the position no longer offers, from a position as last read, or without a wallet", () => {
    const [offer] = offersOf([
      balanceOf({
        pendingActions: [
          {
            amount: "1",
            arguments: { fields: [] },
            intent: "manage",
            passthrough: "claim",
            type: "CLAIM_REWARDS",
          },
        ],
      }),
    ]);

    expect(
      pendingActionDecision({
        integration: selectedYield,
        offer: undefined,
        upToDate: true,
        validators: null,
        wallet,
      })
    ).toEqual({ _tag: "Unavailable" });
    expect(
      pendingActionDecision({
        integration: selectedYield,
        offer,
        upToDate: false,
        validators: null,
        wallet,
      })
    ).toEqual({ _tag: "Unavailable" });
    expect(
      pendingActionDecision({
        integration: selectedYield,
        offer,
        upToDate: true,
        validators: null,
        wallet: null,
      })
    ).toEqual({ _tag: "Unavailable" });
  });
});

describe("Pending action validator selection", () => {
  it.each(["validatorAddress", "validatorAddresses"] as const)(
    "opens the validators a %s action needs, and starts nothing with none chosen",
    (name) => {
      const [offer] = offersOf([
        balanceOf({ pendingActions: [validatorsAction(name)] }),
      ]);
      const decision = pendingActionDecision({
        integration: selectedYield,
        offer,
        upToDate: true,
        validators: null,
        wallet,
      });

      expect(decision).toMatchObject({
        _tag: "Open",
        selection: { multiSelect: name === "validatorAddresses", chosen: [] },
      });
      expect(
        pendingActionDecision({
          integration: selectedYield,
          offer,
          upToDate: true,
          validators: [],
          wallet,
        })
      ).toEqual({ _tag: "Unavailable" });
    }
  );

  it.each([
    { count: 5, tag: "Start" },
    { count: 6, tag: "Unavailable" },
  ])(
    "answers $tag for a Tron revote on $count validators",
    ({ count, tag }) => {
      const voted = Schema.decodeSync(EarnBalance)(votedBalance);
      const [offer] = offersOf([voted]);

      expect(
        pendingActionDecision({
          integration: tronStaking,
          offer,
          upToDate: true,
          validators: Array.from(
            { length: count },
            (_, index) => validatorOf(`super-representative-${index}`).address
          ),
          wallet,
        })._tag
      ).toBe(tag);
    }
  );

  it("selects subnet validators by key and submits their addresses", () => {
    const [subnetA, subnetB] = [7, 8].map((id) =>
      validatorOf("validator-subnet", { subnet: { id, name: `Subnet ${id}` } })
    );
    if (!subnetA || !subnetB) throw new Error("Expected subnet validators");
    const [offer] = offersOf([
      balanceOf({
        pendingActions: [validatorsAction("validatorAddresses", "DELEGATE")],
      }),
    ]);
    const opened = pendingActionDecision({
      integration: selectedYield,
      offer,
      upToDate: true,
      validators: null,
      wallet,
    });
    if (opened._tag !== "Open") throw new Error("Expected an open selection");
    const choose = (selection: ValidatorSelection, validator: EarnValidator) =>
      toggleValidator({ network: "ethereum", selection, validator });
    const both = choose(choose(opened.selection, subnetA), subnetB);
    const onlyB = choose(both, subnetA);

    expect(opened.selection.multiSelect).toBe(true);
    expect(both.chosen.map(({ key }) => key)).toEqual([
      subnetA.key,
      subnetB.key,
    ]);
    expect(onlyB.chosen.map(({ key }) => key)).toEqual([subnetB.key]);
    // Deselecting the last one leaves it chosen: a choice never leaves none.
    expect(choose(onlyB, subnetB).chosen.map(({ key }) => key)).toEqual([
      subnetB.key,
    ]);
    expect(
      pendingActionDecision({
        integration: selectedYield,
        offer,
        upToDate: true,
        validators: onlyB.chosen.map(({ address }) => address),
        wallet,
      })
    ).toMatchObject({
      _tag: "Start",
      prepared: {
        command: { arguments: { validatorAddresses: [subnetB.address] } },
      },
    });
  });

  it("opens a Redelegation with nothing chosen, its own validator left out", () => {
    const source = yieldApiValidatorFixture({
      address: "validator-jailed",
      status: "jailed",
    });
    const destination = validatorOf("validator-active", { name: "Everstake" });
    const [offer] = offersOf([
      balanceOf({
        pendingActions: [
          {
            ...validatorsAction("validatorAddress", "RESTAKE"),
            passthrough: "redelegate",
          },
        ],
        type: "active",
        validator: source,
      }),
    ]);
    const opened = pendingActionDecision({
      integration: selectedYield,
      offer,
      upToDate: true,
      validators: null,
      wallet,
    });
    if (opened._tag !== "Open") throw new Error("Expected an open selection");
    const chosen = toggleValidator({
      network: "ethereum",
      selection: opened.selection,
      validator: destination,
    });

    expect(opened.selection.chosen).toEqual([]);
    expect(opened.selection.excluded).toEqual([
      Schema.decodeSync(EarnValidator)(source).key,
    ]);
    expect(chosen.chosen).toEqual([
      { key: destination.key, address: destination.address },
    ]);
    expect(
      pendingActionDecision({
        integration: selectedYield,
        offer,
        upToDate: true,
        validators: [destination.address],
        wallet,
      })
    ).toMatchObject({ _tag: "Start", redelegatesTo: [destination.address] });
  });
});
