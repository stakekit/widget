import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import type { BorrowReview } from "../../../../../src/domain/borrow-flow/review-intake.ts";
import { ActionCommand } from "../../../../../src/domain/borrow/action-command.ts";
import { TokenAddress } from "../../../../../src/domain/borrow/ids.ts";
import { BorrowPositionActionKey } from "../../../../../src/domain/borrow/position-action-key.ts";
import {
  exactDecimal,
  exactZero,
} from "../../../../../src/domain/finance/exact.ts";
import { TokenBalancesResponse } from "../../../../../src/domain/finance/models.ts";
import { WalletAddress } from "../../../../../src/domain/identity/identifiers.ts";
import {
  BorrowFlow,
  BorrowFlowRoute,
} from "../../../../../src/features/borrow-transaction-flow/views.ts";
import { ChangedBorrowPositionIntent } from "../../../../../src/features/borrow/market-position/components/position-entry-key.ts";
import { BorrowPositionEntryKey } from "../../../../../src/features/borrow/market-position/components/position-entry-key.ts";
import {
  BorrowPositionPageMessage,
  BorrowPositionPageNoDeps,
  RetryBorrowPosition,
} from "../../../../../src/features/borrow/market-position/components/position-page.ts";
import type { BorrowPositionIntent } from "../../../../../src/features/borrow/market-position/model/position-intent.ts";
import { WalletKey } from "../../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../../src/features/widget-instance/index.ts";
import { ApiRequestError } from "../../../../../src/services/api/resource-sources.ts";
import {
  borrowMarkets,
  makeBorrowAccountSnapshot,
  makeBorrowCollateralTokenDto,
  makeBorrowDebtBalanceDto,
  makeBorrowMarket,
  makeBorrowSupplyBalanceDto,
  usdcTokenAddress,
  wethTokenAddress,
  readBorrowAccount,
  emptyBorrowAccount,
  makeBorrowIntegration,
} from "../../../../fixtures/borrow.ts";
import { childOf } from "../../../../support/child-locator.ts";
import { instanceShare } from "../../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../../support/wallet.ts";

const owner = {
  address: Schema.decodeSync(WalletAddress)(
    "0x1111111111111111111111111111111111111111"
  ),
  network: "ethereum" as const,
};
const market = makeBorrowMarket();
const actionKey = Schema.decodeSync(BorrowPositionActionKey);
const repayId = actionKey(`repay-${usdcTokenAddress.toLowerCase()}`);
const withdrawId = actionKey("withdraw");
const disableId = actionKey(
  `disableCollateral-${wethTokenAddress.toLowerCase()}`
);

// 0.123456789012345678 WETH ($1000) behind 400 USDC of debt.
const supplied = "0.123456789012345678";
const account = makeBorrowAccountSnapshot({
  debtBalances: [
    makeBorrowDebtBalanceDto({
      pendingActions: [
        {
          args: { marketId: market.id, tokenAddress: usdcTokenAddress },
          label: "Repay",
          type: "repay",
        },
      ],
    }),
  ],
  supplyBalances: [
    makeBorrowSupplyBalanceDto({
      balance: supplied,
      balanceRaw: "123456789012345678",
      pendingActions: [
        {
          args: {
            amountRaw: "123456789012345678",
            marketId: market.id,
            tokenAddress: wethTokenAddress,
          },
          label: "Withdraw",
          type: "withdraw",
        },
        {
          args: { marketId: market.id, tokenAddress: wethTokenAddress },
          label: "Disable collateral",
          type: "disableCollateral",
        },
      ],
    }),
  ],
  totalCollateralUsd: "1000",
  totalSuppliedUsd: "1000",
});
const balances = Schema.decodeSync(TokenBalancesResponse)([]);

