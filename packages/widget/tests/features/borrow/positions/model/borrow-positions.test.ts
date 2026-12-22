import BigNumber from "bignumber.js";
import * as Schema from "effect/Schema";
import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";

import { BorrowAccountSnapshot } from "../../../../../src/domain/borrow/borrow-account-snapshot.ts";
import { deriveBorrowPositions } from "../../../../../src/domain/borrow/borrow-positions.ts";
import { decodeTokenId } from "../../../../../src/domain/borrow/ids.ts";
import { WalletAddress } from "../../../../../src/domain/identity/identifiers.ts";
import { getBorrowDetailsModel } from "../../../../../src/features/borrow/borrow-entry/model/details.ts";
import {
  getBorrowPositionActions,
  getBorrowPositionDetailsModel,
} from "../../../../../src/features/borrow/market-position/model/details.ts";
import {
  borrowWalletAddress,
  makeBorrowAccountSnapshot,
  makeBorrowCollateralTokenDto,
  makeBorrowDebtBalanceDto,
  makeBorrowIntegration,
  makeBorrowMarket,
  makeBorrowSupplyBalanceDto,
  usdcTokenAddress,
  wethTokenAddress,
} from "../../../../fixtures/borrow.ts";

const address = Schema.decodeSync(WalletAddress)(borrowWalletAddress);

const aaveAccountSnapshot = makeBorrowAccountSnapshot({
  debtBalances: [
    makeBorrowDebtBalanceDto({
      pendingActions: [
        {
          args: {
            marketId: "aave-v3-ethereum-usdc",
            tokenAddress: usdcTokenAddress,
          },
          label: "Repay",
          type: "repay",
        },
      ],
    }),
  ],
  supplyBalances: [
    makeBorrowSupplyBalanceDto({
      marketId: "aave-v3-ethereum-weth",
      pendingActions: [
        {
          args: {
            amountRaw: "500000000000000000",
            marketId: "aave-v3-ethereum-weth",
            tokenAddress: wethTokenAddress,
          },
          label: "Withdraw",
          type: "withdraw",
        },
        {
          args: {
            marketId: "aave-v3-ethereum-weth",
            tokenAddress: wethTokenAddress,
          },
          label: "Disable collateral",
          type: "disableCollateral",
        },
      ],
    }),
  ],
  totalCollateralUsd: "1000",
  totalSuppliedUsd: "1000",
});

const deriveItems = (input: Parameters<typeof deriveBorrowPositions>[0]) =>
  deriveBorrowPositions(input).items;

const t = ((key: string) => key) as TFunction;

