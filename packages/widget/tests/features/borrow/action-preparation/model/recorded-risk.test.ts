/**
 * What an action says about risk on accounts shaped as the Borrow API sends
 * them, whose figures and per-token balances never quite add up.
 */
import { assert, describe, expect, it } from "@effect/vitest";
import BigNumber from "bignumber.js";
import { Schema } from "effect";
import type { TFunction } from "i18next";

import {
  type BorrowPositions,
  deriveBorrowPositions,
} from "../../../../../src/domain/borrow/borrow-positions.ts";
import { decodeTokenId } from "../../../../../src/domain/borrow/ids.ts";
import type { Market } from "../../../../../src/domain/borrow/market.ts";
import { WalletAddress } from "../../../../../src/domain/identity/identifiers.ts";
import {
  type BorrowActionPreparation,
  prepareBorrowAction,
} from "../../../../../src/features/borrow/action-preparation/model/prepare.ts";
import {
  getBorrowPositionActionDescriptors,
  getBorrowPositionDetailsModel,
} from "../../../../../src/features/borrow/market-position/model/details.ts";
import { borrowPositionRow } from "../../../../../src/features/portfolio/model/position-row.ts";
import { pendingActionsCount } from "../../../../../src/features/portfolio/model/positions-list.ts";
import {
  type BorrowAccountSnapshotDto,
  type BorrowMarketDto,
  type BorrowSupplyBalanceDto,
  borrowWalletAddress,
  makeBorrowAccountSnapshot,
  makeBorrowCollateralTokenDto,
  makeBorrowDebtBalanceDto,
  makeBorrowIntegration,
  makeBorrowMarket,
  makeBorrowSupplyBalanceDto,
  usdcTokenAddress,
  wethTokenAddress,
  emptyBorrowAccount,
} from "../../../../fixtures/borrow.ts";

const wbtcTokenAddress = "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599";
const daiTokenAddress = "0x6B175474E89094C44Da98b954EedeAC495271d0F";

const address = Schema.decodeSync(WalletAddress)(borrowWalletAddress);
const integration = makeBorrowIntegration();
const t = ((key: string) => key) as TFunction;

const accountOf = (
  snapshot: Partial<BorrowAccountSnapshotDto>,
  ...markets: ReadonlyArray<Market>
) =>
  deriveBorrowPositions({
    integrationAccountSnapshots: [
      { accountSnapshot: makeBorrowAccountSnapshot(snapshot), integration },
    ],
    markets,
  });

const debtOf = (amount: string, marketId?: string) =>
  makeBorrowDebtBalanceDto({
    balance: amount,
    balanceRaw: new BigNumber(amount).shiftedBy(6).toFixed(),
    balanceUsd: new BigNumber(amount).toFixed(2),
    ...(marketId === undefined ? {} : { marketId }),
    pendingActions: [
      {
        args: {
          marketId: marketId ?? "aave-v3-ethereum-usdc",
          tokenAddress: usdcTokenAddress,
        },
        label: "Repay",
        type: "repay",
      },
    ],
  });

const supplyOf = (overrides: Partial<BorrowSupplyBalanceDto> = {}) => {
  const balance = makeBorrowSupplyBalanceDto(overrides);
  const args = {
    marketId: balance.marketId,
    tokenAddress: balance.tokenAddress,
  };
  return {
    ...balance,
    pendingActions: [
      {
        args: { ...args, amountRaw: balance.balanceRaw },
        label: "Withdraw",
        type: "withdraw",
      },
      { args, label: "Disable", type: "disableCollateral" },
    ],
  };
};

const borrow = (
  positions: BorrowPositions,
  market: Market,
  borrowAmount: string,
  collateralAmount = "0"
) =>
  prepareBorrowAction({
    _tag: "OpenPositionDraft",
    address,
    borrowAmount: new BigNumber(borrowAmount),
    collateralAmount: new BigNumber(collateralAmount),
    collateralToken: market.collateralTokens[0]!,
    integrations: [integration],
    market,
    positions,
    tokenBalances: [],
  });

const contextOf = <T extends "repay" | "withdraw" | "disableCollateral">(
  positions: BorrowPositions,
  type: T,
  tokenAddress?: string
) => {
  const context = getBorrowPositionActionDescriptors(positions.items[0]!)
    .map((action) => action.pendingContext)
    .find(
      (candidate) =>
        candidate.type === type &&
        (tokenAddress === undefined ||
          (candidate.type === "disableCollateral" &&
            candidate.action.args.tokenAddress === tokenAddress.toLowerCase()))
    );
  if (context === undefined) throw new Error(`Expected ${type}`);
  return context;
};

const repay = (
  positions: BorrowPositions,
  amount: string,
  repayAll = false
) => {
  const context = contextOf(positions, "repay");
  if (context.type !== "repay") throw new Error("Expected repay");
  return prepareBorrowAction({
    _tag: "RepayDraft",
    address,
    amount: new BigNumber(amount),
    context,
    repayAll,
    tokenBalances: null,
  });
};

const withdraw = (positions: BorrowPositions, amount: string) => {
  const context = contextOf(positions, "withdraw");
  if (context.type !== "withdraw") throw new Error("Expected withdraw");
  return prepareBorrowAction({
    _tag: "WithdrawDraft",
    address,
    amount: new BigNumber(amount),
    context,
    token: context.tokens[0]!,
  });
};

const disable = (positions: BorrowPositions, tokenAddress: string) => {
  const context = contextOf(positions, "disableCollateral", tokenAddress);
  if (context.type !== "disableCollateral") throw new Error("Expected toggle");
  return prepareBorrowAction({
    _tag: "CollateralToggleIntent",
    address,
    context,
  });
};

