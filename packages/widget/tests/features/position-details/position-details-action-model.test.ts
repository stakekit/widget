import BigNumber from "bignumber.js";
import { Result, Schema } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { describe, expect, it } from "vitest";

import {
  getPendingActionStateKey,
  preparePendingActionCommand,
} from "../../../src/domain/action/action-command";
import { EarnBalance } from "../../../src/domain/earn/balance";
import { EarnValidator } from "../../../src/domain/earn/validator";
import { Prices } from "../../../src/domain/finance/prices";
import {
  TokenAddress,
  WalletAddress,
} from "../../../src/domain/identity/identifiers";
import {
  type BalanceDataKey,
  toPositionBalancesByType,
} from "../../../src/domain/portfolio/positions";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope";
import { resolvePositionDetailsExitReceiveTokenSelection } from "../../../src/features/position-details/model/exit-receive-token";
import {
  getPendingActionValidatorAddresses,
  makeAutomaticPendingActionModalState,
  makePendingActionModalStore,
  openPendingActionModal,
  reconcilePendingActionModalReceipt,
  resolvePositionDetailsExitSubmission,
  togglePendingActionValidator,
} from "../../../src/features/position-details/model/flow-actions";
import { resolvePositionDetailsActionCapabilities } from "../../../src/features/position-details/model/hub";
import {
  PositionDetailsWorkflowKey,
  positionDetailsWorkflowAtom,
} from "../../../src/features/position-details/state/workflow";
import {
  dispatchPositionDetailsWorkflowAtom,
  positionDetailsPendingActionsViewAtom,
  positionDetailsPricesAtom,
  positionDetailsWorkflowViewAtom,
} from "../../../src/features/position-details/state/workflow-view";
import {
  YieldOpportunityKey,
  optionalYieldOpportunityAtom,
} from "../../../src/resources/yield-opportunity/optional-yield-opportunity";
import {
  PositionBalancesKey,
  positionBalancesAtom,
  positionBalancesByTypeAtom,
} from "../../../src/resources/yield-positions/yield-positions";
import {
  confidentialFixture,
  confidentialYieldFixture,
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../fixtures";
import { applicationRuntimeInitInitialValue } from "../../utils/widget-config";

const selectedYield = yieldApiYieldFixture();
const balance = Schema.decodeSync(EarnBalance)(
  yieldBalanceFixture({
    pendingActions: [
      {
        amount: "1",
        arguments: {
          fields: [
            {
              label: "Amount",
              maximum: "10",
              minimum: "0",
              name: "amount",
              required: true,
              type: "string",
            },
          ],
        },
        intent: "manage",
        passthrough: "claim-rewards",
        type: "CLAIM_REWARDS",
      },
    ],
    token: selectedYield.token,
    validators: [yieldApiValidatorFixture({ address: "validator-a" })],
  })
);
const pendingAction = balance.pendingActions[0]!;

describe("Position Details action model", () => {
  it("offers the private batched and instant public exits of a confidential vault", () => {
    const { cUsdc, depositBatcher, redeemBatcher, usdc } = confidentialFixture;
    const baseMechanics = yieldApiYieldDtoFixture().mechanics;
    const vault = confidentialYieldFixture({
      inputTokens: [cUsdc, usdc],
      mechanics: {
        ...baseMechanics,
        arguments: {
          enter: {
            fields: [
              {
                isArray: true,
                label: "Encrypted Leg Amounts",
                name: "encryptedLegAmounts",
                options: [depositBatcher],
                type: "string",
              },
            ],
          },
          exit: {
            fields: [
              {
                isArray: true,
                label: "Encrypted Leg Amounts",
                name: "encryptedLegAmounts",
                options: [redeemBatcher],
                type: "string",
              },
              {
                label: "Output Token",
                name: "outputToken",
                options: [usdc.address, cUsdc.address],
                type: "string",
              },
            ],
          },
        },
      },
    });

    expect(
      resolvePositionDetailsExitReceiveTokenSelection({
        integration: vault,
        selectedAddress: null,
      })
    ).toMatchObject({
      confidentialExit: "batched",
      selected: { address: cUsdc.address, symbol: "cUSDC" },
    });
    expect(
      resolvePositionDetailsExitReceiveTokenSelection({
        integration: vault,
        selectedAddress: Schema.decodeSync(TokenAddress)(usdc.address),
      })
    ).toMatchObject({
      confidentialExit: "instant",
      selected: { address: usdc.address, symbol: "USDC" },
    });
  });

  it.each([
    { name: "advertises no exit outputToken field", options: null },
    { name: "advertises an empty optional outputToken list", options: [] },
  ])(
    "does not enable receive-token selection when a yield $name",
    ({ options }) => {
      const baseYield = yieldApiYieldDtoFixture();
      const integration = yieldApiYieldFixture({
        mechanics: {
          ...baseYield.mechanics,
          arguments: {
            ...baseYield.mechanics.arguments,
            exit: {
              fields: options
                ? [
                    {
                      label: "Output Token",
                      name: "outputToken",
                      options,
                      required: false,
                      type: "string",
                    },
                  ]
                : [],
            },
          },
        },
      });

      expect(
        resolvePositionDetailsExitReceiveTokenSelection({
          integration,
          selectedAddress: null,
        })
      ).toBeNull();
    }
  );

  it("closes only the pending-action attempt acknowledged by Started", () => {
    const first = openPendingActionModal({
      input: { pendingAction, yieldBalance: balance },
      store: makePendingActionModalStore(),
    });
    if (first.state._tag !== "Open") {
      throw new Error("Expected an open first attempt");
    }

    const closed = reconcilePendingActionModalReceipt({
      receipt: { attemptId: first.state.attemptId },
      store: first,
    });
    expect(closed.state._tag).toBe("Closed");

    const reopened = openPendingActionModal({
      input: { pendingAction, yieldBalance: balance },
      store: closed,
    });
    expect(reopened.state._tag).toBe("Open");
    expect(
      reconcilePendingActionModalReceipt({
        receipt: { attemptId: first.state.attemptId },
        store: reopened,
      }).state._tag
    ).toBe("Open");
  });

  it("selects subnet validators by key and submits their addresses", () => {
    const nominate = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        pendingActions: [
          {
            arguments: {
              fields: [
                {
                  label: "Validators",
                  name: "validatorAddresses",
                  required: true,
                  type: "string",
                },
              ],
            },
            intent: "manage",
            passthrough: "delegate",
            type: "DELEGATE",
          },
        ],
        token: selectedYield.token,
      })
    );
    const [subnetA, subnetB] = [7, 8].map((id) =>
      Schema.decodeSync(EarnValidator)(
        yieldApiValidatorFixture({
          address: "validator-subnet",
          subnet: { id, name: `Subnet ${id}` },
        })
      )
    );
    if (!subnetA || !subnetB) throw new Error("Expected subnet validators");

    const opened = openPendingActionModal({
      input: {
        pendingAction: nominate.pendingActions[0]!,
        yieldBalance: nominate,
      },
      store: makePendingActionModalStore(),
    });
    const both = togglePendingActionValidator({
      store: togglePendingActionValidator({
        store: opened,
        validator: subnetA,
      }),
      validator: subnetB,
    });
    const onlyB = togglePendingActionValidator({
      store: both,
      validator: subnetA,
    });

    expect(opened.state.multiSelect).toBe(true);
    expect([...both.state.selectedValidators.keys()]).toEqual([
      subnetA.key,
      subnetB.key,
    ]);
    expect([...onlyB.state.selectedValidators.keys()]).toEqual([subnetB.key]);
    expect(getPendingActionValidatorAddresses(onlyB.state)).toEqual([
      subnetB.address,
    ]);
  });

  it("opens a Redelegation with nothing chosen, its own validator left out", () => {
    const source = yieldApiValidatorFixture({
      address: "validator-jailed",
      status: "jailed",
    });
    const staked = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        pendingActions: [
          {
            arguments: {
              fields: [
                {
                  label: "Validator",
                  name: "validatorAddress",
                  required: true,
                  type: "address",
                },
              ],
            },
            intent: "manage",
            passthrough: "redelegate",
            type: "RESTAKE",
          },
        ],
        token: selectedYield.token,
        type: "active",
        validator: source,
      })
    );
    const destination = Schema.decodeSync(EarnValidator)(
      yieldApiValidatorFixture({
        address: "validator-active",
        name: "Everstake",
      })
    );

    const opened = openPendingActionModal({
      input: { pendingAction: staked.pendingActions[0]!, yieldBalance: staked },
      store: makePendingActionModalStore(),
    });
    const chosen = togglePendingActionValidator({
      store: opened,
      validator: destination,
    });

    expect(opened.state.selectedValidators.size).toBe(0);
    expect([...opened.state.excludedValidators]).toEqual([
      staked.validator?.key,
    ]);
    expect([...chosen.state.selectedValidators.values()]).toEqual([
      destination,
    ]);
    expect(getPendingActionValidatorAddresses(chosen.state)).toEqual([
      destination.address,
    ]);
  });

  it("does not apply an automatic receipt to a different pending action", () => {
    const first = makeAutomaticPendingActionModalState({
      pendingAction,
      yieldBalance: balance,
    });
    const nextPendingAction = {
      ...pendingAction,
      passthrough: "different-pending-action",
    };
    const second = makeAutomaticPendingActionModalState({
      pendingAction: nextPendingAction,
      yieldBalance: balance,
    });
    if (first._tag !== "Open") {
      throw new Error("Expected an open first automatic attempt");
    }

    expect(
      reconcilePendingActionModalReceipt({
        receipt: { attemptId: first.attemptId },
        store: { ...makePendingActionModalStore(), state: second },
      }).state._tag
    ).toBe("Open");
  });

  it("keeps colliding server actions in independent amount slots", () => {
    const collisionBalance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        pendingActions: [
          {
            amount: "1",
            arguments: {
              fields: [
                {
                  label: "Amount",
                  maximum: "1",
                  minimum: "0",
                  name: "amount",
                  required: true,
                  type: "string",
                },
              ],
            },
            intent: "manage",
            passthrough: "claim-rewards",
            type: "CLAIM_REWARDS",
          },
          {
            amount: "1",
            arguments: {
              fields: [
                {
                  label: "Amount",
                  maximum: "6",
                  minimum: "5",
                  name: "amount",
                  required: true,
                  type: "string",
                },
              ],
            },
            intent: "manage",
            passthrough: "claim-rewards-second-tranche",
            type: "CLAIM_REWARDS",
          },
        ],
        token: selectedYield.token,
      })
    );
    const firstPendingAction = collisionBalance.pendingActions[0]!;
    const secondPendingAction = collisionBalance.pendingActions[1]!;
    const firstKey = getPendingActionStateKey({
      actionType: firstPendingAction.type,
      balanceType: collisionBalance.type,
      passthrough: firstPendingAction.passthrough,
      token: collisionBalance.token,
    });
    const secondKey = getPendingActionStateKey({
      actionType: secondPendingAction.type,
      balanceType: collisionBalance.type,
      passthrough: secondPendingAction.passthrough,
      token: collisionBalance.token,
    });

    expect(firstKey).not.toBe(secondKey);

    const scope = new WalletScopeKey({
      address: Schema.decodeSync(WalletAddress)(collisionBalance.address),
      network: "ethereum",
    });
    const workflowKey = new PositionDetailsWorkflowKey({
      balanceId: "default",
      integrationId: selectedYield.id,
      pendingActionType: null,
      scope,
    });
    const positionKey = new PositionBalancesKey({
      balanceId: workflowKey.balanceId,
      scope,
      yieldId: selectedYield.id,
    });
    const registry = AtomRegistry.make({
      initialValues: [
        applicationRuntimeInitInitialValue(),
        [
          optionalYieldOpportunityAtom(
            new YieldOpportunityKey({ yieldId: selectedYield.id })
          ),
          AsyncResult.success(selectedYield),
        ],
        [
          positionBalancesAtom(positionKey),
          AsyncResult.success({
            balances: [collisionBalance],
            rewardRate: null,
            type: "default" as const,
          }),
        ],
        [
          positionBalancesByTypeAtom(positionKey),
          AsyncResult.success(
            new Map([
              [
                collisionBalance.type,
                [
                  {
                    ...collisionBalance,
                    tokenPriceInUsd: new BigNumber(1),
                  },
                ],
              ],
            ])
          ),
        ],
      ],
    });

    registry.set(dispatchPositionDetailsWorkflowAtom(workflowKey), {
      data: {
        actionType: firstPendingAction.type,
        amount: new BigNumber(4),
        balanceType: collisionBalance.type,
        passthrough: firstPendingAction.passthrough,
        token: collisionBalance.token,
      },
      type: "pendingAction/amount/change",
    });
    registry.set(dispatchPositionDetailsWorkflowAtom(workflowKey), {
      data: {
        actionType: secondPendingAction.type,
        amount: new BigNumber(4),
        balanceType: collisionBalance.type,
        passthrough: secondPendingAction.passthrough,
        token: collisionBalance.token,
      },
      type: "pendingAction/amount/change",
    });
    const pendingActions = registry.get(
      positionDetailsWorkflowAtom(workflowKey)
    ).pendingActions;

    expect(pendingActions.get(firstKey)?.toString(10)).toBe("4");
    expect(pendingActions.get(secondKey)?.toString(10)).toBe("4");
    expect(
      registry
        .get(positionDetailsPendingActionsViewAtom(workflowKey))
        ?.map(({ validation }) => validation)
    ).toEqual(["AboveMaximum", "BelowMinimum"]);

    const prepared = preparePendingActionCommand({
      additionalAddresses: null,
      address: Schema.decodeSync(WalletAddress)(balance.address),
      integration: selectedYield,
      pendingAction: secondPendingAction,
      pendingActionsState: pendingActions,
      selectedValidators: [],
      yieldBalance: collisionBalance,
    });

    expect(Result.getOrThrow(prepared).command).toMatchObject({
      arguments: { amount: "4" },
      passthrough: "claim-rewards-second-tranche",
    });

    registry.dispose();
  });

  it("offers exit only when the active balances hold exactly one token", () => {
    const usdt = {
      ...selectedYield.token,
      address: "0x0000000000000000000000000000000000000007",
      symbol: "USDT",
    };
    const active = (
      amount: string,
      token: NonNullable<
        Parameters<typeof yieldBalanceFixture>[0]
      >["token"] = selectedYield.token
    ) =>
      Schema.decodeSync(EarnBalance)(
        yieldBalanceFixture({
          amount,
          amountUsd: amount,
          token,
          type: "active",
        })
      );

    const singleToken = readWorkflowView("default", [
      active("1.25"),
      active("0.75"),
    ]);

    expect(singleToken.exitBalance?.amount.toFixed()).toBe("2");
    expect(singleToken.unstakeToken?.symbol).toBe(selectedYield.token.symbol);
    expect(singleToken.maxUnstakeAmount.toFixed()).toBe("2");
    expect(
      resolvePositionDetailsActionCapabilities({
        ...singleToken,
        canUnstake: true,
      }).canExit
    ).toBe(true);

    const twoTokens = readWorkflowView("default", [
      active("1.25"),
      active("10", usdt),
    ]);

    expect(twoTokens.exitBalance).toBeNull();
    expect(twoTokens.unstakeToken).toBeNull();
    expect(
      resolvePositionDetailsActionCapabilities({
        ...twoTokens,
        canUnstake: true,
      }).canExit
    ).toBe(false);
  });

  it("values each pending action with its own balance token", () => {
    const rewardToken = {
      ...selectedYield.token,
      address: "0x0000000000000000000000000000000000000008",
      symbol: "KMNO",
    };
    const activeBalance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        amount: "1",
        amountUsd: "2000",
        token: selectedYield.token,
        type: "active",
      })
    );
    const claimableBalance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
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
        token: rewardToken,
        type: "claimable",
      })
    );
    const priceKey = (token: { network: string; address?: string }) =>
      `${token.network}-${token.address?.toLowerCase() ?? ""}`;
    const { registry, workflowKey } = makeWorkflowRegistry(
      "default",
      [activeBalance, claimableBalance],
      new Prices(
        new Map([
          [
            priceKey(selectedYield.token),
            { price: new BigNumber(2000), price24H: undefined },
          ],
          [
            priceKey(rewardToken),
            { price: new BigNumber(0.5), price24H: undefined },
          ],
        ])
      )
    );

    expect(
      registry
        .get(positionDetailsPendingActionsViewAtom(workflowKey))
        ?.map(({ amountUsd }) => amountUsd?.toString(10))
    ).toEqual(["5"]);

    registry.dispose();
  });

  it("offers a claim several balances share once, on the rewards it claims", () => {
    const claim = {
      amount: null,
      arguments: null,
      intent: "manage",
      passthrough: "claim-all",
      type: "CLAIM_REWARDS",
    } as const;
    const withClaim = (
      type: "active" | "claimable",
      amount: string,
      pendingActions: ReadonlyArray<typeof claim>
    ) =>
      Schema.decodeSync(EarnBalance)(
        yieldBalanceFixture({
          amount,
          amountUsd: amount,
          pendingActions: [...pendingActions],
          token: selectedYield.token,
          type,
        })
      );
    const read = (balances: ReadonlyArray<EarnBalance>) => {
      const { registry, workflowKey } = makeWorkflowRegistry(
        "default",
        balances
      );
      const view = registry
        .get(positionDetailsPendingActionsViewAtom(workflowKey))
        ?.map(({ pendingAction, yieldBalance }) => ({
          passthrough: pendingAction.passthrough,
          type: yieldBalance.type,
        }));
      registry.dispose();
      return view;
    };

    expect(
      read([
        withClaim("active", "1.5", [claim]),
        withClaim("claimable", "0.000001", [claim]),
      ])
    ).toEqual([{ passthrough: "claim-all", type: "claimable" }]);
  });

  it("projects a shared action's amount from the balance its row shows", () => {
    const withdraw = {
      amount: null,
      arguments: {
        fields: [
          { label: "Amount", name: "amount", required: true, type: "string" },
        ],
      },
      intent: "manage",
      passthrough: "withdraw-locked",
      type: "WITHDRAW",
    } as const;
    // Two locked balances of one token, such as two campaigns' unpaid rewards.
    const locked = (amount: string) =>
      Schema.decodeSync(EarnBalance)(
        yieldBalanceFixture({
          amount,
          amountUsd: amount,
          pendingActions: [withdraw],
          token: selectedYield.token,
          type: "locked",
        })
      );
    const { registry, workflowKey } = makeWorkflowRegistry("default", [
      locked("1"),
      locked("5"),
    ]);

    expect(
      registry
        .get(positionDetailsPendingActionsViewAtom(workflowKey))
        ?.map(({ amount, yieldBalance }) => [
          yieldBalance.amount.toFixed(),
          amount?.toFixed(),
        ])
    ).toEqual([["1", "1"]]);

    registry.dispose();
  });

  it("withdraws a confidential position in its revealed vault shares, valued in the underlying", () => {
    const { cShare, cUsdc } = confidentialFixture;
    const view = readWorkflowView(
      "default",
      [
        Schema.decodeSync(EarnBalance)(
          yieldBalanceFixture({
            amount: "0.151",
            amountRaw: "151000",
            amountUsd: "0.151",
            shareAmount: "0.146787",
            shareAmountRaw: "146787",
            shareToken: cShare,
            token: cUsdc,
            type: "active",
          })
        ),
      ],
      confidentialYieldFixture()
    );

    expect(view.unstakeToken?.symbol).toBe(cShare.symbol);
    expect(view.exitBalance?.amount.toFixed()).toBe("0.146787");
    expect(view.maxUnstakeAmount.toFixed()).toBe("0.146787");
    expect(view.exitBalance?.value?.amount.toFixed()).toBe("0.151");
    expect(view.exitBalance?.value?.token.symbol).toBe(cUsdc.symbol);
  });

  it("keeps withdrawing available while the share balance is hidden, so the user can decrypt it there", () => {
    const { cShare, cUsdc } = confidentialFixture;
    const view = readWorkflowView(
      "default",
      [
        Schema.decodeSync(EarnBalance)(
          yieldBalanceFixture({
            amount: "0",
            amountRaw: "0",
            isEncrypted: true,
            shareAmount: "0",
            shareAmountRaw: `0x${"ab".repeat(32)}`,
            shareToken: cShare,
            token: cUsdc,
            type: "active",
          })
        ),
      ],
      confidentialYieldFixture()
    );

    expect(
      resolvePositionDetailsActionCapabilities({ ...view, canUnstake: true })
        .canExit
    ).toBe(true);
    expect(view.unstakeToken?.symbol).toBe(cShare.symbol);
  });

  it("redeems the typed share amount on a partial confidential exit", () => {
    const { cShare, cUsdc, usdc } = confidentialFixture;
    const shareToken = { ...cShare, decimals: 8 };
    const integration = confidentialYieldFixture({
      state: {
        pricePerShareState: { price: 1.25, quoteToken: usdc, shareToken },
      },
    });

    const decision = resolvePositionDetailsExitSubmission({
      amountValid: true,
      canMount: true,
      facts: {
        additionalAddresses: null,
        address: Schema.decodeSync(WalletAddress)("0xWallet"),
        amount: new BigNumber("2.5"),
        integration,
        receiveToken: null,
        stakedOrLiquidBalances: [
          Schema.decodeSync(EarnBalance)(
            yieldBalanceFixture({
              amount: "12.5",
              amountRaw: "12500000",
              shareAmount: "10",
              shareAmountRaw: "1000000000",
              shareToken,
              token: cUsdc,
            })
          ),
        ],
        token: integration.token,
        useMaxAmount: false,
      },
      kycBlocking: false,
      token: integration.token,
    });

    expect(decision).toMatchObject({
      _tag: "Start",
      prepared: { request: { arguments: { shareAmountRaw: "250000000" } } },
    });
  });

  const confidentialExitDecision = ({
    amount,
    balance,
    useMaxAmount,
  }: {
    readonly amount: string;
    readonly balance: Partial<typeof EarnBalance.Encoded>;
    readonly useMaxAmount: boolean;
  }) => {
    const integration = confidentialYieldFixture();
    return resolvePositionDetailsExitSubmission({
      amountValid: true,
      canMount: true,
      facts: {
        additionalAddresses: null,
        address: Schema.decodeSync(WalletAddress)("0xWallet"),
        amount: new BigNumber(amount),
        integration,
        receiveToken: null,
        stakedOrLiquidBalances: [
          Schema.decodeSync(EarnBalance)(
            yieldBalanceFixture({
              shareToken: { ...confidentialFixture.cShare, decimals: 8 },
              token: confidentialFixture.cUsdc,
              ...balance,
            })
          ),
        ],
        token: integration.token,
        useMaxAmount,
      },
      kycBlocking: false,
      token: integration.token,
    });
  };

  it("redeems every revealed share on a max confidential exit", () => {
    expect(
      confidentialExitDecision({
        amount: "12.345678",
        balance: {
          amount: "12.345678",
          amountRaw: "12345678",
          shareAmountRaw: "1234567891",
        },
        useMaxAmount: true,
      })
    ).toMatchObject({
      _tag: "Start",
      prepared: { request: { arguments: { shareAmountRaw: "1234567891" } } },
    });
  });

  it("offers no confidential exit while the share balance is still hidden", () => {
    expect(
      confidentialExitDecision({
        amount: "1",
        balance: {
          amount: "0",
          amountRaw: "0",
          isEncrypted: true,
          shareAmountRaw: "0xhandle",
        },
        useMaxAmount: false,
      })
    ).toEqual({ _tag: "Invalid" });
  });

  it("offers no partial confidential exit worth less than one share unit", () => {
    expect(
      confidentialExitDecision({
        amount: "0.000000001",
        balance: {
          amount: "12.345678",
          amountRaw: "12345678",
          shareAmountRaw: "1234567891",
        },
        useMaxAmount: false,
      })
    ).toEqual({ _tag: "Invalid" });
  });
});