describe("borrow position items", () => {
  it("projects integration-level position responses into market positions", () => {
    const [position] = deriveItems({
      integrationAccountSnapshots: [
        {
          integration: makeBorrowIntegration(),
          accountSnapshot: aaveAccountSnapshot,
        },
      ],
      markets: [makeBorrowMarket()],
    });

    expect(position?.id).toBe("aave-v3-ethereum-usdc");
    expect(position?.balances.debt?.balance).toEqual(new BigNumber(400));
    expect(position?.balances.supply).toHaveLength(1);
    expect(position?.risk.current).toMatchObject({
      healthFactor: new BigNumber("2.125"),
      ltv: new BigNumber("0.4"),
    });
  });

  it("keeps each balance in a market the API no longer lists, outside the positions", () => {
    const morpho = makeBorrowIntegration({
      id: "morpho-blue-borrow",
      name: "Morpho Blue Borrow",
    });
    const positions = deriveBorrowPositions({
      integrationAccountSnapshots: [
        {
          accountSnapshot: makeBorrowAccountSnapshot({
            debtBalances: [
              makeBorrowDebtBalanceDto({
                balance: "820",
                balanceUsd: "820",
                marketId: "delisted",
              }),
            ],
            supplyBalances: [
              makeBorrowSupplyBalanceDto({ marketId: "delisted" }),
            ],
            totalBorrowedUsd: "820",
            totalSuppliedUsd: "1000",
          }),
          integration: morpho,
        },
      ],
      markets: [makeBorrowMarket()],
    });

    expect(positions.items).toEqual([]);
    expect(
      positions.unmanagedBalances.map(({ balance, market, side }) => [
        market,
        side,
        balance.balance.toFixed(),
        balance.tokenSymbol,
      ])
    ).toEqual([
      ["closed", "debt", "820", "USDC"],
      ["closed", "supply", "0.5", "WETH"],
    ]);
    expect(positions.totals).toEqual({
      totalBorrowedUsd: new BigNumber(820),
      totalSuppliedUsd: new BigNumber(1000),
    });
  });

  it("tells a market it couldn't read from one the API no longer lists", () => {
    const { items, unmanagedBalances } = deriveBorrowPositions({
      integrationAccountSnapshots: [
        {
          accountSnapshot: makeBorrowAccountSnapshot(),
          integration: makeBorrowIntegration(),
        },
      ],
      markets: [],
      unreadableMarketIds: [makeBorrowMarket().id],
    });

    expect(items).toEqual([]);
    expect(unmanagedBalances).toMatchObject([
      { market: "unreadable", side: "debt" },
    ]);
  });

  it("shows a closed reserve's collateral once, with the pool debt it backs", () => {
    // WETH's own market is gone, but it still backs the USDC debt.
    const positions = deriveBorrowPositions({
      integrationAccountSnapshots: [
        {
          integration: makeBorrowIntegration(),
          accountSnapshot: aaveAccountSnapshot,
        },
      ],
      markets: [makeBorrowMarket()],
    });

    expect(positions.items[0]?.balances.supply).toHaveLength(1);
    expect(positions.unmanagedBalances).toEqual([]);
  });

  it("builds semantic descriptors for borrow position pending actions", () => {
    const [position] = deriveItems({
      integrationAccountSnapshots: [
        {
          integration: makeBorrowIntegration(),
          accountSnapshot: aaveAccountSnapshot,
        },
      ],
      markets: [makeBorrowMarket()],
    });

    if (!position) {
      throw new Error("Expected borrow position");
    }

    const actions = getBorrowPositionActions({ position, t });

    expect(actions.map((action) => action.type)).toEqual([
      "repay",
      "withdraw",
      "disableCollateral",
    ]);
    expect(actions[0]?.pendingContext.type).toBe("repay");
    expect(actions[1]?.pendingContext.type).toBe("withdraw");
    expect(actions[2]?.pendingContext.type).toBe("disableCollateral");
  });

  it("derives borrow position details model from local position data", () => {
    const [position] = deriveItems({
      integrationAccountSnapshots: [
        {
          integration: makeBorrowIntegration(),
          accountSnapshot: aaveAccountSnapshot,
        },
      ],
      markets: [makeBorrowMarket()],
    });

    if (!position) {
      throw new Error("Expected borrow position");
    }

    const model = getBorrowPositionDetailsModel({ locale: "en", position, t });

    expect(model.title).toBe("WETH/USDC");
    expect(model.providerName).toBe("Aave V3");
    expect(model.summary.metrics.map((metric) => metric.id)).toEqual([
      "debt",
      "health-factor",
    ]);
    // The summary's gauge marks the liquidation threshold, so the details
    // leave it out, as they leave the header's provider and network.
    expect(model.detailRows.map((row) => row.id)).toEqual([
      "borrowed",
      "borrow-apy",
      "market-type",
      "max-ltv",
      "liquidation-penalty",
    ]);
    expect(model.currentLtv).toEqual(new BigNumber("0.4"));
    expect(model.healthFactor).toEqual(new BigNumber("2.125"));
    expect(model.liquidationThreshold).toEqual(new BigNumber("0.85"));
    expect(model.collateralItems).toEqual([
      expect.objectContaining({
        isCollateral: true,
        label: "WETH",
      }),
    ]);
  });

  it("shows only borrowing metrics on the entry details screen", () => {
    const market = makeBorrowMarket();
    const integration = makeBorrowIntegration();
    const model = getBorrowDetailsModel({
      collateralToken: null,
      integration,
      locale: "en",
      market,
      t,
    });

    expect(model.metricCards.map((card) => card.id)).toEqual([
      "borrow-apy",
      "max-ltv",
    ]);
    expect(model.protocolRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "network", value: "Ethereum" }),
        expect.objectContaining({ id: "provider", value: "Aave V3" }),
      ])
    );
  });

  it("shows the max LTV a captured flow projected over the market's own", () => {
    const model = getBorrowDetailsModel({
      collateralToken: null,
      integration: null,
      locale: "en",
      market: makeBorrowMarket(),
      projectedMaxLtv: new BigNumber("0.8098"),
      t,
    });

    expect(model.metricCards.find((card) => card.id === "max-ltv")?.value).toBe(
      "80.98%"
    );
    expect(model.formRows.find((row) => row.id === "max-ltv")?.value).toBe(
      "80.98%"
    );
  });

  it.each([
    { riskStatus: "unavailable" as const, explains: true },
    { riskStatus: "pending" as const, explains: false },
  ])(
    "keeps the LTV and health factor rows as placeholders while risk is $riskStatus",
    ({ explains, riskStatus }) => {
      const market = makeBorrowMarket();
      const model = getBorrowDetailsModel({
        collateralToken: null,
        integration: makeBorrowIntegration(),
        locale: "en",
        market,
        projection: {
          borrowMaxAmount: new BigNumber(10),
          borrowUsd: new BigNumber(1),
          collateralMaxAmount: new BigNumber(10),
          collateralUsd: new BigNumber(1),
          existingCollateralUsd: new BigNumber(0),
          currentLtv: null,
          currentHealthFactor: null,
          existingDebtUsd: new BigNumber(0),
          maxLtv: null,
          projectedCollateralUsd: new BigNumber(1),
          projectedDebtUsd: new BigNumber(1),
          projectedHealthFactor: null,
          projectedLtv: new BigNumber(1),
          riskIsEstimate: false,
          riskStatus,
        },
        t,
      });
      const row = (id: string) =>
        model.formRows.find((candidate) => candidate.id === id);

      expect(row("ltv")).toEqual({
        id: "ltv",
        label: t("borrow.form.ltv_ratio"),
        value: "—",
        ...(explains
          ? { caption: t("borrow.form.projection_unavailable") }
          : {}),
      });
      expect(row("health-factor")?.value).toBe("—");
      expect(row("health-factor")?.tone).toBeUndefined();
      expect(row("max-ltv")?.value).not.toBe("—");
    }
  );

  it.each([
    {
      hf: "2",
      ltv: "0.4",
      expected: { hf: ["2", "default"], ltv: ["40%", "default"] },
    },
    {
      hf: "1.3",
      ltv: "0.5",
      expected: { hf: ["1.3", "warning"], ltv: ["50%", "warning"] },
    },
    {
      hf: "1.05",
      ltv: "0.7",
      expected: { hf: ["1.05", "danger"], ltv: ["70%", "danger"] },
    },
    {
      hf: "0.9",
      ltv: "0.8",
      expected: { hf: ["0.9", "danger"], ltv: ["80%", "danger"] },
    },
    {
      hf: "0.0001",
      ltv: "4116.78",
      expected: { hf: ["<0.01", "danger"], ltv: [">100%", "danger"] },
    },
  ])(
    "reads projected LTV $ltv and health factor $hf in one band against a 75% max LTV",
    ({ expected, hf, ltv }) => {
      const model = getBorrowDetailsModel({
        collateralToken: null,
        integration: null,
        locale: "en",
        market: makeBorrowMarket(),
        projection: {
          borrowMaxAmount: new BigNumber(10),
          borrowUsd: new BigNumber(1),
          collateralMaxAmount: new BigNumber(10),
          collateralUsd: new BigNumber(1),
          existingCollateralUsd: new BigNumber(0),
          currentLtv: null,
          currentHealthFactor: null,
          existingDebtUsd: new BigNumber(0),
          maxLtv: new BigNumber("0.75"),
          projectedCollateralUsd: new BigNumber(1),
          projectedDebtUsd: new BigNumber(1),
          projectedHealthFactor: new BigNumber(hf),
          projectedLtv: new BigNumber(ltv),
          riskIsEstimate: false,
          riskStatus: "available",
        },
        t,
      });
      const row = (id: string) => {
        const found = model.formRows.find((candidate) => candidate.id === id);
        return [found?.value, found?.tone ?? "default"];
      };

      expect(row("ltv")).toEqual(expected.ltv);
      expect(row("health-factor")).toEqual(expected.hf);
    }
  );

  it("draws the projected LTV as a meter under its row, with max LTV marked", () => {
    const model = getBorrowDetailsModel({
      collateralToken: null,
      integration: null,
      locale: "en",
      market: makeBorrowMarket(),
      projection: {
        borrowMaxAmount: new BigNumber(10),
        borrowUsd: new BigNumber(1),
        collateralMaxAmount: new BigNumber(10),
        collateralUsd: new BigNumber(1),
        existingCollateralUsd: new BigNumber(0),
        existingDebtUsd: new BigNumber(0),
        currentLtv: new BigNumber("0.34"),
        currentHealthFactor: new BigNumber("2.125"),
        maxLtv: new BigNumber("0.75"),
        projectedCollateralUsd: new BigNumber(1),
        projectedDebtUsd: new BigNumber(1),
        projectedHealthFactor: new BigNumber("1.3"),
        projectedLtv: new BigNumber("0.5"),
        riskIsEstimate: false,
        riskStatus: "available",
      },
      t,
    });

    expect(model.formRows.find((row) => row.id === "ltv")?.value).toBe(
      "34% → 50%"
    );
    expect(
      model.formRows.find((row) => row.id === "health-factor")?.value
    ).toBe("2.12 → 1.3");
    expect(model.formRows.find((row) => row.id === "ltv")?.meter).toEqual({
      value: 50,
      valueText: "50%",
      marker: { value: 75, label: "borrow.risk.max_ltv_marker" },
    });
  });
  it("keeps same-token collateral isolated by market and preserves API risk state", () => {
    const collateralAddress = "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf";
    const usdcMarketId = "morpho-blue-borrow-ethereum-cbbtc-usdc";
    const usdtMarketId = "morpho-blue-borrow-ethereum-cbbtc-usdt";
    const morphoIntegration = makeBorrowIntegration({
      id: "morpho-blue-borrow",
      name: "Morpho Blue Borrow",
    });
    const makeMarket = ({
      id,
      loanTokenAddress,
      loanTokenSymbol,
    }: {
      readonly id: string;
      readonly loanTokenAddress: string;
      readonly loanTokenSymbol: string;
    }) =>
      makeBorrowMarket({
        borrowRate: "0.03856649526282294",
        collateralTokens: [
          makeBorrowCollateralTokenDto({
            liquidationThreshold: "0.86",
            priceUsd: "63500",
            supplyRate: "0",
            token: {
              address: collateralAddress,
              decimals: 8,
              name: "Coinbase Wrapped BTC",
              symbol: "cbBTC",
            },
          }),
        ],
        id,
        integrationId: morphoIntegration.id,
        loanToken: {
          address: loanTokenAddress,
          decimals: 6,
          name: loanTokenSymbol,
          symbol: loanTokenSymbol,
        },
        type: "isolated",
      });
    const usdcMarket = makeMarket({
      id: usdcMarketId,
      loanTokenAddress: usdcTokenAddress,
      loanTokenSymbol: "USDC",
    });
    const usdtMarket = makeMarket({
      id: usdtMarketId,
      loanTokenAddress: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
      loanTokenSymbol: "USDT",
    });
    const accountPosition = makeBorrowAccountSnapshot({
      availableToBorrowUsd: null,
      currentLtv: "0.1462",
      debtBalances: [
        {
          apy: "0.03856649526282294",
          balance: "0.500001",
          balanceRaw: "500001",
          balanceUsd: "0.50",
          marketId: usdcMarketId,
          pendingActions: [],
          tokenAddress: usdcTokenAddress,
          tokenSymbol: "USDC",
        },
      ],
      healthFactor: null,
      integrationId: morphoIntegration.id,
      netApy: "0.031224",
      netWorthUsd: "2.92",
      supplyBalances: [
        {
          apy: "0",
          balance: "0.00004000",
          balanceRaw: "4000",
          balanceUsd: "2.54",
          isCollateral: true,
          marketId: usdcMarketId,
          pendingActions: [],
          positionState: {
            availableToBorrowUsd: "1.69",
            currentLtv: "0.1968",
            healthFactor: "4.3708",
            liquidationThreshold: "0.8600",
          },
          tokenAddress: collateralAddress,
          tokenSymbol: "cbBTC",
        },
        {
          apy: "0",
          balance: "0.00001378",
          balanceRaw: "1378",
          balanceUsd: "0.88",
          isCollateral: true,
          marketId: usdtMarketId,
          pendingActions: [],
          positionState: {
            availableToBorrowUsd: "0.75",
            currentLtv: "0",
            healthFactor: null,
            liquidationThreshold: "0.8600",
          },
          tokenAddress: collateralAddress,
          tokenSymbol: "cbBTC",
        },
      ],
      totalBorrowedUsd: "0.50",
      totalCollateralUsd: "3.42",
      totalSuppliedUsd: "3.42",
    });
    const positions = deriveItems({
      integrationAccountSnapshots: [
        {
          accountSnapshot: accountPosition,
          integration: morphoIntegration,
        },
      ],
      markets: [usdcMarket, usdtMarket],
    });
    const usdcPosition = positions.find(
      (position) => position.id === usdcMarket.id
    );

    expect(usdcPosition?.balances.supply).toEqual([
      expect.objectContaining({
        balanceUsd: new BigNumber("2.54"),
        marketId: usdcMarket.id,
      }),
    ]);
    expect(usdcPosition?.metrics.totalCollateralUsd).toEqual(
      new BigNumber("2.54")
    );
    expect(usdcPosition?.metrics.totalBorrowedUsd).toEqual(
      new BigNumber("0.5")
    );
    expect(usdcPosition?.risk.current).toMatchObject({
      healthFactor: new BigNumber("4.3708"),
      ltv: new BigNumber("0.1968"),
    });
    expect(usdcPosition?.metrics.borrowApy).toBeCloseTo(0.0385665);

    if (!usdcPosition) {
      throw new Error("Expected USDC position");
    }

    const model = getBorrowPositionDetailsModel({
      locale: "en",
      position: usdcPosition,
      t,
    });
    expect(model.providerName).toBe("Morpho Blue");
    expect(model.healthFactor).toEqual(new BigNumber("4.3708"));
    // The summary's caption carries the collateral value.
    const captionT = ((key: string, options?: { collateral?: string }) =>
      options?.collateral ?? key) as unknown as TFunction;
    expect(
      getBorrowPositionDetailsModel({
        locale: "en",
        position: usdcPosition,
        t: captionT,
      }).summary.subvalue
    ).toBe("$2.54");
    expect(
      model.summary.metrics.find((metric) => metric.id === "debt")?.value
    ).toBe("$0.50");
    expect(model.networkName).toBe("Ethereum");
    expect(model.detailRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "borrow-apy", value: "3.86%" }),
      ])
    );
  });

  describe("pooled markets (Aave)", () => {
    const usdcAddress = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";
    const ghoAddress = "0x7dfF72693f6A4149b17e7C6314655f6A9F7c8B33";
    const usdcMarketId = `aave-borrow-arbitrum-${usdcAddress.toLowerCase()}`;
    const ghoMarketId = `aave-borrow-arbitrum-${ghoAddress.toLowerCase()}`;
    const integration = makeBorrowIntegration({
      networks: ["arbitrum"],
    });
    const usdcToken = {
      address: usdcAddress,
      decimals: 6,
      name: "USDC",
      symbol: "USDC",
    };
    const usdcCollateral = makeBorrowCollateralTokenDto({
      liquidationThreshold: "0.78",
      maxLtv: "0.75",
      priceUsd: "1",
      token: usdcToken,
    });
    const makePoolMarket = (
      id: string,
      loanToken: {
        readonly address: string;
        readonly decimals: number;
        readonly name: string;
        readonly symbol: string;
      }
    ) =>
      makeBorrowMarket({
        collateralTokens: [usdcCollateral],
        id,
        loanToken,
        network: "arbitrum",
      });
    const usdcMarket = makePoolMarket(usdcMarketId, usdcToken);
    const ghoMarket = makePoolMarket(ghoMarketId, {
      address: ghoAddress,
      decimals: 18,
      name: "GHO",
      symbol: "GHO",
    });
    const usdcSupply = {
      apy: "0.030709571250634451039671411",
      balance: "0.039999000000000000",
      balanceRaw: "39999",
      balanceUsd: "0.04",
      isCollateral: true,
      marketId: usdcMarketId,
      pendingActions: [],
      tokenAddress: usdcAddress,
      tokenSymbol: "USDC",
    };
    const ghoDebt = {
      apy: "0.043041185958700091913825920",
      balance: "0.010000000000000000",
      balanceRaw: "10000000000000000",
      balanceUsd: "0.01",
      marketId: ghoMarketId,
      pendingActions: [],
      tokenAddress: ghoAddress,
      tokenSymbol: "GHO",
    };
    // Shape returned by the borrow API for ENG-5161: every Aave balance is
    // keyed by its own reserve, so collateral never shares the debt marketId.
    const accountSnapshotDto = {
      address,
      availableToBorrowUsd: "0.01",
      currentLtv: "0.2500",
      debtBalances: [ghoDebt],
      healthFactor: "3.119555400444599555",
      integrationId: integration.id,
      liquidationThreshold: "0.7800",
      maxLtv: "0.7500",
      netApy: "0.026599",
      netWorthUsd: "0.03",
      network: "arbitrum" as const,
      supplyBalances: [usdcSupply],
      totalBorrowedUsd: "0.01",
      totalCollateralUsd: "0.03",
      totalSuppliedUsd: "0.04",
    };
    const accountSnapshot = Schema.decodeSync(BorrowAccountSnapshot)(
      accountSnapshotDto
    );

    it("attaches pool collateral from other reserves and reports account net worth", () => {
      const positions = deriveItems({
        integrationAccountSnapshots: [{ accountSnapshot, integration }],
        markets: [usdcMarket, ghoMarket],
      });

      expect(positions.map((position) => position.id)).toEqual([ghoMarketId]);

      const [ghoPosition] = positions;
      if (!ghoPosition) {
        throw new Error("Expected GHO position");
      }

      expect(ghoPosition.balances.supply).toEqual([
        expect.objectContaining({ marketId: usdcMarketId }),
      ]);
      expect(ghoPosition.metrics.netWorthUsd).toEqual(new BigNumber("0.03"));
      expect(ghoPosition.metrics.netApy).toEqual(new BigNumber("0.026599"));

      const model = getBorrowPositionDetailsModel({
        locale: "en",
        position: ghoPosition,
        t,
      });
      expect(model.title).toBe("USDC/GHO");
      expect(model.summary.value).toBe("$0.03");
    });

    it("shares pool collateral across debts without double-counting account totals", () => {
      const daiAddress = "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1";
      const daiMarketId = `aave-borrow-arbitrum-${daiAddress.toLowerCase()}`;
      const daiMarket = makePoolMarket(daiMarketId, {
        address: daiAddress,
        decimals: 18,
        name: "DAI",
        symbol: "DAI",
      });
      const positions = deriveBorrowPositions({
        integrationAccountSnapshots: [
          {
            accountSnapshot: Schema.decodeSync(BorrowAccountSnapshot)({
              ...accountSnapshotDto,
              debtBalances: [
                ghoDebt,
                {
                  ...ghoDebt,
                  marketId: daiMarketId,
                  tokenAddress: daiAddress,
                  tokenSymbol: "DAI",
                },
              ],
              netApy: "0.018",
              netWorthUsd: "0.02",
              totalBorrowedUsd: "0.02",
            }),
            integration,
          },
        ],
        markets: [usdcMarket, ghoMarket, daiMarket],
      });

      expect(
        positions.items.map((position) => ({
          collateral: position.balances.supply.map(
            (balance) => balance.marketId
          ),
          id: position.id,
          netWorthUsd: position.metrics.netWorthUsd.toString(),
        }))
      ).toEqual([
        { collateral: [usdcMarketId], id: ghoMarketId, netWorthUsd: "0.02" },
        { collateral: [usdcMarketId], id: daiMarketId, netWorthUsd: "0.02" },
      ]);
      expect(positions.totals).toEqual({
        totalBorrowedUsd: new BigNumber("0.02"),
        totalSuppliedUsd: new BigNumber("0.04"),
      });
    });

    it("projects new borrows over dust collateral whose USD value rounds to zero", () => {
      // Live Aave Ethereum response shape: 103 raw USDC units, priced "0.00".
      const dustSnapshot = Schema.decodeSync(BorrowAccountSnapshot)({
        ...accountSnapshotDto,
        availableToBorrowUsd: "0.00",
        currentLtv: "0.0000",
        debtBalances: [],
        healthFactor: null,
        netApy: "0",
        netWorthUsd: "0.00",
        supplyBalances: [
          {
            ...usdcSupply,
            balance: "0.000103000000000000",
            balanceRaw: "103",
            balanceUsd: "0.00",
          },
        ],
        totalBorrowedUsd: "0.00",
        totalCollateralUsd: "0.00",
        totalSuppliedUsd: "0.00",
      });
      const positions = deriveBorrowPositions({
        integrationAccountSnapshots: [
          { accountSnapshot: dustSnapshot, integration },
        ],
        markets: [usdcMarket, ghoMarket],
      });

      const proposal = positions.riskFor(ghoMarket)!.propose([
        { amount: new BigNumber("10"), marketId: ghoMarket.id, type: "borrow" },
        {
          amount: new BigNumber("20"),
          tokenId: decodeTokenId(ghoMarket.collateralTokens[0]!.token),
          type: "supply",
        },
      ]);

      expect(proposal.verdict).toEqual({ _tag: "Allow" });
      // The total moves from the API's $0.00 by the supplied value.
      expect(proposal.totals.collateralUsd?.toFixed(6)).toBe("20.000000");
      expect(proposal.figures?.ltv.toFixed(4)).toBe("0.5000");
      expect(proposal.figures?.healthFactor?.toFixed(4)).toBe("1.5600");
    });
  });
});