/** The verdict and the figures Review shows, cut to the API's four places. */
const riskOf = <P>(preparation: BorrowActionPreparation<P>) => {
  if (preparation._tag !== "Ready") throw new Error("Expected a review");
  const { riskVerdict, summary } = preparation.review;
  const cut = (value: string | undefined) =>
    value === undefined
      ? null
      : new BigNumber(value)
          .decimalPlaces(4, BigNumber.ROUND_HALF_UP)
          .toFixed();
  return {
    verdict: riskVerdict,
    ...(summary.riskStatus === "available"
      ? {
          healthFactor: cut(summary.projectedHealthFactor),
          ltv: cut(summary.projectedLtv),
        }
      : { healthFactor: "unavailable", ltv: "unavailable" }),
  };
};

const allow = { _tag: "Allow" };
const warn = { _tag: "Warn", warnings: ["RiskCapacityExceeded"] };
const blockHealthFactor = { _tag: "Block", reason: "healthFactor" };

describe("a pooled account whose balances add up to 2 cents more than its total", () => {
  const market = makeBorrowMarket();
  const positions = accountOf(
    {
      availableToBorrowUsd: "0",
      currentLtv: "0.8095",
      debtBalances: [debtOf("809.52")],
      healthFactor: "1.05",
      netWorthUsd: "190.5",
      supplyBalances: [supplyOf({ balance: "0.50001", balanceUsd: "1000.02" })],
      totalBorrowedUsd: "809.52",
      totalCollateralUsd: "1000.00",
      totalSuppliedUsd: "1000.02",
    },
    market
  );

  it("keeps the API's health factor, LTV and liquidation alert", () => {
    const model = getBorrowPositionDetailsModel({
      locale: "en",
      position: positions.items[0]!,
      t,
    });

    expect(model.healthFactor?.toFixed()).toBe("1.05");
    expect(model.currentLtv?.toFixed()).toBe("0.8095");
    expect(model.riskBand).toBe("danger");
    expect(model.riskAlert?.tone).toBe("danger");
  });

  it("blocks withdrawing 80% of the collateral", () => {
    expect(riskOf(withdraw(positions, "0.400008")).verdict).toEqual(
      blockHealthFactor
    );
  });
});

describe("a pooled account with three collaterals rounded to the cent", () => {
  const collaterals = [
    { address: wethTokenAddress, limits: ["0.8", "0.83"], symbol: "WETH" },
    { address: wbtcTokenAddress, limits: ["0.73", "0.78"], symbol: "WBTC" },
    { address: daiTokenAddress, limits: ["0.75", "0.78"], symbol: "DAI" },
  ] as const;
  const market = makeBorrowMarket({
    collateralTokens: collaterals.map(
      ({ address, limits: [maxLtv, liquidationThreshold], symbol }) =>
        makeBorrowCollateralTokenDto({
          liquidationThreshold,
          maxLtv,
          priceUsd: "1",
          token: { address, decimals: 18, name: symbol, symbol },
        })
    ),
  });
  // $333.335 of each: the balances round up, the total and the limits down.
  const positions = accountOf(
    {
      availableToBorrowUsd: "60.00",
      currentLtv: "0.7000",
      debtBalances: [debtOf("700")],
      healthFactor: "1.138100690476190476",
      liquidationThreshold: "0.7966",
      maxLtv: "0.76",
      supplyBalances: collaterals.map(({ address, symbol }) =>
        supplyOf({
          balance: "333.335",
          balanceUsd: "333.34",
          tokenAddress: address,
          tokenSymbol: symbol,
        })
      ),
      totalBorrowedUsd: "700.00",
      totalCollateralUsd: "1000.00",
      totalSuppliedUsd: "1000.02",
    },
    market
  );

  it("knows its limits well enough to block a withdrawal", () => {
    // 796.67 - 276.67 = 520 of capacity behind $700.
    expect(riskOf(withdraw(positions, "333.335"))).toMatchObject({
      healthFactor: "0.7429",
      verdict: blockHealthFactor,
    });
  });
});

describe("a pooled account with a debt of about a cent", () => {
  // $0.0149 of debt reads $0.01, a third less than the health factor knows.
  const market = makeBorrowMarket();
  const positions = accountOf(
    {
      currentLtv: "0.0000",
      debtBalances: [debtOf("0.0149")],
      healthFactor: "57046.979865771812080536",
      supplyBalances: [supplyOf()],
      totalBorrowedUsd: "0.01",
      totalCollateralUsd: "1000.00",
      totalSuppliedUsd: "1000.00",
    },
    market
  );

  it("can borrow up to its $850 and $800 of capacity", () => {
    expect(riskOf(borrow(positions, market, "700"))).toEqual({
      healthFactor: "1.2143",
      ltv: "0.7",
      verdict: allow,
    });
  });

  it("still blocks when the API's total cuts the debt to nothing", () => {
    // $0.005 owed: its balance reads $0.01, the account's total $0.00.
    const cutToNothing = accountOf(
      {
        currentLtv: "0.0000",
        debtBalances: [debtOf("0.005")],
        healthFactor: "170000",
        supplyBalances: [supplyOf()],
        totalBorrowedUsd: "0.00",
        totalCollateralUsd: "1000.00",
        totalSuppliedUsd: "1000.00",
      },
      market
    );
    expect(riskOf(withdraw(cutToNothing, "0.5")).verdict).toEqual(
      blockHealthFactor
    );
  });

  it("still blocks withdrawing all of its collateral", () => {
    expect(riskOf(withdraw(positions, "0.5")).verdict).toEqual(
      blockHealthFactor
    );
  });

  it("can take out most of its collateral", () => {
    expect(riskOf(withdraw(positions, "0.35"))).toMatchObject({
      healthFactor: "17114.094",
      verdict: allow,
    });
  });
});

