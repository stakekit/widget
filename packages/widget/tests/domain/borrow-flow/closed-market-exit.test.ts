import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { prepareClosedMarketExit } from "../../../src/domain/borrow-flow/closed-market-exit.ts";
import { deriveBorrowPositions } from "../../../src/domain/borrow/borrow-positions.ts";
import { MarketId } from "../../../src/domain/borrow/ids.ts";
import { WalletAddress } from "../../../src/domain/identity/identifiers.ts";
import {
  borrowWalletAddress,
  makeBorrowAccountSnapshot,
  makeBorrowDebtBalanceDto,
  makeBorrowIntegration,
  makeBorrowMarket,
  makeBorrowSupplyBalanceDto,
  usdcTokenAddress,
  wethTokenAddress,
} from "../../fixtures/borrow.ts";

const address = Schema.decodeSync(WalletAddress)(borrowWalletAddress);
const integration = makeBorrowIntegration();
const market = makeBorrowMarket();

describe("Leaving a closed Borrow market", () => {
  const closed = "delisted";
  const repay = {
    args: { marketId: closed, tokenAddress: usdcTokenAddress },
    label: "Repay",
    type: "repay" as const,
  };
  const withdraw = {
    args: {
      amountRaw: "500000000000000000",
      marketId: closed,
      tokenAddress: wethTokenAddress,
    },
    label: "Withdraw",
    type: "withdraw" as const,
  };
  const debt = makeBorrowDebtBalanceDto({
    balance: "820.123456",
    balanceUsd: "820.12",
    marketId: closed,
    pendingActions: [repay],
  });
  const supply = makeBorrowSupplyBalanceDto({
    marketId: closed,
    pendingActions: [withdraw],
  });
  const isolated = {
    availableToBorrowUsd: "0",
    currentLtv: "0.4",
    healthFactor: "2",
    liquidationThreshold: "0.85",
  };

  /** What each balance of an account outside the open markets can do. */
  const exits = (
    account: Parameters<typeof makeBorrowAccountSnapshot>[0],
    options: Partial<Parameters<typeof deriveBorrowPositions>[0]> = {}
  ) =>
    deriveBorrowPositions({
      integrationAccountSnapshots: [
        { accountSnapshot: makeBorrowAccountSnapshot(account), integration },
      ],
      markets: [market],
      ...options,
    }).unmanagedBalances.map((unmanaged) =>
      prepareClosedMarketExit({ address, unmanaged })
    );

  it("repays the whole debt", () => {
    expect(exits({ debtBalances: [debt] })).toEqual([
      {
        command: {
          action: "repay",
          address,
          args: {
            marketId: closed,
            repayAll: true,
            tokenAddress: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
          },
          integrationId: integration.id,
        },
        riskVerdict: { _tag: "Allow" },
        summary: {
          action: "repay",
          amountUsd: "820.12",
          borrowAmount: "820.123456",
          debtBalance: { after: "0", before: "820.123456" },
          existingDebtUsd: "820.12",
          loanTokenSymbol: "USDC",
          marketLabel: "USDC",
          network: "ethereum",
          projectedDebtUsd: "0",
          providerName: "Aave V3",
          riskStatus: "unavailable",
          warnings: [],
        },
      },
    ]);
  });

  it("withdraws the whole supply once it backs no debt", () => {
    expect(exits({ debtBalances: [], supplyBalances: [supply] })).toEqual([
      {
        command: {
          action: "withdraw",
          address,
          args: {
            amount: "0.5",
            marketId: closed,
            tokenAddress: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
          },
          integrationId: integration.id,
        },
        riskVerdict: { _tag: "Allow" },
        summary: {
          action: "withdraw",
          amountUsd: "1000",
          collateralAmount: "0.5",
          collateralTokenSymbol: "WETH",
          existingCollateralUsd: "1000",
          marketLabel: "WETH",
          network: "ethereum",
          projectedCollateralUsd: null,
          providerName: "Aave V3",
          riskStatus: "unavailable",
          suppliedBalance: { after: "0", before: "0.5" },
          warnings: [],
        },
      },
    ]);
  });

  it.each([
    [
      "a pool's collateral while the pool has any debt",
      {
        debtBalances: [{ ...debt, marketId: "another-closed" }],
        supplyBalances: [supply],
      },
      false,
    ],
    [
      "a pool's supply that is no collateral",
      {
        debtBalances: [debt],
        supplyBalances: [{ ...supply, isCollateral: false }],
      },
      true,
    ],
    [
      "an isolated market's collateral while that market has debt",
      {
        debtBalances: [debt],
        supplyBalances: [{ ...supply, positionState: isolated }],
      },
      false,
    ],
    [
      "an isolated market's collateral when only another market has debt",
      {
        debtBalances: [{ ...debt, marketId: "another-closed" }],
        supplyBalances: [{ ...supply, positionState: isolated }],
      },
      true,
    ],
  ])("offers a withdrawal of %s: %s", (_, account, offered) => {
    expect(exits(account).at(-1) !== null).toBe(offered);
  });

  it("offers nothing the API doesn't, or in a market it only can't read", () => {
    const account = {
      debtBalances: [debt],
      supplyBalances: [{ ...supply, isCollateral: false }],
    };
    expect(
      exits({
        debtBalances: [{ ...debt, pendingActions: [] }],
        supplyBalances: [
          { ...supply, isCollateral: false, pendingActions: [] },
        ],
      })
    ).toEqual([null, null]);
    expect(
      exits(account, {
        unreadableMarketIds: [Schema.decodeSync(MarketId)(closed)],
      })
    ).toEqual([null, null]);
  });

  it("repays a debt as last read, but withdraws no amount that may be stale", () => {
    const [repayment, withdrawal] = exits(
      {
        debtBalances: [debt],
        supplyBalances: [{ ...supply, isCollateral: false }],
      },
      { uncheckedIntegrations: [integration] }
    );
    expect(repayment?.command.args).toMatchObject({ repayAll: true });
    expect(withdrawal).toBeNull();
  });
});