const wbtcTokenAddress = "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599";
const twoCollateralMarket = makeBorrowMarket({
  collateralTokens: [
    makeBorrowCollateralTokenDto(),
    makeBorrowCollateralTokenDto({
      token: {
        address: wbtcTokenAddress,
        decimals: 8,
        name: "Wrapped BTC",
        symbol: "WBTC",
      },
    }),
  ],
});
/** The account with 1 WBTC supplied beside its WETH, both withdrawable. */
const twoCollateralAccount = {
  ...account,
  supplyBalances: [
    ...account.supplyBalances,
    ...makeBorrowAccountSnapshot({
      supplyBalances: [
        makeBorrowSupplyBalanceDto({
          balance: "1",
          balanceRaw: "100000000",
          pendingActions: [
            {
              args: {
                amountRaw: "100000000",
                marketId: market.id,
                tokenAddress: wbtcTokenAddress,
              },
              label: "Withdraw",
              type: "withdraw",
            },
          ],
          tokenAddress: wbtcTokenAddress,
          tokenSymbol: "WBTC",
        }),
      ],
    }).supplyBalances,
  ],
};

const borrowHost = {
  apiKey: "key",
  borrowEnabled: true,
  layout: "dashboard",
} as const;

const intentOf = (
  actionId: typeof repayId,
  attempt: BorrowPositionIntent["attempt"]
): BorrowPositionIntent => ({
  key: { owner, marketId: market.id, actionId },
  attempt,
});

/** The position's page for a wallet on Ethereum, its position loaded. */
const page = (
  intent: BorrowPositionIntent | null = null,
  actionId: typeof repayId | null = null
) =>
  Effect.gen(function* () {
    const s = yield* Story.make(BorrowPositionPageNoDeps, {
      marketId: market.id,
      actionId,
      flow: null,
    });
    return s
      .shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
      .shared(WalletKey, walletShare(connectedWallet()))
      .shared(BorrowPositionEntryKey, { intent })
      .loaded("positionData", [readBorrowAccount(account)])
      .loaded("positionMarkets", borrowMarkets(market))
      .loaded("tokenBalances", balances);
  });

/** The position's page while its flow's Steps shows in the left column. */
const flowPage = () =>
  Effect.gen(function* () {
    const s = yield* Story.make(BorrowPositionPageNoDeps, {
      marketId: market.id,
      actionId: null,
      flow: BorrowFlowRoute.BorrowPositionSteps({
        params: { marketId: market.id },
      }),
    });
    return s
      .shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
      .shared(WalletKey, walletShare(connectedWallet()))
      .shared(BorrowPositionEntryKey, { intent: null })
      .loaded("positionData", [readBorrowAccount(account)])
      .loaded("positionMarkets", borrowMarkets(market))
      .loaded("tokenBalances", balances);
  });