describe("a pooled account repaying in full", () => {
  // 100.40 USDT at a price the catalog rounds to $1.00, worth $100.80.
  const market = makeBorrowMarket();
  const other = makeBorrowMarket({ id: "aave-v3-ethereum-dai" });
  const owing = (
    debtBalances: BorrowAccountSnapshotDto["debtBalances"],
    totalBorrowedUsd: string,
    healthFactor: string
  ) =>
    accountOf(
      {
        currentLtv: "0.1000",
        debtBalances,
        healthFactor,
        supplyBalances: [supplyOf()],
        totalBorrowedUsd,
        totalCollateralUsd: "1000.00",
        totalSuppliedUsd: "1000.00",
      },
      market,
      other
    );
  const own = { ...debtOf("100.4"), balanceUsd: "100.80" };

  it.each([
    ["Repay all", "0", true],
    ["its whole amount typed", "100.4", false],
  ])("has no LTV or health factor left after %s", (_, amount, repayAll) => {
    const positions = owing([own], "100.80", "8.432539682539682539");

    expect(riskOf(repay(positions, amount, repayAll))).toEqual({
      healthFactor: null,
      ltv: "0",
      verdict: allow,
    });
  });

  it("keeps only what is owed in another market", () => {
    const positions = owing(
      [own, debtOf("49.2", other.id)],
      "150.00",
      "5.666666666666666666"
    );

    // $850 of capacity behind the other $49.20.
    expect(riskOf(repay(positions, "0", true))).toEqual({
      healthFactor: "17.2764",
      ltv: "0.0492",
      verdict: allow,
    });
  });

  it("is Risk Unavailable while another debt has no price", () => {
    const positions = owing(
      [
        own,
        {
          ...debtOf("0.004", "delisted"),
          balanceUsd: "0.00",
        },
      ],
      "100.80",
      "8.432539682539682539"
    );

    expect(riskOf(repay(positions, "0", true)).healthFactor).toBe(
      "unavailable"
    );
  });
});

describe("a pooled account whose markets describe its collateral differently", () => {
  // One market row is older than the others, from before a sync.
  const market = makeBorrowMarket();
  const stale = makeBorrowMarket({
    collateralTokens: [
      makeBorrowCollateralTokenDto({ liquidationThreshold: "0.83" }),
    ],
    id: "aave-v3-ethereum-dai",
  });
  const positions = accountOf(
    {
      supplyBalances: [supplyOf()],
      totalCollateralUsd: "1000.00",
      totalSuppliedUsd: "1000.00",
    },
    market,
    stale
  );

  it("still projects, and warns at most when that collateral leaves", () => {
    expect(riskOf(borrow(positions, market, "100"))).toEqual({
      healthFactor: "1.7",
      ltv: "0.5",
      verdict: allow,
    });
    expect(riskOf(withdraw(positions, "0.4")).verdict).toEqual(warn);
  });
});

describe("a pooled account in e-mode", () => {
  // Base limits of 80% and 85%; the account's own are 93% and 95%.
  const market = makeBorrowMarket();
  const positions = accountOf(
    {
      availableToBorrowUsd: "80.00",
      currentLtv: "0.8500",
      debtBalances: [debtOf("850")],
      healthFactor: "1.117647058823529411",
      liquidationThreshold: "0.95",
      maxLtv: "0.93",
      supplyBalances: [supplyOf()],
      totalBorrowedUsd: "850.00",
      totalCollateralUsd: "1000.00",
      totalSuppliedUsd: "1000.00",
    },
    market
  );

  it("shows the account's max LTV and liquidation threshold", () => {
    const model = getBorrowPositionDetailsModel({
      locale: "en",
      position: positions.items[0]!,
      t,
    });

    expect(model.maxLtv?.toFixed()).toBe("0.93");
    expect(model.liquidationThreshold?.toFixed()).toBe("0.95");
  });

  it.each([
    ["1", { healthFactor: "1.1163", ltv: "0.851", verdict: allow }],
    ["40", { healthFactor: "1.0674", ltv: "0.89", verdict: allow }],
  ])("allows borrowing $%s within the account's limits", (amount, risk) => {
    expect(riskOf(borrow(positions, market, amount))).toEqual(risk);
  });

  it("shows repaying $20 raising the health factor", () => {
    expect(riskOf(repay(positions, "20"))).toEqual({
      healthFactor: "1.1446",
      ltv: "0.83",
      verdict: allow,
    });
  });

  it("warns, never blocks, on a withdrawal it can't value at e-mode's limits", () => {
    // $600 left at the account's 95%: 570 of capacity behind $850.
    expect(riskOf(withdraw(positions, "0.2"))).toEqual({
      healthFactor: "0.6706",
      ltv: "1.4167",
      verdict: warn,
    });
  });

  it("blocks a borrow behind more collateral only when it fails with that counted in full", () => {
    // $950 of capacity and $2,000 more WETH, which e-mode lends $1,900 on.
    expect(riskOf(borrow(positions, market, "1950", "1")).verdict).toEqual(
      warn
    );
    expect(riskOf(borrow(positions, market, "2500", "1")).verdict).toEqual(
      blockHealthFactor
    );
  });

  it("still blocks withdrawing everything behind the debt", () => {
    expect(riskOf(withdraw(positions, "0.5")).verdict).toEqual(
      blockHealthFactor
    );
  });
});

describe("a pooled account in e-mode that holds only collateral outside its category", () => {
  // DAI keeps its base 75% and 78%, so the account's limits don't show the
  // e-mode that would lend 93% of wstETH, 78.5% at its base limits.
  const wstEth = makeBorrowCollateralTokenDto({
    liquidationThreshold: "0.81",
    maxLtv: "0.785",
    priceUsd: "4000",
    token: {
      address: "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0",
      decimals: 18,
      name: "Wrapped stETH",
      symbol: "wstETH",
    },
  });
  const market = makeBorrowMarket({
    collateralTokens: [
      wstEth,
      makeBorrowCollateralTokenDto({
        liquidationThreshold: "0.78",
        maxLtv: "0.75",
        priceUsd: "1",
        token: {
          address: daiTokenAddress,
          decimals: 18,
          name: "DAI",
          symbol: "DAI",
        },
      }),
    ],
  });
  const positions = accountOf(
    {
      availableToBorrowUsd: "650.00",
      currentLtv: "0.1000",
      debtBalances: [debtOf("100")],
      healthFactor: "7.8",
      liquidationThreshold: "0.78",
      maxLtv: "0.75",
      supplyBalances: [
        supplyOf({
          balance: "1000",
          balanceUsd: "1000.00",
          tokenAddress: daiTokenAddress,
          tokenSymbol: "DAI",
        }),
      ],
      totalBorrowedUsd: "100.00",
      totalCollateralUsd: "1000.00",
      totalSuppliedUsd: "1000.00",
    },
    market
  );

  it.each([
    ["3700", allow],
    ["4050", warn],
    ["4200", warn],
    // $780 and all $4,000 of the wstETH can't back $6,100.
    ["6000", blockHealthFactor],
  ])(
    "gives a borrow of $%s behind 1 new wstETH its verdict",
    (amount, verdict) => {
      expect(riskOf(borrow(positions, market, amount, "1")).verdict).toEqual(
        verdict
      );
    }
  );
});

