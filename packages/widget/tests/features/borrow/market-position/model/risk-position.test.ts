import BigNumber from "bignumber.js";
import { Schema } from "effect";
import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";

import { BorrowAccountSnapshot } from "../../../../../src/domain/borrow/borrow-account-snapshot.ts";
import { deriveBorrowPositions } from "../../../../../src/domain/borrow/borrow-positions.ts";
import {
  decodeTokenId,
  TokenAddress,
  TokenId,
} from "../../../../../src/domain/borrow/ids.ts";
import { getBorrowPositionDetailsModel } from "../../../../../src/features/borrow/market-position/model/details.ts";
import {
  type BorrowMarketDto,
  borrowWalletAddress,
  makeBorrowCollateralTokenDto,
  makeBorrowIntegration,
  makeBorrowMarket,
  wethTokenAddress,
  emptyBorrowAccount,
} from "../../../../fixtures/borrow.ts";

const t = ((key: string) => key) as TFunction;

const capacityExceeded = { _tag: "Warn", warnings: ["RiskCapacityExceeded"] };

const address = borrowWalletAddress;
const makeMarket = ({
  loanTokenAddress,
  loanTokenSymbol,
  ...overrides
}: Partial<BorrowMarketDto> & {
  readonly loanTokenAddress: string;
  readonly loanTokenSymbol: string;
}) =>
  makeBorrowMarket({
    ...overrides,
    loanToken: {
      address: loanTokenAddress,
      decimals: 6,
      name: loanTokenSymbol,
      symbol: loanTokenSymbol,
    },
  });