describe("BorrowPositionPage", () => {
  it.effect("sends each repay change to the entry's owner", () =>
    Effect.gen(function* () {
      const s = yield* page();
      s.send(
        BorrowPositionPageMessage.ChangedRepayAmount({ amount: "25.0" })
      ).sent(
        BorrowPositionEntryKey,
        ChangedBorrowPositionIntent.make({
          intent: intentOf(repayId, {
            _tag: "Repay",
            amount: "25",
            repayAll: false,
          }),
        })
      );
    })
  );

  it.effect("keeps the typed amount when repaying all", () =>
    Effect.gen(function* () {
      const s = yield* page(
        intentOf(repayId, { _tag: "Repay", amount: "25", repayAll: false })
      );
      s.send(
        BorrowPositionPageMessage.ToggledRepayAll({ repayAll: true })
      ).sent(
        BorrowPositionEntryKey,
        ChangedBorrowPositionIntent.make({
          intent: intentOf(repayId, {
            _tag: "Repay",
            amount: "25",
            repayAll: true,
          }),
        })
      );
    })
  );

  it.effect("sets Withdraw Max from the exact supplied balance", () =>
    Effect.gen(function* () {
      const s = yield* page();
      s.send(BorrowPositionPageMessage.SelectedAction({ actionId: withdrawId }))
        .send(BorrowPositionPageMessage.PressedWithdrawMax())
        .sent(
          BorrowPositionEntryKey,
          ChangedBorrowPositionIntent.make({
            intent: intentOf(withdrawId, {
              _tag: "Withdraw",
              amount: supplied,
              selectedTokenAddress:
                Schema.decodeSync(TokenAddress)(wethTokenAddress),
            }),
          })
        );
    })
  );

  it.effect("chooses the withdrawal's token and closes its sheet", () =>
    Effect.gen(function* () {
      const s = yield* page(
        intentOf(withdrawId, {
          _tag: "Withdraw",
          amount: "0.1",
          selectedTokenAddress:
            Schema.decodeSync(TokenAddress)(wbtcTokenAddress),
        }),
        withdrawId
      );
      const weth = Schema.decodeSync(TokenAddress)(wethTokenAddress);
      s.loaded("positionMarkets", borrowMarkets(twoCollateralMarket)).loaded(
        "positionData",
        [readBorrowAccount(twoCollateralAccount)]
      );
      s.send(BorrowPositionPageMessage.OpenedWithdrawTokens());
      assert.isTrue(s.model.withdrawTokensOpen);

      s.send(
        BorrowPositionPageMessage.ChoseWithdrawToken({ tokenAddress: weth })
      ).sent(
        BorrowPositionEntryKey,
        ChangedBorrowPositionIntent.make({
          intent: intentOf(withdrawId, {
            _tag: "Withdraw",
            amount: "0",
            selectedTokenAddress: weth,
          }),
        })
      );
      assert.isFalse(s.model.withdrawTokensOpen);

      s.send(BorrowPositionPageMessage.OpenedWithdrawTokens()).send(
        BorrowPositionPageMessage.ClosedWithdrawTokens()
      );
      assert.isFalse(s.model.withdrawTokensOpen);
    })
  );

  it.effect.each([
    ["chosen", Schema.decodeSync(TokenAddress)(wethTokenAddress)],
    ["default", null],
  ] as const)(
    "only closes the sheet when the %s withdrawal token is chosen again",
    ([, selectedTokenAddress]) =>
      Effect.gen(function* () {
        const s = yield* page(
          intentOf(withdrawId, {
            _tag: "Withdraw",
            amount: "0.1",
            selectedTokenAddress,
          }),
          withdrawId
        );
        // The story fails on a change to the entry's owner it isn't told of.
        s.send(BorrowPositionPageMessage.OpenedWithdrawTokens())
          .send(
            BorrowPositionPageMessage.ChoseWithdrawToken({
              tokenAddress: Schema.decodeSync(TokenAddress)(wethTokenAddress),
            })
          )
          .expectNone();
        assert.isFalse(s.model.withdrawTokensOpen);
      })
  );

  it.effect(
    "chooses Repay from the risk alert and asks to focus its amount each time",
    () =>
      Effect.gen(function* () {
        const s = yield* page(null, withdrawId);
        assert.strictEqual(s.model.selection.actionId, withdrawId);

        s.send(BorrowPositionPageMessage.PressedRiskRepay());
        assert.deepStrictEqual(s.model.selection, {
          actionId: repayId,
          focusRequest: 1,
        });
        s.send(BorrowPositionPageMessage.PressedRiskRepay());
        assert.strictEqual(s.model.selection.focusRequest, 2);

        // A tab or a link chooses without focusing.
        s.send(
          BorrowPositionPageMessage.SelectedAction({ actionId: withdrawId })
        );
        assert.deepStrictEqual(s.model.selection, {
          actionId: withdrawId,
          focusRequest: 0,
        });
        s.send(BorrowPositionPageMessage.FollowedLink({ actionId: repayId }));
        assert.deepStrictEqual(s.model.selection, {
          actionId: repayId,
          focusRequest: 0,
        });
      })
  );

  it.effect("opens and closes the details", () =>
    Effect.gen(function* () {
      const s = yield* page();
      assert.isTrue(s.model.detailsOpen);
      s.send(BorrowPositionPageMessage.ToggledDetails({ open: false }));
      assert.isFalse(s.model.detailsOpen);
    })
  );

  it.effect("opens Review of the repayment typed, beside the position", () =>
    Effect.gen(function* () {
      const s = yield* page(
        intentOf(repayId, { _tag: "Repay", amount: "25", repayAll: false })
      );
      s.send(BorrowPositionPageMessage.PressedReview())
        .expectExact(Router.Push)
        .check(({ pending }) => {
          const push = pending.at(0);
          assert.isDefined(push);
          const { route } = push.command.args as {
            route: { _tag: string; search: { intake?: { command: unknown } } };
          };
          assert.strictEqual(route._tag, "BorrowPositionReview");
          assert.deepInclude(route.search.intake?.command, {
            action: "repay",
            address: owner.address,
          });
        })
        .resolve(Router.Push, "navigated");
    })
  );

  it.effect("opens no Review before an amount is typed", () =>
    Effect.gen(function* () {
      const s = yield* page();
      s.send(BorrowPositionPageMessage.PressedReview()).expectNone();
    })
  );

  it.effect("opens no Review of a switch the Risk Gate blocks", () =>
    Effect.gen(function* () {
      // Its only collateral backs the debt: disabling it is blocked.
      const s = yield* page();
      s.send(
        BorrowPositionPageMessage.PressedCollateralToggle({
          actionId: disableId,
        })
      ).expectNone();
    })
  );

  it.effect("opens Review of a collateral switch", () =>
    Effect.gen(function* () {
      const s = yield* page();
      // Without debt, the collateral backs nothing.
      s.loaded("positionData", [
        readBorrowAccount({
          ...account,
          currentLtv: exactZero(),
          debtBalances: [],
          healthFactor: null,
          totalBorrowedUsd: exactZero(),
        }),
      ])
        .send(
          BorrowPositionPageMessage.PressedCollateralToggle({
            actionId: disableId,
          })
        )
        .expectExact(Router.Push)
        .check(({ pending }) => {
          const push = pending.at(0);
          assert.isDefined(push);
          const { route } = push.command.args as {
            route: { search: { intake?: { command: { action: string } } } };
          };
          assert.strictEqual(
            route.search.intake?.command.action,
            "disableCollateral"
          );
        })
        .resolve(Router.Push, "navigated");
    })
  );

  it.effect(
    "opens the position on Repay from the risk alert while a flow shows",
    () =>
      Effect.gen(function* () {
        const s = yield* flowPage();
        s.send(BorrowPositionPageMessage.PressedRiskRepay())
          .expectExact(
            Router.Push.make({
              route: {
                _tag: "BorrowPositionAction",
                params: { marketId: market.id, actionId: repayId },
                search: {},
              },
            } as never)
          )
          .resolve(Router.Push, "navigated");
      })
  );

  it.effect("keeps a flow's Complete on a position the action closed", () =>
    Effect.gen(function* () {
      const s = yield* flowPage();
      s.loaded("positionData", [
        readBorrowAccount(emptyBorrowAccount()),
      ]).expectNone();
    })
  );

  it.effect.each([
    ["", null],
    [" on an action's link", repayId],
  ] as const)(
    "leaves for the positions list when the flow that closed the position ends%s",
    ([, actionId]) =>
      Effect.gen(function* () {
        const s = yield* flowPage();
        s.loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
          .expectNone()
          .props((props) => ({ ...props, actionId, flow: null }))
          .expectExact(
            Router.Replace.make({
              route: { _tag: "Positions", params: {}, search: {} },
            } as never)
          )
          .resolve(Router.Replace, "navigated");
      })
  );

  it.effect("stays on a position still open when its flow ends", () =>
    Effect.gen(function* () {
      const s = yield* flowPage();
      s.props((props) => ({ ...props, flow: null })).expectNone();
    })
  );

  it.effect("loads the position again", () =>
    Effect.gen(function* () {
      const s = yield* page();
      s.send(BorrowPositionPageMessage.PressedRetry())
        .expectExact(
          RetryBorrowPosition.make({
            address: owner.address,
            network: "ethereum",
          })
        )
        .resolve(RetryBorrowPosition, Component.noop);
    })
  );

  it.effect("leaves a closed position for the positions list", () =>
    Effect.gen(function* () {
      const s = yield* page();
      s.loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
        .expectExact(Router.Replace)
        .resolve(Router.Replace, "navigated");
    })
  );

  it.effect("lands a collateral switch's link on its position", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(BorrowPositionPageNoDeps, {
        marketId: market.id,
        actionId: disableId,
        flow: null,
      });
      s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
        .shared(WalletKey, walletShare(connectedWallet()))
        .shared(BorrowPositionEntryKey, { intent: null })
        .loaded("positionMarkets", borrowMarkets(market))
        .loaded("tokenBalances", balances)
        .loaded("positionData", [readBorrowAccount(account)])
        .expectExact(Router.Replace)
        .resolve(Router.Replace, "navigated");
    })
  );

  it.effect(
    "leaves a closed market's Review when another wallet takes over",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(BorrowPositionPageNoDeps, {
          marketId: market.id,
          actionId: null,
          flow: BorrowFlowRoute.BorrowPositionReview({
            params: { marketId: market.id },
            search: {},
          }),
        });
        s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
          .shared(WalletKey, walletShare(connectedWallet()))
          .shared(BorrowPositionEntryKey, { intent: null })
          .loaded("positionMarkets", borrowMarkets())
          .loaded("tokenBalances", balances)
          // Its refetch of every minute is still running.
          .loaded("positionData", [readBorrowAccount(account)], {
            waiting: true,
          })
          .expectNone()
          .shared(
            WalletKey,
            walletShare(
              connectedWallet({
                address: "0x0000000000000000000000000000000000000002",
              })
            )
          )
          .expectExact(
            Router.Replace.make({
              route: { _tag: "Positions", params: {}, search: {} },
            } as never)
          )
          .resolve(Router.Replace, "navigated")
          .keepPending("positionData")
          .keepPending("tokenBalances");
      })
  );

  it.effect("leaves the position when another wallet takes over", () =>
    Effect.gen(function* () {
      const s = yield* page();
      assert.deepStrictEqual(s.model.owner, owner);
      s.shared(
        WalletKey,
        walletShare(
          connectedWallet({
            address: "0x0000000000000000000000000000000000000002",
          })
        )
      )
        .expectExact(Router.Replace)
        .resolve(Router.Replace, "navigated")
        .keepPending("positionData")
        .keepPending("tokenBalances");
    })
  );
});