describe("a first borrow from a pooled account", () => {
  const market = makeBorrowMarket({
    collateralTokens: [
      makeBorrowCollateralTokenDto(),
      makeBorrowCollateralTokenDto({
        liquidationThreshold: "0.78",
        maxLtv: "0.75",
        priceUsd: "1",
        token: {
          address: daiTokenAddress,
          decimals: 18,
          name: "DAI",
          symbol: "DAI",
        },
      }),
    ],
  });
  const debtFree = {
    availableToBorrowUsd: "0",
    currentLtv: "0",
    debtBalances: [],
    healthFactor: null,
    totalBorrowedUsd: "0",
  };

  it("warns at most behind collateral that e-mode, which the API leaves out of an empty account, could value higher", () => {
    const positions = accountOf(
      { ...debtFree, liquidationThreshold: "0", maxLtv: "0" },
      market
    );

    // $2,000 of WETH lends $1,900 at e-mode's 95%, $1,700 at its base 85%.
    expect(riskOf(borrow(positions, market, "1850", "1"))).toEqual({
      healthFactor: "0.9189",
      ltv: "0.925",
      verdict: warn,
    });
    // No category lends more than the collateral is worth.
    expect(riskOf(borrow(positions, market, "2200", "1")).verdict).toEqual(
      blockHealthFactor
    );
  });

  it("warns at most behind collateral its current limits say nothing about", () => {
    // DAI outside the account's e-mode category keeps its base limits.
    const positions = accountOf(
      {
        ...debtFree,
        liquidationThreshold: "0.78",
        maxLtv: "0.75",
        supplyBalances: [
          supplyOf({
            balance: "100",
            balanceUsd: "100.00",
            tokenAddress: daiTokenAddress,
            tokenSymbol: "DAI",
          }),
        ],
        totalCollateralUsd: "100.00",
        totalSuppliedUsd: "100.00",
      },
      market
    );

    expect(riskOf(borrow(positions, market, "1900", "1")).verdict).toEqual(
      warn
    );
  });

  it("still blocks past the account's own limits", () => {
    const positions = accountOf(
      {
        ...debtFree,
        supplyBalances: [supplyOf()],
        totalCollateralUsd: "1000.00",
        totalSuppliedUsd: "1000.00",
      },
      market
    );

    expect(riskOf(borrow(positions, market, "900")).verdict).toEqual(
      blockHealthFactor
    );
    expect(riskOf(borrow(positions, market, "2750", "1")).verdict).toEqual(
      blockHealthFactor
    );
  });
});

describe("a pooled account in e-mode with collateral outside its category", () => {
  // $90,000 of wstETH at e-mode's 93% and 95.5%, 78.5% and 81% at its base
  // limits, and $10,000 of USDC at its own 75% and 78%.
  const wstEthAddress = "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0";
  const collaterals = [
    {
      tokenAddress: wstEthAddress,
      amount: "22.5",
      limits: ["0.785", "0.81"],
      priceUsd: "4000",
      symbol: "wstETH",
      valueUsd: "90000.00",
    },
    {
      tokenAddress: usdcTokenAddress,
      amount: "10000",
      limits: ["0.75", "0.78"],
      priceUsd: "1",
      symbol: "USDC",
      valueUsd: "10000.00",
    },
  ] as const;
  const market = makeBorrowMarket({
    collateralTokens: collaterals.map(
      ({
        limits: [maxLtv, liquidationThreshold],
        priceUsd,
        symbol,
        tokenAddress,
      }) =>
        makeBorrowCollateralTokenDto({
          liquidationThreshold,
          maxLtv,
          priceUsd,
          token: { address: tokenAddress, decimals: 18, name: symbol, symbol },
        })
    ),
  });
  const owing = (debt: string) =>
    accountOf(
      {
        currentLtv: new BigNumber(debt).dividedBy(100_000).toFixed(4),
        debtBalances: [debtOf(debt)],
        healthFactor: new BigNumber(93_750).dividedBy(debt).toFixed(18),
        liquidationThreshold: "0.9375",
        maxLtv: "0.912",
        supplyBalances: collaterals.map(
          ({ amount, symbol, tokenAddress, valueUsd }) =>
            supplyOf({
              balance: amount,
              balanceUsd: valueUsd,
              tokenAddress,
              tokenSymbol: symbol,
            })
        ),
        totalBorrowedUsd: `${debt}.00`,
        totalCollateralUsd: "100000.00",
        totalSuppliedUsd: "100000.00",
      },
      market
    );

  it.each([
    { debt: "5500", healthFactor: "1.4182", ltv: "0.55", verdict: allow },
    { debt: "7000", healthFactor: "1.1143", ltv: "0.7", verdict: allow },
    // Aave rejects it, but only its own prices are sure to.
    { debt: "7900", healthFactor: "0.9873", ltv: "0.79", verdict: warn },
  ])(
    "counts the USDC left behind a debt of $debt at its own limits",
    ({ debt, ...risk }) => {
      expect(riskOf(withdraw(owing(debt), "22.5"))).toEqual(risk);
      expect(riskOf(disable(owing(debt), wstEthAddress))).toEqual(risk);
    }
  );

  it("takes e-mode's part out with the wstETH, however little leaves", () => {
    // $15,000 at 95.5% and $10,000 at 78%: 22,125 behind $20,000.
    expect(riskOf(withdraw(owing("20000"), "18.75"))).toEqual({
      healthFactor: "1.1063",
      ltv: "0.8",
      verdict: allow,
    });
    // $1,000 of it leaves: 92,795 behind $80,000.
    expect(riskOf(withdraw(owing("80000"), "0.25"))).toEqual({
      healthFactor: "1.1599",
      ltv: "0.8081",
      verdict: allow,
    });
  });

  it("never counts what stays for more than it surely makes", () => {
    // The wstETH alone makes 85,950. The API doesn't say so: with the USDC
    // counted in full, it makes at least 83,750 behind $80,000.
    expect(riskOf(disable(owing("80000"), usdcTokenAddress))).toEqual({
      healthFactor: "1.0469",
      ltv: "0.8889",
      verdict: allow,
    });
  });
});

