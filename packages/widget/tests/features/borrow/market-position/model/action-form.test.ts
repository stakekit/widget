import BigNumber from "bignumber.js";
import { Schema } from "effect";
import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";

import { deriveBorrowPositions } from "../../../../../src/domain/borrow/borrow-positions.ts";
import { TokenAddress } from "../../../../../src/domain/borrow/ids.ts";
import {
  type TokenBalance,
  TokenBalancesResponse,
} from "../../../../../src/domain/finance/models.ts";
import { WalletAddress } from "../../../../../src/domain/identity/identifiers.ts";
import {
  applyBorrowRepayFormAction,
  applyBorrowWithdrawFormAction,
  makeDefaultBorrowRepayFormIntent,
  resolveBorrowRepayFormView,
  resolveBorrowWithdrawFormView,
} from "../../../../../src/features/borrow/market-position/model/action-form.ts";
import {
  getBorrowPositionActionDescriptors,
  getBorrowPositionDetailsModel,
} from "../../../../../src/features/borrow/market-position/model/details.ts";
import {
  borrowWalletAddress,
  makeBorrowAccountSnapshot,
  makeBorrowDebtBalanceDto,
  makeBorrowIntegration,
  makeBorrowMarket,
  makeBorrowMarketDto,
  makeBorrowSupplyBalanceDto,
  usdcTokenAddress,
  wethTokenAddress,
} from "../../../../fixtures/borrow.ts";

describe("Borrow position action form intent", () => {
  it("normalizes and resets repayment intent", () => {
    const changed = applyBorrowRepayFormAction({
      action: { amount: "100.500", type: "amount/set" },
      intent: makeDefaultBorrowRepayFormIntent(),
    });
    const repayAll = applyBorrowRepayFormAction({
      action: { repayAll: true, type: "repayAll/set" },
      intent: changed,
    });

    expect(repayAll).toEqual({ amount: "100.5", repayAll: true });
    expect(
      applyBorrowRepayFormAction({
        action: { type: "reset" },
        intent: repayAll,
      })
    ).toEqual(makeDefaultBorrowRepayFormIntent());
  });

  it("pins the token of a typed withdrawal even without a picker change", () => {
    const tokenAddress = Schema.decodeSync(TokenAddress)(wethTokenAddress);
    expect(
      applyBorrowWithdrawFormAction({
        amount: "0.2500",
        tokenAddress,
        type: "amount/set",
      })
    ).toEqual({ amount: "0.25", selectedTokenAddress: tokenAddress });
  });
});

describe("Borrow repay form view", () => {
  const address = Schema.decodeSync(WalletAddress)(borrowWalletAddress);
  const loanToken = makeBorrowMarketDto().loanToken;
  const integration = makeBorrowIntegration();
  const market = makeBorrowMarket();
  // Interest accrued on top of the borrowed 400 USDC.
  const debt = "400.123456";
  const position = deriveBorrowPositions({
    integrationAccountSnapshots: [
      {
        accountSnapshot: makeBorrowAccountSnapshot({
          availableToBorrowUsd: "400",
          debtBalances: [
            makeBorrowDebtBalanceDto({
              balance: debt,
              balanceRaw: "400123456",
              balanceUsd: "400.12",
              pendingActions: [
                {
                  args: {
                    marketId: market.id,
                    repayAll: true,
                    tokenAddress: usdcTokenAddress,
                  },
                  label: "Repay",
                  type: "repay",
                },
              ],
            }),
          ],
          healthFactor: "2.124",
          netWorthUsd: "599.88",
          supplyBalances: [makeBorrowSupplyBalanceDto()],
          totalBorrowedUsd: "400.12",
          totalCollateralUsd: "1000",
          totalSuppliedUsd: "1000",
        }),
        integration,
      },
    ],
    markets: [market],
  }).items[0]!;
  const context = {
    action: position.actions.debt.find((action) => action.type === "repay")!,
    debtBalance: position.balances.debt!,
    position,
    type: "repay" as const,
  };
  const walletHolding = (amount: string) =>
    Schema.decodeSync(TokenBalancesResponse)([
      {
        amount,
        availableYields: [],
        token: { ...loanToken, network: "ethereum" },
      },
    ]);
  const repayAllView = (tokenBalances: ReadonlyArray<TokenBalance> | null) =>
    resolveBorrowRepayFormView({
      address,
      context,
      intent: { amount: "0", repayAll: true },
      tokenBalances,
    });

  it("shows the outstanding debt as the amount when repaying in full", () => {
    expect(repayAllView(walletHolding("500")).amount).toEqual(
      new BigNumber(debt)
    );
  });

  it("warns but submits a full repayment the wallet balance falls short of", () => {
    // Holding exactly the borrowed amount leaves accrued interest unpaid. The
    // scanned balance can be stale; the API rechecks the live balance.
    expect(repayAllView(walletHolding("400"))).toMatchObject({
      canSubmit: true,
      warning: "walletBalance",
    });
  });

  it.each([
    ["covers the debt exactly", walletHolding(debt)],
    ["has an unknown balance", null],
  ] as const)(
    "does not warn on a full repayment when the wallet %s",
    (_, tokenBalances) => {
      expect(repayAllView(tokenBalances)).toMatchObject({
        canSubmit: true,
        warning: null,
      });
    }
  );
});