describe("BorrowPositions", () => {
  it("derives risk when an unselected market advertises native collateral", () => {
    const addressedMarket = makeMarket({
      id: "aave-v3-ethereum-usdc",
      loanTokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      loanTokenSymbol: "USDC",
    });
    const nativeMarket = {
      ...addressedMarket,
      collateralTokens: [
        {
          ...addressedMarket.collateralTokens[0]!,
          token: {
            decimals: 18,
            name: "Ether",
            symbol: "ETH",
          },
        },
      ],
    };

    const positions = deriveBorrowPositions({
      integrationAccountSnapshots: [
        {
          accountSnapshot: emptyBorrowAccount(),
          integration: makeBorrowIntegration(),
        },
      ],
      markets: [nativeMarket],
    });

    expect(positions.riskFor(nativeMarket)!.totals).toEqual({
      collateralUsd: new BigNumber(0),
      debtUsd: new BigNumber(0),
    });
    expect(decodeTokenId({ symbol: "ETH" })).not.toBe(
      decodeTokenId({
        ...addressedMarket.collateralTokens[0]!.token,
        symbol: "ETH",
      })
    );
    expect(decodeTokenId({ symbol: "ETH::address::coin" })).not.toBe(
      decodeTokenId({
        address: Schema.decodeSync(TokenAddress)("coin::native"),
        symbol: "ETH",
      })
    );
    expect(() => Schema.decodeUnknownSync(TokenId)("ETH::native")).toThrow();
    expect(() => Schema.decodeSync(TokenId)("address:ETH:")).toThrow();
    expect(() => Schema.decodeSync(TokenId)("native:")).toThrow();
  });

  it("decodes underwater current LTV without hiding the account snapshot", () => {
    const usdcMarket = makeMarket({
      id: "aave-v3-ethereum-usdc",
      loanTokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      loanTokenSymbol: "USDC",
    });

    expect(
      Schema.decodeUnknownSync(BorrowAccountSnapshot)({
        address,
        availableToBorrowUsd: "0",
        currentLtv: "1.2",
        debtBalances: [
          {
            apy: "0.06",
            balance: "1200",
            balanceRaw: "1200000000",
            balanceUsd: "1200",
            marketId: usdcMarket.id,
            pendingActions: [],
            tokenAddress: usdcMarket.loanToken.address,
            tokenSymbol: "USDC",
          },
        ],
        healthFactor: "0.7",
        integrationId: usdcMarket.integrationId,
        liquidationThreshold: "0.85",
        maxLtv: "0.8",
        netApy: "-0.06",
        netWorthUsd: "-200",
        network: "ethereum",
        supplyBalances: [],
        totalBorrowedUsd: "1200",
        totalCollateralUsd: "1000",
        totalSuppliedUsd: "1000",
      }).currentLtv
    ).toEqual(new BigNumber("1.2"));
  });

  it("shares account risk with a pool market that has no local position", () => {
    const usdcMarket = makeMarket({
      id: "aave-v3-ethereum-usdc",
      loanTokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      loanTokenSymbol: "USDC",
    });
    const daiMarket = makeMarket({
      id: "aave-v3-ethereum-dai",
      loanTokenAddress: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
      loanTokenSymbol: "DAI",
    });
    const integration = makeBorrowIntegration();
    const snapshot = Schema.decodeUnknownSync(BorrowAccountSnapshot)({
      address,
      availableToBorrowUsd: "400",
      currentLtv: "0.4",
      debtBalances: [
        {
          apy: "0.06",
          balance: "400",
          balanceRaw: "400000000",
          balanceUsd: "400",
          marketId: usdcMarket.id,
          pendingActions: [],
          tokenAddress: usdcMarket.loanToken.address,
          tokenSymbol: "USDC",
        },
      ],
      healthFactor: "2.125",
      integrationId: integration.id,
      liquidationThreshold: "0.85",
      maxLtv: "0.8",
      netApy: "-0.006",
      netWorthUsd: "600",
      network: "ethereum",
      supplyBalances: [
        {
          apy: "0.02",
          balance: "0.5",
          balanceRaw: "500000000000000000",
          balanceUsd: "1000",
          isCollateral: true,
          marketId: usdcMarket.id,
          pendingActions: [],
          tokenAddress: wethTokenAddress,
          tokenSymbol: "WETH",
        },
      ],
      totalBorrowedUsd: "400",
      totalCollateralUsd: "1000",
      totalSuppliedUsd: "1000",
    });
    const positions = deriveBorrowPositions({
      integrationAccountSnapshots: [{ accountSnapshot: snapshot, integration }],
      markets: [usdcMarket, daiMarket],
    });
    const existing = positions.items.find(
      (position) => position.id === usdcMarket.id
    );
    const newMarketRisk = positions.riskFor(daiMarket)!;

    expect(existing?.risk).toBe(newMarketRisk);
    expect(newMarketRisk.current).toEqual({
      healthFactor: new BigNumber("2.125"),
      liquidationThreshold: new BigNumber("0.85"),
      ltv: new BigNumber("0.4"),
      maxLtv: new BigNumber("0.8"),
    });
    expect(newMarketRisk.totals).toEqual({
      collateralUsd: new BigNumber(1000),
      debtUsd: new BigNumber(400),
    });

    expect(
      newMarketRisk.propose([
        {
          amount: new BigNumber(200),
          marketId: daiMarket.id,
          type: "borrow",
        },
      ])
    ).toMatchObject({
      figures: { ltv: new BigNumber("0.6") },
      isEstimate: false,
      totals: {
        collateralUsd: new BigNumber(1000),
        debtUsd: new BigNumber(600),
      },
      verdict: { _tag: "Allow" },
    });

    const collateralTokenId = decodeTokenId(
      usdcMarket.collateralTokens[0]!.token
    );
    expect(
      newMarketRisk.propose([
        {
          amount: new BigNumber(400),
          marketId: daiMarket.id,
          type: "borrow",
        },
      ]).verdict
    ).toEqual({ _tag: "Allow" });
    expect(
      newMarketRisk.propose([
        {
          amount: new BigNumber("400.00000000000000001"),
          marketId: daiMarket.id,
          type: "borrow",
        },
      ]).verdict
    ).toEqual(capacityExceeded);
    expect(
      newMarketRisk.propose([
        {
          amount: new BigNumber("0.100000000000000001"),
          tokenId: collateralTokenId,
          type: "supply",
        },
        {
          amount: new BigNumber("560.000000000000001"),
          marketId: daiMarket.id,
          type: "borrow",
        },
      ]).verdict
    ).toEqual({ _tag: "Allow" });
    expect(
      newMarketRisk.propose([
        {
          amount: new BigNumber("0.250000000000000001"),
          tokenId: collateralTokenId,
          type: "withdraw",
        },
      ]).verdict
    ).toEqual(capacityExceeded);
    expect(
      newMarketRisk.propose([
        {
          amount: new BigNumber("399.99999999999999999"),
          marketId: usdcMarket.id,
          type: "repay",
        },
        {
          tokenId: collateralTokenId,
          type: "disableCollateral",
        },
      ]).verdict
    ).toEqual({ _tag: "Block", reason: "healthFactor" });

    const conflictingRisk = deriveBorrowPositions({
      integrationAccountSnapshots: [
        {
          integration,
          accountSnapshot: {
            ...snapshot,
            totalCollateralUsd: new BigNumber(1200),
          },
        },
      ],
      markets: [usdcMarket, daiMarket],
    }).riskFor(usdcMarket)!;
    expect(conflictingRisk.current).toEqual(newMarketRisk.current);
    // The account holds $200 the balances don't show, so 0.45 of its 0.5 WETH
    // leaving is past the limit but not surely rejected.
    expect(
      conflictingRisk.propose([
        {
          amount: new BigNumber("0.45"),
          tokenId: collateralTokenId,
          type: "withdraw",
        },
      ]).verdict
    ).toEqual(capacityExceeded);

    const nonCollateralPositions = deriveBorrowPositions({
      integrationAccountSnapshots: [
        {
          integration,
          accountSnapshot: {
            ...snapshot,
            availableToBorrowUsd: new BigNumber(0),
            currentLtv: new BigNumber(0),
            healthFactor: new BigNumber(0),
            liquidationThreshold: new BigNumber(0),
            maxLtv: new BigNumber(0),
            supplyBalances: snapshot.supplyBalances.map((balance) => ({
              ...balance,
              isCollateral: false,
            })),
            totalCollateralUsd: new BigNumber(0),
          },
        },
      ],
      markets: [usdcMarket],
    });
    // Already past capacity, but withdrawing non-collateral adds no risk.
    expect(
      nonCollateralPositions.riskFor(usdcMarket)!.propose([
        {
          amount: new BigNumber(0.1),
          tokenId: decodeTokenId(usdcMarket.collateralTokens[0]!.token),
          type: "withdraw",
        },
      ])
    ).toMatchObject({
      totals: { debtUsd: new BigNumber(400) },
      verdict: { _tag: "Allow" },
    });
  });

  it("answers no changes with the current figures, even when the aggregate differs from summed balances by a cent", () => {
    const usdcMarket = makeMarket({
      id: "aave-v3-ethereum-usdc",
      loanTokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      loanTokenSymbol: "USDC",
    });
    const integration = makeBorrowIntegration();
    const snapshot = Schema.decodeSync(BorrowAccountSnapshot)({
      address,
      availableToBorrowUsd: "1.072",
      currentLtv: "0",
      debtBalances: [],
      healthFactor: null,
      integrationId: integration.id,
      liquidationThreshold: "0.85",
      maxLtv: "0.8",
      netApy: "0.02",
      netWorthUsd: "1.34",
      network: "ethereum",
      supplyBalances: [
        {
          apy: "0.02",
          balance: "0.000675",
          balanceRaw: "675000000000000",
          balanceUsd: "1.35",
          isCollateral: true,
          marketId: usdcMarket.id,
          pendingActions: [],
          tokenAddress: wethTokenAddress,
          tokenSymbol: "WETH",
        },
      ],
      totalBorrowedUsd: "0",
      totalCollateralUsd: "1.34",
      totalSuppliedUsd: "1.34",
    });
    const risk = deriveBorrowPositions({
      integrationAccountSnapshots: [{ accountSnapshot: snapshot, integration }],
      markets: [usdcMarket],
    }).riskFor(usdcMarket)!;

    expect(risk.totals).toEqual({
      collateralUsd: new BigNumber("1.34"),
      debtUsd: new BigNumber(0),
    });
    expect(risk.propose([])).toEqual({
      figures: risk.current,
      isEstimate: false,
      totals: risk.totals,
      verdict: { _tag: "Allow" },
    });
  });

  it("keeps isolated market risk independent from account totals", () => {
    const usdcMarket = makeMarket({
      id: "morpho-blue-ethereum-weth-usdc",
      integrationId: "morpho-blue-borrow",
      loanTokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      loanTokenSymbol: "USDC",
      type: "isolated",
    });
    const daiMarket = makeMarket({
      id: "morpho-blue-ethereum-weth-dai",
      integrationId: "morpho-blue-borrow",
      loanTokenAddress: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
      loanTokenSymbol: "DAI",
      type: "isolated",
    });
    const integration = makeBorrowIntegration({
      id: "morpho-blue-borrow",
      name: "Morpho Blue",
    });
    const snapshot = Schema.decodeUnknownSync(BorrowAccountSnapshot)({
      address,
      availableToBorrowUsd: null,
      currentLtv: "0.4",
      debtBalances: [
        {
          apy: "0.06",
          balance: "400",
          balanceRaw: "400000000",
          balanceUsd: "400",
          marketId: usdcMarket.id,
          pendingActions: [],
          tokenAddress: usdcMarket.loanToken.address,
          tokenSymbol: "USDC",
        },
      ],
      healthFactor: null,
      integrationId: integration.id,
      liquidationThreshold: "0.85",
      maxLtv: "0.8",
      netApy: "-0.006",
      netWorthUsd: "1600",
      network: "ethereum",
      supplyBalances: [
        {
          apy: "0.02",
          balance: "1",
          balanceRaw: "1000000000000000000",
          balanceUsd: "2000",
          isCollateral: true,
          marketId: usdcMarket.id,
          pendingActions: [],
          positionState: {
            availableToBorrowUsd: "1200",
            currentLtv: "0.2",
            healthFactor: "4.25",
            liquidationThreshold: "0.85",
          },
          tokenAddress: wethTokenAddress,
          tokenSymbol: "WETH",
        },
      ],
      totalBorrowedUsd: "400",
      totalCollateralUsd: "2000",
      totalSuppliedUsd: "2000",
    });
    const positions = deriveBorrowPositions({
      integrationAccountSnapshots: [{ accountSnapshot: snapshot, integration }],
      markets: [usdcMarket, daiMarket],
    });
    const usdcRisk = positions.riskFor(usdcMarket)!;
    const daiRisk = positions.riskFor(daiMarket)!;

    expect(usdcRisk).not.toBe(daiRisk);
    expect(usdcRisk.current).toMatchObject({
      healthFactor: new BigNumber("4.25"),
      ltv: new BigNumber("0.2"),
    });
    expect(usdcRisk.totals).toEqual({
      collateralUsd: new BigNumber(2000),
      debtUsd: new BigNumber(400),
    });
    expect(daiRisk.current).toMatchObject({
      healthFactor: null,
      ltv: new BigNumber(0),
    });
    expect(daiRisk.totals).toEqual({
      collateralUsd: new BigNumber(0),
      debtUsd: new BigNumber(0),
    });
  });

  describe("isolated market valuation", () => {
    const usdcMarket = makeMarket({
      collateralTokens: [
        makeBorrowCollateralTokenDto({
          liquidationThreshold: "0.86",
          maxLtv: "0.86",
        }),
      ],
      id: "morpho-blue-ethereum-weth-usdc",
      integrationId: "morpho-blue-borrow",
      loanTokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      loanTokenSymbol: "USDC",
      type: "isolated",
    });
    const integration = makeBorrowIntegration({
      id: "morpho-blue-borrow",
      name: "Morpho Blue",
    });
    const collateralTokenId = decodeTokenId(
      usdcMarket.collateralTokens[0]!.token
    );
    const derive = ({
      collateral,
      debt,
      positionState,
    }: {
      readonly collateral: string;
      readonly debt: string;
      readonly positionState: {
        readonly availableToBorrowUsd: string;
        readonly currentLtv: string;
        readonly healthFactor: string | null;
        readonly liquidationThreshold: string;
      };
    }) => {
      // Display valuation: WETH at $2000, USDC at $1.
      const collateralUsd = new BigNumber(collateral).times(2000).toFixed();
      const snapshot = Schema.decodeUnknownSync(BorrowAccountSnapshot)({
        address,
        availableToBorrowUsd: null,
        currentLtv: positionState.currentLtv,
        debtBalances: new BigNumber(debt).isZero()
          ? []
          : [
              {
                apy: "0.06",
                balance: debt,
                balanceRaw: new BigNumber(debt).shiftedBy(6).toFixed(),
                balanceUsd: debt,
                marketId: usdcMarket.id,
                pendingActions: [],
                tokenAddress: usdcMarket.loanToken.address,
                tokenSymbol: "USDC",
              },
            ],
        healthFactor: positionState.healthFactor,
        integrationId: integration.id,
        liquidationThreshold: "0.85",
        maxLtv: "0.8",
        netApy: "0",
        netWorthUsd: "0",
        network: "ethereum",
        supplyBalances: [
          {
            apy: "0",
            balance: collateral,
            balanceRaw: new BigNumber(collateral).shiftedBy(18).toFixed(),
            balanceUsd: collateralUsd,
            isCollateral: true,
            marketId: usdcMarket.id,
            pendingActions: [],
            positionState,
            tokenAddress: wethTokenAddress,
            tokenSymbol: "WETH",
          },
        ],
        totalBorrowedUsd: debt,
        totalCollateralUsd: collateralUsd,
        totalSuppliedUsd: collateralUsd,
      });

      return deriveBorrowPositions({
        integrationAccountSnapshots: [
          { accountSnapshot: snapshot, integration },
        ],
        markets: [usdcMarket],
      });
    };

    // Oracle values 1 WETH at 1600 USDC while display prices it at $2000.
    // LLTV 0.86: LTV = 400 / 1600 = 0.25, HF = 1600 * 0.86 / 400 = 3.44,
    // headroom = 1600 * 0.86 - 400 = 976.
    const anchoredPositionState = {
      availableToBorrowUsd: "976",
      currentLtv: "0.25",
      healthFactor: "3.44",
      liquidationThreshold: "0.86",
    };

    it("projects borrow and withdraw in the oracle valuation of the current position", () => {
      const risk = derive({
        collateral: "1",
        debt: "400",
        positionState: anchoredPositionState,
      }).riskFor(usdcMarket)!;

      expect(
        risk.propose([
          {
            amount: new BigNumber(400),
            marketId: usdcMarket.id,
            type: "borrow",
          },
        ])
      ).toMatchObject({
        figures: {
          healthFactor: new BigNumber("1.72"),
          ltv: new BigNumber("0.5"),
          maxLtv: new BigNumber("0.86"),
        },
        isEstimate: false,
        totals: { debtUsd: new BigNumber(800) },
        verdict: { _tag: "Allow" },
      });
      expect(
        risk.propose([
          {
            amount: new BigNumber("0.5"),
            tokenId: collateralTokenId,
            type: "withdraw",
          },
        ])
      ).toMatchObject({
        figures: {
          healthFactor: new BigNumber("1.72"),
          ltv: new BigNumber("0.5"),
        },
        totals: { collateralUsd: new BigNumber(1000) },
        verdict: { _tag: "Allow" },
      });
    });

    it("blocks past the oracle liquidation limit even when display prices allow it", () => {
      const risk = derive({
        collateral: "1",
        debt: "400",
        positionState: anchoredPositionState,
      }).riskFor(usdcMarket)!;

      // Oracle limit: 1600 * 0.86 = 1376 USDC; display limit would be 1600.
      expect(
        risk.propose([
          {
            amount: new BigNumber(976),
            marketId: usdcMarket.id,
            type: "borrow",
          },
        ])
      ).toMatchObject({ verdict: { _tag: "Allow" } });
      expect(
        risk.propose([
          {
            amount: new BigNumber(1000),
            marketId: usdcMarket.id,
            type: "borrow",
          },
        ])
      ).toMatchObject({
        figures: { ltv: new BigNumber("0.875") },
        verdict: { _tag: "Block", reason: "healthFactor" },
      });
    });

    it("reports no health factor once the debt is fully repaid", () => {
      const risk = derive({
        collateral: "1",
        debt: "400",
        positionState: anchoredPositionState,
      }).riskFor(usdcMarket)!;

      expect(
        risk.propose([
          {
            amount: new BigNumber(400),
            marketId: usdcMarket.id,
            type: "repay",
          },
        ])
      ).toMatchObject({
        figures: { healthFactor: null, ltv: new BigNumber(0) },
        totals: { debtUsd: new BigNumber(0) },
      });
    });

    it("anchors a debt-free position on its borrow headroom", () => {
      // Oracle collateral = 1677 / 0.86 = 1950 USDC, $2,000 at display prices.
      const risk = derive({
        collateral: "1",
        debt: "0",
        positionState: {
          availableToBorrowUsd: "1677",
          currentLtv: "0",
          healthFactor: null,
          liquidationThreshold: "0.86",
        },
      }).riskFor(usdcMarket)!;

      expect(
        risk.propose([
          {
            amount: new BigNumber(390),
            marketId: usdcMarket.id,
            type: "borrow",
          },
        ])
      ).toMatchObject({
        figures: {
          healthFactor: new BigNumber("4.3"),
          ltv: new BigNumber("0.2"),
        },
        isEstimate: false,
      });
    });

    it("leaves a debt without a health factor Risk Unavailable", () => {
      const risk = derive({
        collateral: "1",
        debt: "400",
        positionState: { ...anchoredPositionState, healthFactor: null },
      }).riskFor(usdcMarket)!;

      expect(
        risk.propose([
          {
            amount: new BigNumber(100),
            marketId: usdcMarket.id,
            type: "borrow",
          },
        ])
      ).toEqual({
        figures: null,
        isEstimate: false,
        totals: { collateralUsd: null, debtUsd: null },
        verdict: { _tag: "Allow" },
      });
    });

    it("shows the market LLTV as max LTV for an underwater position", () => {
      // Oracle collateral 400 / 0.9 = 444.44 USDC; headroom clamps to zero.
      const positions = derive({
        collateral: "1",
        debt: "400",
        positionState: {
          availableToBorrowUsd: "0",
          currentLtv: "0.9",
          healthFactor: "0.9556",
          liquidationThreshold: "0.86",
        },
      });
      const position = positions.items.find(
        (item) => item.id === usdcMarket.id
      );
      if (!position) {
        throw new Error("Expected isolated position");
      }

      expect(position.risk.current).toMatchObject({
        ltv: new BigNumber("0.9"),
        maxLtv: new BigNumber("0.86"),
      });
      expect(
        getBorrowPositionDetailsModel({
          locale: "en",
          position,
          t,
        }).detailRows.find((row) => row.id === "max-ltv")?.value
      ).toBe("86%");
    });
  });

  it("keeps the account's max LTV for an underwater pool account", () => {
    const usdcMarket = makeMarket({
      id: "aave-v3-ethereum-usdc",
      loanTokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      loanTokenSymbol: "USDC",
    });
    const integration = makeBorrowIntegration();
    const snapshot = Schema.decodeUnknownSync(BorrowAccountSnapshot)({
      address,
      availableToBorrowUsd: "0",
      currentLtv: "0.9",
      debtBalances: [
        {
          apy: "0.06",
          balance: "900",
          balanceRaw: "900000000",
          balanceUsd: "900",
          marketId: usdcMarket.id,
          pendingActions: [],
          tokenAddress: usdcMarket.loanToken.address,
          tokenSymbol: "USDC",
        },
      ],
      healthFactor: "0.9444",
      integrationId: integration.id,
      liquidationThreshold: "0.85",
      maxLtv: "0.8",
      netApy: "-0.06",
      netWorthUsd: "100",
      network: "ethereum",
      supplyBalances: [
        {
          apy: "0.02",
          balance: "0.5",
          balanceRaw: "500000000000000000",
          balanceUsd: "1000",
          isCollateral: true,
          marketId: usdcMarket.id,
          pendingActions: [],
          tokenAddress: wethTokenAddress,
          tokenSymbol: "WETH",
        },
      ],
      totalBorrowedUsd: "900",
      totalCollateralUsd: "1000",
      totalSuppliedUsd: "1000",
    });

    expect(
      deriveBorrowPositions({
        integrationAccountSnapshots: [
          { accountSnapshot: snapshot, integration },
        ],
        markets: [usdcMarket],
      }).riskFor(usdcMarket)!.current
    ).toMatchObject({
      ltv: new BigNumber("0.9"),
      maxLtv: new BigNumber("0.8"),
    });
  });
});