describe("limits a withdrawal leaves an account in e-mode", () => {
  const usdeTokenAddress = "0x4c9EDD5852cd905f086C759E8383e09bff1E68B3";
  const summaryOf = <P>(preparation: BorrowActionPreparation<P>) =>
    preparation._tag === "Ready" ? preparation.review.summary : null;

  it("keeps the account's own when it holds a single collateral", () => {
    const market = makeBorrowMarket();
    const positions = accountOf(
      {
        currentLtv: "0.1100",
        debtBalances: [debtOf("110")],
        healthFactor: "8.636363636363636363",
        liquidationThreshold: "0.95",
        maxLtv: "0.93",
        supplyBalances: [supplyOf()],
        totalBorrowedUsd: "110.00",
        totalCollateralUsd: "1000.00",
        totalSuppliedUsd: "1000.00",
      },
      market
    );
    const result = withdraw(positions, "0.45");

    // $100 left at 95%: 95 of capacity behind $110.
    expect(riskOf(result)).toEqual({
      healthFactor: "0.8636",
      ltv: "1.1",
      verdict: warn,
    });
    expect(summaryOf(result)).toMatchObject({ maxLtv: "0.93" });
  });

  it("is Risk Unavailable rather than above any limit the rest can have", () => {
    // $500 of WETH counts at 95% and $500 of USDe, which the API doesn't
    // describe, at 90%. Taking out the WETH at its base 60% would leave the
    // USDe at more than 100%.
    const market = makeBorrowMarket({
      collateralTokens: [
        makeBorrowCollateralTokenDto({
          liquidationThreshold: "0.6",
          maxLtv: "0.5",
        }),
      ],
    });
    const positions = accountOf(
      {
        currentLtv: "0.4000",
        debtBalances: [debtOf("400")],
        healthFactor: "2.3125",
        liquidationThreshold: "0.925",
        maxLtv: "0.905",
        supplyBalances: [
          supplyOf({ balance: "0.25", balanceUsd: "500.00" }),
          supplyOf({
            balance: "500",
            balanceUsd: "500.00",
            tokenAddress: usdeTokenAddress,
            tokenSymbol: "USDe",
          }),
        ],
        totalBorrowedUsd: "400.00",
        totalCollateralUsd: "1000.00",
        totalSuppliedUsd: "1000.00",
      },
      market
    );

    expect(riskOf(withdraw(positions, "0.25"))).toMatchObject({
      healthFactor: "unavailable",
      ltv: "unavailable",
    });
  });
});

describe("a pooled account holding collateral the API doesn't describe", () => {
  // Aave leaves a frozen or zero-LTV reserve out of its markets' collateral.
  const usdtTokenAddress = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
  const market = makeBorrowMarket();
  const holding = (debt: string, healthFactor: string, currentLtv: string) =>
    accountOf(
      {
        availableToBorrowUsd: "0",
        currentLtv,
        debtBalances: [debtOf(debt)],
        healthFactor,
        liquidationThreshold: "0.815",
        maxLtv: "0.4",
        supplyBalances: [
          supplyOf({ balance: "0.25", balanceUsd: "500.00" }),
          supplyOf({
            balance: "500",
            balanceRaw: "500000000",
            balanceUsd: "500.00",
            marketId: "aave-v3-ethereum-usdt",
            tokenAddress: usdtTokenAddress,
            tokenSymbol: "USDT",
          }),
        ],
        totalBorrowedUsd: debt,
        totalCollateralUsd: "1000.00",
        totalSuppliedUsd: "1000.00",
      },
      market
    );

  it("projects a borrow from the account's own figures", () => {
    expect(
      riskOf(borrow(holding("200", "4.075", "0.2"), market, "100"))
    ).toEqual({ healthFactor: "2.7167", ltv: "0.3", verdict: allow });
  });

  it("warns at most when described collateral leaves", () => {
    // 815 - 425 = 390 of capacity behind $450: past the 5% margin.
    expect(
      riskOf(withdraw(holding("450", "1.811111111111111111", "0.45"), "0.25"))
    ).toEqual({ healthFactor: "0.8667", ltv: "0.9", verdict: warn });
  });

  it("is Risk Unavailable when the undescribed collateral changes", () => {
    expect(
      riskOf(disable(holding("200", "4.075", "0.2"), usdtTokenAddress))
    ).toEqual({
      healthFactor: "unavailable",
      ltv: "unavailable",
      verdict: allow,
    });
  });

  it("warns on that change once the position is in caution", () => {
    const result = disable(
      holding("600", "1.358333333333333333", "0.6"),
      usdtTokenAddress
    );
    expect(riskOf(result).verdict).toEqual({
      _tag: "Warn",
      warnings: ["RiskUnavailable"],
    });
    expect(result._tag === "Ready" && result.warnings).toEqual([
      "RiskUnavailable",
    ]);
  });
});