const offline = new ApiRequestError({
  cause: new Error("offline"),
  failure: { _tag: "Unreachable" },
  operation: "borrow-positions",
});

describe("BorrowPositionPage view", () => {
  const scene = Effect.gen(function* () {
    const s = yield* HtmlScene.make(BorrowPositionPageNoDeps, {
      marketId: market.id,
      actionId: null,
      flow: null,
    });
    return s
      .shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
      .shared(WalletKey, walletShare(connectedWallet()))
      .shared(BorrowPositionEntryKey, { intent: null })
      .loaded("positionMarkets", borrowMarkets(market))
      .loaded("tokenBalances", balances);
  });
  // One amount action each, so no tabs.
  const [debt] = account.debtBalances;
  const [supply] = account.supplyBalances;
  const repayOnly = {
    ...account,
    supplyBalances: [
      { ...supply!, pendingActions: supply!.pendingActions.slice(1) },
    ],
  };
  const withdrawOnly = {
    ...account,
    debtBalances: [{ ...debt!, pendingActions: [] }],
  };

  it.effect("shows Repay beside the position's summary and details", () =>
    Effect.gen(function* () {
      const s = yield* scene;
      s.loaded("positionData", [readBorrowAccount(repayOnly)])
        .expect(Locator.testId("borrow-position-summary"))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Review repayment" }))
        .toExist()
        .expect(Locator.text("Repay full amount"))
        .toExist()
        .expect(
          Locator.text("Enter an amount or choose to repay the full debt.")
        )
        .toExist()
        .expect(Locator.testId("borrow-collateral-toggle__disableCollateral"))
        .toExist()
        .expect(
          Locator.text(
            "Disabling this collateral would drop the health factor below 1. Repay debt or add other collateral first."
          )
        )
        .toExist()
        .expect(Locator.testId("borrow-position-risk-alert"))
        .toBeAbsent();
    })
  );

  it.effect("shows the withdrawable balance and its Max", () =>
    Effect.gen(function* () {
      const s = yield* scene;
      s.loaded("positionData", [readBorrowAccount(withdrawOnly)])
        .expect(HtmlLocator.role("button", { name: "Review withdrawal" }))
        .toExist()
        .expect(Locator.text("Enter an amount to withdraw."))
        .toExist()
        .expect(Locator.testId("stake-token-section-max-button"))
        .toExist();
    })
  );

  it.effect(
    "says a supply can't be withdrawn here when the market no longer takes it",
    () =>
      Effect.gen(function* () {
        const s = yield* scene;
        const reason = Locator.text("WETH can't be withdrawn here right now.");
        // As a frozen reserve reads: held, with a withdrawal the API refuses.
        const closed = { ...market, collateralTokens: [] };
        s.loaded("positionMarkets", borrowMarkets(closed))
          .loaded("positionData", [
            readBorrowAccount({
              ...account,
              currentLtv: exactZero(),
              debtBalances: [],
              healthFactor: null,
              supplyBalances: [
                {
                  ...supply!,
                  pendingActions: supply!.pendingActions.slice(0, 1),
                },
              ],
              totalBorrowedUsd: exactZero(),
            }),
          ])
          // In place of its actions, and with the supply itself.
          .expect(reason)
          .toHaveCount(2)
          .expect(Locator.text("No actions available", { exact: false }))
          .toBeAbsent()
          .expect(HtmlLocator.role("button", { name: "Review withdrawal" }))
          .toBeAbsent()
          // Beside a debt, Repay stays and the supply still says so.
          .loaded("positionData", [readBorrowAccount(account)])
          .expect(HtmlLocator.role("button", { name: "Review repayment" }))
          .toExist()
          .expect(HtmlLocator.role("tab", { name: "Withdraw" }))
          .toBeAbsent()
          .expect(reason)
          .toHaveCount(1);
      })
  );

  it.effect("fills no Max from a balance as last read", () =>
    Effect.gen(function* () {
      const s = yield* scene;
      const kept = {
        ...readBorrowAccount(withdrawOnly),
        _tag: "Kept" as const,
      };
      const max = Locator.testId("stake-token-section-max-button");
      s.loaded("positionData", [kept])
        .expect(max)
        .toBeDisabled()
        // The amount can still be typed.
        .expect(HtmlLocator.role("textbox", { name: "Amount" }))
        .toBeDisabled(false)
        .loaded("positionData", [readBorrowAccount(withdrawOnly)])
        .expect(max)
        .toBeDisabled(false);

      // A press that raced the failed read sends no amount: the story fails
      // on a message to the entry's owner it isn't told of.
      const story = yield* page(null, withdrawId);
      story
        .loaded("positionData", [
          { ...readBorrowAccount(account), _tag: "Kept" },
        ])
        .send(BorrowPositionPageMessage.PressedWithdrawMax())
        .expectNone();
    })
  );

  describe("of a closed market", () => {
    const closedDebt = readBorrowAccount(
      makeBorrowAccountSnapshot({
        debtBalances: [
          makeBorrowDebtBalanceDto({
            marketId: market.id,
            pendingActions: [
              {
                args: { marketId: market.id, tokenAddress: usdcTokenAddress },
                label: "Repay",
                type: "repay",
              },
            ],
          }),
        ],
      })
    );
    const usdc = (amount: string) =>
      Schema.decodeSync(TokenBalancesResponse)([
        {
          amount,
          availableYields: [],
          token: {
            address: usdcTokenAddress,
            decimals: 6,
            name: "USD Coin",
            network: "ethereum",
            symbol: "USDC",
          },
        },
      ]);
    const common = {
      amountUsd: "400",
      marketLabel: "USDC",
      network: "ethereum",
      providerName: "Aave V3",
      riskStatus: "unavailable",
      warnings: [],
    } as const;
    const command = (action: "repay" | "withdraw") =>
      Schema.decodeSync(ActionCommand)({
        action,
        address: owner.address,
        args: { marketId: market.id, tokenAddress: usdcTokenAddress },
        integrationId: market.integrationId,
      });
    const repaySummary = {
      ...common,
      action: "repay",
      borrowAmount: "400",
      debtBalance: { before: "400", after: "0" },
      existingDebtUsd: "400",
      loanTokenSymbol: "USDC",
      projectedDebtUsd: "0",
    } as const;
    const repayReview: BorrowReview = {
      command: command("repay"),
      riskVerdict: { _tag: "Allow" },
      summary: repaySummary,
    };
    const withdrawReview: BorrowReview = {
      command: command("withdraw"),
      riskVerdict: { _tag: "Allow" },
      summary: {
        ...common,
        action: "withdraw",
        collateralAmount: "400",
        collateralTokenSymbol: "USDC",
        existingCollateralUsd: "400",
        projectedCollateralUsd: null,
        suppliedBalance: { before: "400", after: "0" },
      },
    };
    /** The page of a flow at Review, the market closed with 400 USDC owed. */
    const closedPage = (intake: BorrowReview) =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(BorrowPositionPageNoDeps, {
          marketId: market.id,
          actionId: null,
          flow: BorrowFlowRoute.BorrowPositionReview({
            params: { marketId: market.id },
            search: { intake },
          }),
        });
        return s
          .shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
          .shared(WalletKey, walletShare(connectedWallet()))
          .shared(BorrowPositionEntryKey, { intent: null })
          .loaded("positionMarkets", borrowMarkets())
          .loaded("positionData", [closedDebt]);
      });

    it.effect("shows what the flow repays, and says once it is gone", () =>
      Effect.gen(function* () {
        const s = yield* closedPage(repayReview);
        s.loaded("tokenBalances", usdc("400"))
          .expect(Locator.text("400 USDC"))
          .toExist()
          .expect(Locator.text("This market is closed"))
          .toExist()
          .expect(Locator.text("No open position in this market."))
          .toBeAbsent()
          .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
          .expect(Locator.text("No open position in this market."))
          .toExist();
      })
    );

    it.effect("warns Review only of a debt above the wallet's balance", () =>
      Effect.gen(function* () {
        const s = yield* closedPage(repayReview);
        const warnings = () =>
          (
            s.get(childOf(BorrowFlow, "flow:MarketPosition")) as unknown as {
              props: { warnings: ReadonlyArray<string> };
            }
          ).props.warnings;
        s.keepPending("tokenBalances");
        assert.deepStrictEqual(warnings(), []);
        s.loaded("tokenBalances", usdc("400"));
        assert.deepStrictEqual(warnings(), []);
        s.loaded("tokenBalances", usdc("399.99"));
        assert.deepStrictEqual(warnings(), ["AmountExceedsWalletBalance"]);
        s.loaded("tokenBalances", balances);
        assert.deepStrictEqual(warnings(), ["AmountExceedsWalletBalance"]);

        // An open market can close on Review: its amount and warnings count.
        const warningsOf = (
          borrowAmount: string,
          warnings: BorrowReview["summary"]["warnings"]
        ) =>
          Effect.gen(function* () {
            const open = yield* closedPage({
              ...repayReview,
              summary: { ...repaySummary, borrowAmount, warnings },
            });
            open.loaded("tokenBalances", usdc("24"));
            return (
              open.get(
                childOf(BorrowFlow, "flow:MarketPosition")
              ) as unknown as { props: { warnings: ReadonlyArray<string> } }
            ).props.warnings;
          });
        assert.deepStrictEqual(yield* warningsOf("24", []), []);
        assert.deepStrictEqual(yield* warningsOf("25", []), [
          "AmountExceedsWalletBalance",
        ]);
        assert.deepStrictEqual(
          yield* warningsOf("25", ["AmountExceedsWalletBalance"]),
          []
        );

        // The debt beside a withdrawal is not what it is about.
        const withdrawal = yield* closedPage(withdrawReview);
        withdrawal.loaded("tokenBalances", balances);
        const flow = withdrawal.get(
          childOf(BorrowFlow, "flow:MarketPosition")
        ) as unknown as { props: { warnings: ReadonlyArray<string> } };
        assert.deepStrictEqual(flow.props.warnings, []);
      })
    );
  });

  it.effect("offers Retry, once, over both columns when it fails", () =>
    Effect.gen(function* () {
      const s = yield* scene;
      s.loadFailed("positionData", offline)
        .expect(Locator.testId("borrow-position-load-failed"))
        .toExist()
        .expect(Locator.testId("borrow-position-summary"))
        .toBeAbsent()
        .click(HtmlLocator.role("button", { name: "Try again" }))
        .expectExact(RetryBorrowPosition)
        .resolve(RetryBorrowPosition, Component.noop);
    })
  );

  it.effect(
    "stays, offering Retry, when the position's integration couldn't be read",
    () =>
      Effect.gen(function* () {
        const s = yield* scene;
        s.loaded("positionData", [
          { _tag: "Unread", integration: makeBorrowIntegration() },
        ])
          // Unknown isn't closed: it doesn't leave for the positions list.
          .expectNone()
          .expect(Locator.testId("borrow-position-load-failed"))
          .toExist()
          .click(HtmlLocator.role("button", { name: "Try again" }))
          .expectExact(RetryBorrowPosition)
          .resolve(RetryBorrowPosition, Component.noop)
          .loaded("positionData", [readBorrowAccount(repayOnly)])
          .expect(HtmlLocator.role("button", { name: "Review repayment" }))
          .toExist();
      })
  );

  it.effect(
    "stays, offering Retry, when the position's market can't be read",
    () =>
      Effect.gen(function* () {
        const s = yield* scene;
        s.loaded("positionData", [readBorrowAccount(repayOnly)])
          .loaded("positionMarkets", { items: [], rejected: [market.id] })
          .expectNone()
          .expect(Locator.testId("borrow-position-load-failed"))
          .toExist()
          .click(HtmlLocator.role("button", { name: "Try again" }))
          .expectExact(RetryBorrowPosition)
          .resolve(RetryBorrowPosition, Component.noop);
      })
  );

  it.effect(
    "keeps a position as last read, with its alert and Repay, and says so",
    () =>
      Effect.gen(function* () {
        const s = yield* scene;
        const account = readBorrowAccount({
          ...repayOnly,
          healthFactor: exactDecimal("1.05"),
        });
        const notice = Locator.testId("borrow-position-not-up-to-date");
        s.loaded("positionData", [account])
          .expect(notice)
          .toBeAbsent()
          .loaded("positionData", [{ ...account, _tag: "Kept" }])
          .expect(notice)
          .toHaveText(/Not up to date/)
          .expect(Locator.testId("borrow-position-risk-alert"))
          .toHaveText(/High liquidation risk/)
          .expect(HtmlLocator.role("button", { name: "Review repayment" }))
          .toExist()
          .click(HtmlLocator.role("button", { name: "Try again" }))
          .expectExact(RetryBorrowPosition)
          .resolve(RetryBorrowPosition, Component.noop);
      })
  );

  it.effect(
    "keeps the wallet balance warning through a failed balance refresh",
    () =>
      Effect.gen(function* () {
        const s = yield* scene;
        const warning = Locator.text("Amount exceeds wallet balance.");
        s.loaded("positionData", [readBorrowAccount(repayOnly)])
          .shared(BorrowPositionEntryKey, {
            intent: intentOf(repayId, {
              _tag: "Repay",
              amount: "25",
              repayAll: false,
            }),
          })
          .expect(warning)
          .toExist()
          .loadFailed("tokenBalances", offline)
          .expect(warning)
          .toExist();
      })
  );

  it.effect("keeps the position and its form through a refetch", () =>
    Effect.gen(function* () {
      const s = yield* scene;
      s.loaded("positionData", [readBorrowAccount(repayOnly)])
        .loaded("positionData", [readBorrowAccount(repayOnly)], {
          waiting: true,
        })
        .expect(Locator.testId("borrow-position-summary"))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Review repayment" }))
        .toExist();
    })
  );

  it.effect("stands in for the position while it loads", () =>
    Effect.gen(function* () {
      const s = yield* scene;
      s.keepPending("positionData")
        .expect(Locator.testId("borrow-position-summary"))
        .toBeAbsent()
        .expect(HtmlLocator.role("button", { name: "Review repayment" }))
        .toBeAbsent();
    })
  );
});