const makeWorkflowRegistry = (
  balanceId: BalanceDataKey,
  balances: ReadonlyArray<EarnBalance>,
  prices: Prices = new Prices(new Map()),
  integration: typeof selectedYield = selectedYield
) => {
  const scope = new WalletScopeKey({
    address: Schema.decodeSync(WalletAddress)(balance.address),
    network: "ethereum",
  });
  const workflowKey = new PositionDetailsWorkflowKey({
    balanceId,
    integrationId: integration.id,
    pendingActionType: null,
    scope,
  });
  const positionKey = new PositionBalancesKey({
    balanceId,
    scope,
    yieldId: integration.id,
  });
  const registry = AtomRegistry.make({
    initialValues: [
      applicationRuntimeInitInitialValue(),
      [
        optionalYieldOpportunityAtom(
          new YieldOpportunityKey({ yieldId: integration.id })
        ),
        AsyncResult.success(integration),
      ],
      [
        positionBalancesAtom(positionKey),
        AsyncResult.success({
          balances: [...balances],
          rewardRate: null,
          type: "default" as const,
        }),
      ],
      [
        positionBalancesByTypeAtom(positionKey),
        AsyncResult.success(toPositionBalancesByType(balances)),
      ],
      [positionDetailsPricesAtom(workflowKey), AsyncResult.success(prices)],
    ],
  });

  return { registry, workflowKey };
};

const readWorkflowView = (
  balanceId: BalanceDataKey,
  balances: ReadonlyArray<EarnBalance>,
  integration: typeof selectedYield = selectedYield
) => {
  const { registry, workflowKey } = makeWorkflowRegistry(
    balanceId,
    balances,
    undefined,
    integration
  );
  const view = registry.get(positionDetailsWorkflowViewAtom(workflowKey));
  registry.dispose();
  return view;
};