describe("a pooled account past a max LTV its zero-LTV collateral lowers", () => {
  // $10,000 of WETH (80% / 83%) and $10,000 of USDC (0% / 78%) behind $9,000.
  const market = makeBorrowMarket({
    collateralTokens: [
      makeBorrowCollateralTokenDto({ liquidationThreshold: "0.83" }),
    ],
  });
  const position = accountOf(
    {
      availableToBorrowUsd: "0.00",
      currentLtv: "0.4500",
      debtBalances: [debtOf("9000")],
      healthFactor: "1.788888888888888888",
      liquidationThreshold: "0.805",
      maxLtv: "0.4",
      supplyBalances: [
        supplyOf({ balance: "5", balanceUsd: "10000.00" }),
        supplyOf({
          balance: "10000",
          balanceUsd: "10000.00",
          tokenAddress: usdcTokenAddress,
          tokenSymbol: "USDC",
        }),
      ],
      totalBorrowedUsd: "9000.00",
      totalCollateralUsd: "20000.00",
      totalSuppliedUsd: "20000.00",
    },
    market
  ).items[0]!;

  it("is safe at a health factor of 1.79", () => {
    const model = getBorrowPositionDetailsModel({ locale: "en", position, t });

    expect(model.riskBand).toBe("safe");
    expect(model.riskAlert).toBeNull();
    expect(
      borrowPositionRow({ locale: "en", position, t }).status
    ).toBeUndefined();
    expect(pendingActionsCount([], [position])).toBe(0);
  });
});

const isolatedMarket = (overrides: Partial<BorrowMarketDto> = {}) =>
  makeBorrowMarket({
    availableLiquidity: "5000000",
    availableLiquidityRaw: "5000000000000",
    collateralTokens: [
      makeBorrowCollateralTokenDto({
        liquidationThreshold: "0.86",
        maxLtv: "0.86",
      }),
    ],
    id: "morpho-blue-ethereum-weth-usdc",
    type: "isolated",
    ...overrides,
  });

/** WETH at $2,000 behind `debt` USDC in one isolated market. */
const isolatedAccount = (
  market: Market,
  {
    collateralUsd,
    debt,
    ...positionState
  }: {
    readonly availableToBorrowUsd: string;
    readonly collateralUsd: number;
    readonly currentLtv: string;
    readonly debt: string;
    readonly healthFactor: string | null;
  }
) =>
  accountOf(
    {
      availableToBorrowUsd: null,
      debtBalances: debt === "0" ? [] : [debtOf(debt, market.id)],
      healthFactor: null,
      supplyBalances: [
        supplyOf({
          balance: String(collateralUsd / 2000),
          balanceUsd: collateralUsd.toFixed(2),
          marketId: market.id,
          positionState: { ...positionState, liquidationThreshold: "0.8600" },
        }),
      ],
      totalBorrowedUsd: debt,
      totalCollateralUsd: collateralUsd.toFixed(2),
      totalSuppliedUsd: collateralUsd.toFixed(2),
    },
    market
  );

describe("an isolated position under 1% LTV", () => {
  it.each([
    {
      amount: "171900",
      collateralUsd: 200_000,
      currentLtv: "0.0001",
      debt: "29",
      healthFactor: "5931.0345",
      projected: "1.0004",
    },
    {
      amount: "100000",
      collateralUsd: 200_000,
      currentLtv: "0.0002",
      debt: "30",
      healthFactor: "5733.3333",
      projected: "1.7195",
    },
    {
      amount: "17100",
      collateralUsd: 20_000,
      currentLtv: "0.0015",
      debt: "29",
      healthFactor: "593.1034",
      projected: "1.0041",
    },
    {
      amount: "17000",
      collateralUsd: 20_000,
      currentLtv: "0.0053",
      debt: "105",
      healthFactor: "163.8095",
      projected: "1.0056",
    },
  ])(
    "projects borrowing $amount over $debt at a health factor of $projected",
    ({ amount, projected, ...state }) => {
      const market = isolatedMarket();
      const positions = isolatedAccount(market, {
        ...state,
        availableToBorrowUsd: "0.00",
      });

      expect(riskOf(borrow(positions, market, amount))).toMatchObject({
        healthFactor: projected,
        verdict: allow,
      });
    }
  );
});

describe("isolated headroom priced at more places than the market shows", () => {
  // Lista prices headroom at $0.996, and the market's loan price at $1.00.
  const holding = (
    collateralUsd: number,
    liquidity: string,
    headroom: string
  ) => {
    const market = isolatedMarket({
      availableLiquidity: liquidity,
      availableLiquidityRaw: new BigNumber(liquidity).shiftedBy(6).toFixed(),
    });
    const positions = isolatedAccount(market, {
      availableToBorrowUsd: headroom,
      collateralUsd,
      currentLtv: "0",
      debt: "0",
      healthFactor: null,
    });
    return (amount: string) => borrow(positions, market, amount);
  };

  it("estimates when the market's 20,000 of liquidity may cap it", () => {
    const result = holding(30_000, "20000", "19920.00")("19980");

    expect(riskOf(result)).toEqual({
      healthFactor: "1.2913",
      ltv: "0.666",
      verdict: allow,
    });
    expect(result._tag === "Ready" && result.review.summary).toMatchObject({
      riskIsEstimate: true,
    });
  });
});

describe("isolated headroom read at another moment than the market", () => {
  const borrowing = (
    amount: string,
    collateralUsd: number,
    headroom: string,
    read: Partial<BorrowMarketDto>
  ) => {
    const market = isolatedMarket(read);
    const positions = isolatedAccount(market, {
      availableToBorrowUsd: headroom,
      collateralUsd,
      currentLtv: "0",
      debt: "0",
      healthFactor: null,
    });
    return borrow(positions, market, amount);
  };

  it("warns at most once the loan token's price has moved", () => {
    // $17,200 at $1.00 is 17,200 tokens of capacity, not the 17,030 at $1.01.
    expect(
      riskOf(
        borrowing("17150", 20_000, "17200.00", { loanTokenPriceUsd: "1.01" })
      ).verdict
    ).toEqual(warn);
  });

  it("estimates from display prices once the market has more to lend", () => {
    // $1,000,000 of collateral, its headroom capped at the $100,000 left then.
    const result = borrowing("150000", 1_000_000, "100000.00", {
      availableLiquidity: "200000",
      availableLiquidityRaw: "200000000000",
    });

    expect(riskOf(result)).toEqual({
      healthFactor: "5.7333",
      ltv: "0.15",
      verdict: allow,
    });
    expect(result._tag === "Ready" && result.review.summary).toMatchObject({
      riskIsEstimate: true,
    });
  });
});