describe("Borrow withdraw form without debt", () => {
  const market = makeBorrowMarket();
  const position = deriveBorrowPositions({
    integrationAccountSnapshots: [
      {
        accountSnapshot: makeBorrowAccountSnapshot({
          currentLtv: "0",
          debtBalances: [],
          healthFactor: null,
          supplyBalances: [
            makeBorrowSupplyBalanceDto({
              pendingActions: [
                {
                  args: {
                    amountRaw: "500000000000000000",
                    marketId: market.id,
                    tokenAddress: wethTokenAddress,
                  },
                  label: "Withdraw",
                  type: "withdraw",
                },
              ],
            }),
          ],
          totalBorrowedUsd: "0",
          totalCollateralUsd: "1000",
          totalSuppliedUsd: "1000",
        }),
        integration: makeBorrowIntegration(),
      },
    ],
    markets: [market],
  }).items[0]!;

  it("does not replay a withdrawal against the default token if the selected reserve disappears", () => {
    const context = getBorrowPositionActionDescriptors(position).find(
      (candidate) => candidate.type === "withdraw"
    )?.pendingContext;
    if (context?.type !== "withdraw") throw new Error("Expected withdrawal");
    const view = resolveBorrowWithdrawFormView({
      address: Schema.decodeSync(WalletAddress)(borrowWalletAddress),
      context,
      intent: {
        amount: "0.1",
        selectedTokenAddress: Schema.decodeSync(TokenAddress)(usdcTokenAddress),
      },
    });
    expect(view?.selectedToken.supplyBalance.tokenSymbol).toBe("WETH");
    expect(view?.amount.isZero()).toBe(true);
    expect(view?.canSubmit).toBe(false);
  });

  it("warns past the withdrawable balance without blocking review", () => {
    const context = getBorrowPositionActionDescriptors(position)
      .map((action) => action.pendingContext)
      .find((candidate) => candidate.type === "withdraw");
    if (context?.type !== "withdraw") {
      throw new Error("Expected a withdraw action");
    }

    expect(
      resolveBorrowWithdrawFormView({
        address: Schema.decodeSync(WalletAddress)(borrowWalletAddress),
        context,
        intent: { amount: "0.6", selectedTokenAddress: null },
      })
    ).toMatchObject({
      canSubmit: true,
      riskBlock: null,
      warning: "withdrawBalance",
    });
  });
});

describe("Borrow position the API sends no risk figures for", () => {
  it("hides the health factor and loan to value from the position summary", () => {
    // An isolated debt whose collateral carries no position state.
    const market = makeBorrowMarket({ type: "isolated" });
    const position = deriveBorrowPositions({
      integrationAccountSnapshots: [
        {
          accountSnapshot: makeBorrowAccountSnapshot({
            supplyBalances: [makeBorrowSupplyBalanceDto()],
          }),
          integration: makeBorrowIntegration(),
        },
      ],
      markets: [market],
    }).items[0]!;
    const model = getBorrowPositionDetailsModel({
      locale: "en",
      position,
      t: ((key: string) => key) as TFunction,
    });

    expect(model.summary.metrics.map((metric) => metric.id)).toEqual(["debt"]);
    expect(model.currentLtv).toBeNull();
  });
});