describe("an isolated borrow whose fee the API only estimates", () => {
  // Limits of 86%: each WETH lends 1,720 USDC.
  const borrowing = (
    fees: Partial<BorrowMarketDto>,
    debt: string,
    amount: string,
    collateralAmount?: string
  ) => {
    const market = isolatedMarket(fees);
    const positions = isolatedAccount(market, {
      availableToBorrowUsd: "0.00",
      collateralUsd: 2000,
      currentLtv: new BigNumber(debt).dividedBy(2000).toFixed(4),
      debt,
      healthFactor: new BigNumber(1720).dividedBy(debt).toFixed(4),
    });
    return riskOf(borrow(positions, market, amount, collateralAmount)).verdict;
  };
  const allocator = {
    originationFeeBps: "100",
    originationFeeWrapperAddress: "0x3C778911B9e36eA8CE53dBF211a203e3300939b6",
  };
  const supplyFee = { supplyCollateralFeeBps: "100" };

  it("warns when only an allocator's default fee takes it past the limit", () => {
    // The market's own fee can be lower: 1,718 owed without one.
    expect(borrowing(allocator, "1000", "718")).toEqual(warn);
  });

  it("warns when only a supply fee takes it past the limit", () => {
    // A top-up can be free: 3,430 owed against 3,440 without the fee.
    expect(borrowing(supplyFee, "100", "3330", "1")).toEqual(warn);
  });

  it("still blocks what no fee would save", () => {
    expect(borrowing(allocator, "1000", "725")).toEqual(blockHealthFactor);
    expect(borrowing(supplyFee, "100", "3345", "1")).toEqual(blockHealthFactor);
  });

  it("still blocks on a BlueBundle fee, which the API charges as published", () => {
    expect(
      borrowing({ blueBundleOriginationFeeBps: "100" }, "1000", "718")
    ).toEqual(blockHealthFactor);
  });
});

describe("an isolated position whose market lends less than it liquidates at", () => {
  // Lista keeps max LTV 2% under the 86% it liquidates at.
  const market = isolatedMarket({
    collateralTokens: [
      makeBorrowCollateralTokenDto({
        liquidationThreshold: "0.86",
        maxLtv: "0.8428",
      }),
    ],
  });
  const positions = isolatedAccount(market, {
    availableToBorrowUsd: "720.00",
    collateralUsd: 2000,
    currentLtv: "0.5000",
    debt: "1000",
    healthFactor: "1.7200",
  });

  it("shows the market's max LTV now and after a borrow", () => {
    expect(positions.items[0]!.risk.current?.maxLtv?.toFixed()).toBe("0.8428");
    const result = borrow(positions, market, "100");
    expect(result._tag === "Ready" && result.review.summary).toMatchObject({
      maxLtv: "0.8428",
    });
  });

  it.each([
    ["685", allow],
    ["715", warn],
    ["730", blockHealthFactor],
  ])("gives a borrow of %s over 1,000 its verdict", (amount, verdict) => {
    expect(riskOf(borrow(positions, market, amount)).verdict).toEqual(verdict);
  });
});

describe("a first borrow on an isolated market", () => {
  const market = isolatedMarket();
  const nothing = deriveBorrowPositions({
    integrationAccountSnapshots: [
      {
        accountSnapshot: emptyBorrowAccount(),
        integration: makeBorrowIntegration(),
      },
    ],
    markets: [market],
  });

  it("projects from display prices and says it is an estimate", () => {
    const result = borrow(nothing, market, "1000", "1");

    expect(riskOf(result)).toEqual({
      healthFactor: "1.72",
      ltv: "0.5",
      verdict: allow,
    });
    expect(result._tag === "Ready" && result.review.summary).toMatchObject({
      riskIsEstimate: true,
    });
  });

  it.each([
    ["1720", allow],
    ["1800", warn],
    ["1807", warn],
    ["6000", warn],
  ])(
    "warns at most about borrowing %s USDC against 1,720 of capacity",
    (amount, verdict) => {
      expect(riskOf(borrow(nothing, market, amount, "1")).verdict).toEqual(
        verdict
      );
    }
  );

  it("never blocks a borrow whose collateral the API may not see", () => {
    // Collateral supplied outside the API would back it.
    expect(riskOf(borrow(nothing, market, "1000")).verdict).toEqual(warn);
  });

  it("is not an estimate while nothing is borrowed", () => {
    const result = borrow(nothing, market, "0", "1");
    expect(
      result._tag === "Ready" && "riskIsEstimate" in result.review.summary
    ).toBe(false);
  });

  it("doesn't read headroom the market's liquidity caps as the collateral's value", () => {
    // $1,000,000 of collateral in a market with $50,000 left to lend.
    const drained = isolatedMarket({
      availableLiquidity: "50000",
      availableLiquidityRaw: "50000000000",
    });
    const positions = isolatedAccount(drained, {
      availableToBorrowUsd: "50000.00",
      collateralUsd: 1_000_000,
      currentLtv: "0",
      debt: "0",
      healthFactor: null,
    });

    expect(riskOf(borrow(positions, drained, "45000"))).toEqual({
      healthFactor: "19.1111",
      ltv: "0.045",
      verdict: allow,
    });
    const past = borrow(positions, drained, "50100");
    expect(riskOf(past).verdict).toEqual(allow);
    expect(past._tag === "Ready" && past.warnings).toEqual([
      "AmountExceedsAvailableLiquidity",
    ]);
  });
});

describe("any position with debt", () => {
  const between = (minimum: number, maximum: number) =>
    Schema.Int.check(Schema.isBetween({ maximum, minimum }));
  const inputs = {
    collateralCents: between(1, 100_000_000),
    /** In a hundredth of a cent, so many debts are less than a cent or two. */
    debt: Schema.Union([between(1, 500), between(1, 1_000_000_000)]),
    /** An account in e-mode has other limits than its collateral's 80% / 85%. */
    eMode: Schema.Boolean,
    /** How much of what it can the change moves; all of it at 1,000. */
    share: Schema.Union([Schema.Literal(1000), between(1, 1000)]),
    type: Schema.Literals(["pool", "isolated"]),
  };
  type Account = {
    readonly [K in keyof typeof inputs]: (typeof inputs)[K]["Type"];
  };
  // A failure must reproduce, so the generated accounts stay the same.
  const options = { arbitrary: { runs: 500, seed: "borrow-risk" } };

  /** An account as the protocol holds it, and as the API rounds it. */
  const accountWith = ({
    collateralCents,
    debt: debtUnits,
    eMode,
    share,
    type,
  }: Account) => {
    const market = makeBorrowMarket({ type });
    const collateral = new BigNumber(collateralCents).shiftedBy(-2);
    const debt = new BigNumber(debtUnits).shiftedBy(-4);
    const threshold = eMode ? "0.95" : "0.85";
    const poolMaxLtv = eMode ? "0.93" : "0.8";
    const cut = (value: BigNumber, places: number) =>
      value.toFixed(places, BigNumber.ROUND_DOWN);
    const currentLtv = debt.dividedBy(collateral).toFixed(4);
    const healthFactor = collateral.multipliedBy(threshold).dividedBy(debt);
    const risk = accountOf(
      {
        currentLtv,
        debtBalances: [debtOf(debt.toFixed())],
        healthFactor: cut(healthFactor, 18),
        liquidationThreshold: threshold,
        maxLtv: poolMaxLtv,
        supplyBalances: [
          supplyOf({
            balance: collateral.dividedBy(2000).toFixed(),
            balanceUsd: collateral.toFixed(2),
            positionState: {
              availableToBorrowUsd: "0.00",
              currentLtv,
              healthFactor: healthFactor.toFixed(4),
              liquidationThreshold: threshold,
            },
          }),
        ],
        totalBorrowedUsd: cut(debt, 2),
        totalCollateralUsd: cut(collateral, 2),
        totalSuppliedUsd: cut(collateral, 2),
      },
      market
    ).riskFor(market)!;
    return {
      collateral,
      debt,
      market,
      maxLtv: type === "pool" ? poolMaxLtv : threshold,
      risk,
      /** `of` in tokens of six decimals, cut so it never moves more. */
      part: (of: BigNumber) =>
        of
          .multipliedBy(share)
          .dividedBy(1000)
          .decimalPlaces(6, BigNumber.ROUND_DOWN),
      threshold,
    };
  };

  it.prop(
    "leaves the current figures as they are when nothing changes",
    inputs,
    (account) => {
      const { market, risk } = accountWith(account);
      const nothing = new BigNumber(0);

      for (const changes of [
        [],
        [{ amount: nothing, marketId: market.id, type: "borrow" as const }],
      ]) {
        const proposal = risk.propose(changes);
        assert.deepStrictEqual(proposal.figures, risk.current);
        assert.deepStrictEqual(proposal.totals, risk.totals);
        assert.deepStrictEqual(proposal.verdict, { _tag: "Allow" });
      }
    },
    options
  );

  it.prop(
    "never loses health factor by repaying, and has none once repaid in full",
    inputs,
    (account) => {
      const { debt, market, part, risk } = accountWith(account);
      const amount = part(debt);
      const { figures, totals, verdict } = risk.propose([
        { amount, marketId: market.id, type: "repay" },
      ]);

      assert.deepStrictEqual(verdict, { _tag: "Allow" });
      if (amount.eq(debt)) {
        assert.isNull(figures?.healthFactor);
        assert.isTrue(figures?.ltv.isZero());
        assert.isTrue(totals.debtUsd?.isZero());
      } else {
        assert.isTrue(
          figures?.healthFactor?.gte(risk.current?.healthFactor ?? 0)
        );
      }
    },
    options
  );

  it.prop(
    "never blocks a borrow the protocol accepts",
    inputs,
    (account) => {
      const { collateral, debt, market, maxLtv, part, risk } =
        accountWith(account);
      const room = collateral.multipliedBy(maxLtv).minus(debt);
      if (!room.gt(0)) return;
      const { verdict } = risk.propose([
        { amount: part(room), marketId: market.id, type: "borrow" },
      ]);

      assert.notStrictEqual(verdict._tag, "Block");
    },
    options
  );

  it.prop(
    "never blocks a withdrawal the protocol accepts, nor shows limits it can't leave",
    inputs,
    (account) => {
      const { collateral, debt, market, maxLtv, part, risk, threshold } =
        accountWith(account);
      const spare = collateral.minus(debt.dividedBy(threshold));
      if (!spare.gt(0)) return;
      const { figures, verdict } = risk.propose([
        {
          amount: part(spare).dividedBy(2000),
          tokenId: decodeTokenId(market.collateralTokens[0]!.token),
          type: "withdraw",
        },
      ]);

      assert.notStrictEqual(verdict._tag, "Block");
      // To the four places the API has them in.
      assert.isTrue(figures?.maxLtv?.lte(new BigNumber(maxLtv).plus("0.0001")));
      assert.isTrue(
        figures?.liquidationThreshold?.lte(
          new BigNumber(threshold).plus("0.0001")
        )
      );
    },
    options
  );

  it.prop(
    "always blocks taking out everything behind a debt",
    inputs,
    (account) => {
      const { collateral, market, risk } = accountWith(account);
      // Far past any liquidation, the API rounds the health factor to 0.
      if (risk.current?.healthFactor?.isZero()) return;
      const { verdict } = risk.propose([
        {
          amount: collateral.dividedBy(2000),
          tokenId: decodeTokenId(market.collateralTokens[0]!.token),
          type: "withdraw",
        },
      ]);

      assert.deepStrictEqual(verdict, {
        _tag: "Block",
        reason: "healthFactor",
      });
    },
    options
  );
});
