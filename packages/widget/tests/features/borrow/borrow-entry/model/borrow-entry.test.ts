import { describe, expect, it } from "@effect/vitest";
import BigNumber from "bignumber.js";
import { Cause, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import { deriveBorrowPositions } from "../../../../../src/domain/borrow/borrow-positions.ts";
import { decodeTokenId } from "../../../../../src/domain/borrow/ids.ts";
import type { Market } from "../../../../../src/domain/borrow/market.ts";
import { TokenBalancesResponse } from "../../../../../src/domain/finance/models.ts";
import { WalletAddress } from "../../../../../src/domain/identity/identifiers.ts";
import { WalletScopeKey } from "../../../../../src/domain/wallet/wallet-scope.ts";
import {
  applyBorrowFormAction,
  BorrowEntryKey,
  type BorrowFormIntent,
  resolveBorrowEntryView,
  shouldResetBorrowFormForCatalog,
} from "../../../../../src/features/borrow/borrow-entry/model/borrow-entry.ts";
import {
  borrowWalletAddress,
  makeBorrowAccountSnapshot,
  makeBorrowCollateralTokenDto,
  makeBorrowDebtBalanceDto,
  makeBorrowIntegration,
  makeBorrowMarket,
  makeBorrowSupplyBalanceDto,
  wethTokenAddress,
} from "../../../../fixtures/borrow.ts";

const address = Schema.decodeSync(WalletAddress)(borrowWalletAddress);
const walletScope = new WalletScopeKey({
  address,
  network: "ethereum",
});

describe("Borrow Entry atoms", () => {
  it("keeps a non-first native collateral token explicitly selected", () => {
    const nativeCollateral = makeBorrowCollateralTokenDto({
      token: {
        decimals: 18,
        name: "Ether",
        symbol: "ETH",
      },
    });
    const market = makeBorrowMarket({
      collateralTokens: [makeBorrowCollateralTokenDto(), nativeCollateral],
    });
    const nativeToken = market.collateralTokens[1]!;
    const nativeTokenId = decodeTokenId(nativeToken.token);
    const intent = applyBorrowFormAction({
      action: {
        tokenId: nativeTokenId,
        type: "collateralToken/select",
      },
      intent: {
        borrowAmount: "0",
        collateralAmount: "1",
        selectedCollateralTokenId: null,
        selectedMarketId: market.id,
      },
    });
    const view = resolveBorrowEntryView({
      integrationsResult: AsyncResult.success([]),
      intent: { ...intent, collateralAmount: "1" },
      key: new BorrowEntryKey({
        network: "ethereum",
        scope: walletScope,
      }),
      marketsResult: AsyncResult.success([market]),
      tokenBalances: Schema.decodeSync(TokenBalancesResponse)([
        {
          amount: "3",
          availableYields: [],
          token: {
            decimals: 18,
            name: "Ether",
            network: "ethereum",
            symbol: "ETH",
          },
        },
      ]),
    });

    expect(view.selectedCollateralTokenId).toBe(nativeTokenId);
    expect(view.selectedCollateralToken?.token.symbol).toBe("ETH");
    expect(view.selectedCollateralBalance?.amount).toBe("3");
    expect(view.projection.collateralMaxAmount.toString(10)).toBe("3");
    expect(view.preparation).toMatchObject({
      _tag: "Ready",
      review: {
        command: {
          action: "supply",
          args: { amount: "1", marketId: market.id },
        },
        summary: { collateralTokenSymbol: "ETH" },
      },
    });
    expect(
      view.preparation?._tag === "Ready"
        ? view.preparation.review.command.args.collateralTokenAddress
        : undefined
    ).toBeUndefined();
  });

  it("reduces form intent and prepares borrow review state in the atom view", () => {
    const market = makeBorrowMarket();
    const integration = makeBorrowIntegration();
    const selectedIntent = applyBorrowFormAction({
      action: {
        marketId: market.id,
        type: "market/select",
      },
      intent: {
        borrowAmount: "1",
        collateralAmount: "2",
        selectedCollateralTokenId: decodeTokenId(
          market.collateralTokens[0]!.token
        ),
        selectedMarketId: null,
      } satisfies BorrowFormIntent,
    });
    const intent = applyBorrowFormAction({
      action: {
        amount: "1",
        type: "collateralAmount/set",
      },
      intent: applyBorrowFormAction({
        action: {
          amount: "25",
          type: "borrowAmount/set",
        },
        intent: selectedIntent,
      }),
    });
    const view = resolveBorrowEntryView({
      integrationsResult: AsyncResult.success([integration]),
      intent,
      key: new BorrowEntryKey({
        network: "ethereum",
        scope: walletScope,
      }),
      marketsResult: AsyncResult.success([market]),
      tokenBalances: Schema.decodeSync(TokenBalancesResponse)([
        {
          amount: "2",
          availableYields: [],
          token: {
            address: wethTokenAddress,
            decimals: 18,
            name: "Wrapped Ether",
            network: "ethereum",
            symbol: "WETH",
          },
        },
      ]),
    });

    expect(selectedIntent.collateralAmount).toBe("0");
    expect(view.isActionReady).toBe(true);
    expect(view.preparation?._tag).toBe("Ready");
    if (view.preparation?._tag !== "Ready") {
      throw new Error("Expected ready Borrow action preparation");
    }
    expect(view.preparation.review.command).toMatchObject({
      action: "borrow",
      address,
      args: {
        amount: "25",
        collateralAmount: "1",
        marketId: market.id,
      },
    });
  });

  it("blocks borrow review when authoritative positions are unavailable", () => {
    const market = makeBorrowMarket();
    const view = resolveBorrowEntryView({
      integrationsResult: AsyncResult.success([]),
      intent: {
        borrowAmount: "1",
        collateralAmount: "0",
        selectedCollateralTokenId: decodeTokenId(
          market.collateralTokens[0]!.token
        ),
        selectedMarketId: market.id,
      },
      key: new BorrowEntryKey({ network: "ethereum", scope: walletScope }),
      marketsResult: AsyncResult.success([market]),
      positionsResult: AsyncResult.failure(Cause.fail(undefined as never)),
      tokenBalances: [],
    });

    expect(view.preparation).toBeNull();
    expect(view.isActionReady).toBe(false);
  });

  it("blocks collateral review when wallet balances are unavailable", () => {
    const market = makeBorrowMarket();
    const view = resolveBorrowEntryView({
      integrationsResult: AsyncResult.success([]),
      intent: {
        borrowAmount: "0",
        collateralAmount: "1",
        selectedCollateralTokenId: decodeTokenId(
          market.collateralTokens[0]!.token
        ),
        selectedMarketId: market.id,
      },
      key: new BorrowEntryKey({ network: "ethereum", scope: walletScope }),
      marketsResult: AsyncResult.success([market]),
      tokenBalances: [],
      tokenBalancesAvailable: false,
    });

    expect(view.preparation).toBeNull();
    expect(view.isActionReady).toBe(false);
  });

  it("keeps retained markets visible but blocks review after refresh failure", () => {
    const market = makeBorrowMarket();
    const previousMarkets = AsyncResult.success([market]);
    const view = resolveBorrowEntryView({
      integrationsResult: AsyncResult.success([]),
      intent: {
        borrowAmount: "0",
        collateralAmount: "1",
        selectedCollateralTokenId: decodeTokenId(
          market.collateralTokens[0]!.token
        ),
        selectedMarketId: market.id,
      },
      key: new BorrowEntryKey({ network: "ethereum", scope: walletScope }),
      marketsResult: AsyncResult.failure(Cause.fail(undefined as never), {
        previousSuccess: Option.some(previousMarkets),
      }),
      tokenBalances: Schema.decodeSync(TokenBalancesResponse)([
        {
          amount: "2",
          availableYields: [],
          token: {
            address: wethTokenAddress,
            decimals: 18,
            name: "Wrapped Ether",
            network: "ethereum",
            symbol: "WETH",
          },
        },
      ]),
    });

    expect(view.selectedMarket?.id).toBe(market.id);
    expect(view.preparation?._tag).toBe("Ready");
    expect(view.isActionReady).toBe(false);
    expect(view.marketsView).toMatchObject({
      _tag: "Ready",
      refreshFailure: Option.some(expect.anything()),
      value: [market],
    });
  });

  it("defaults the form to the first market where borrowing is enabled", () => {
    const disabledMarket = makeBorrowMarket({
      id: "disabled-market",
      isBorrowEnabled: false,
    });
    const enabledMarket = makeBorrowMarket({
      id: "enabled-market",
    });

    const view = resolveBorrowEntryView({
      integrationsResult: AsyncResult.success([]),
      intent: {
        borrowAmount: "0",
        collateralAmount: "0",
        selectedCollateralTokenId: null,
        selectedMarketId: null,
      },
      key: new BorrowEntryKey({
        network: "ethereum",
        scope: walletScope,
      }),
      marketsResult: AsyncResult.success([disabledMarket, enabledMarket]),
      tokenBalances: [],
    });

    expect(view.selectedMarketId).toBe(enabledMarket.id);
    expect(view.markets.map((market) => market.id)).toEqual([enabledMarket.id]);
  });

  const resolveWethCollateralView = ({
    borrowAmount,
    collateralAmount,
    market,
  }: {
    readonly borrowAmount: string;
    readonly collateralAmount: string;
    readonly market: Market;
  }) =>
    resolveBorrowEntryView({
      integrationsResult: AsyncResult.success([]),
      intent: {
        borrowAmount,
        collateralAmount,
        selectedCollateralTokenId: decodeTokenId(
          market.collateralTokens[0]!.token
        ),
        selectedMarketId: market.id,
      },
      key: new BorrowEntryKey({
        network: "ethereum",
        scope: walletScope,
      }),
      marketsResult: AsyncResult.success([market]),
      tokenBalances: Schema.decodeSync(TokenBalancesResponse)([
        {
          amount: "2",
          availableYields: [],
          token: {
            address: wethTokenAddress,
            decimals: 18,
            name: "Wrapped Ether",
            network: "ethereum",
            symbol: "WETH",
          },
        },
      ]),
    });

  it.each([
    { borrowAmount: "5", expectedWarning: false, minLoan: null },
    { borrowAmount: "5", expectedWarning: false, minLoan: "0" },
    { borrowAmount: "10", expectedWarning: false, minLoan: "10" },
    { borrowAmount: "9.99", expectedWarning: true, minLoan: "10" },
    { borrowAmount: "10.01", expectedWarning: false, minLoan: "10" },
  ])(
    "warns on the projected debt floor for minLoan=$minLoan and borrowAmount=$borrowAmount",
    ({ borrowAmount, expectedWarning, minLoan }) => {
      const view = resolveWethCollateralView({
        borrowAmount,
        collateralAmount: "1",
        market: makeBorrowMarket({ minLoan }),
      });

      expect(view.isActionReady).toBe(true);
      expect(view.validation.projectedDebtBelowMinimum).toBe(expectedWarning);
      expect(view.preparation?._tag).toBe("Ready");
    }
  );

  it("uses stable catalog identities when deciding whether to reset the form", () => {
    const selectedMarket = makeBorrowMarket();
    const otherMarket = makeBorrowMarket({
      id: "other-market",
    });
    const intent: BorrowFormIntent = {
      borrowAmount: "25",
      collateralAmount: "1",
      selectedCollateralTokenId: decodeTokenId(
        selectedMarket.collateralTokens[0]!.token
      ),
      selectedMarketId: selectedMarket.id,
    };

    expect(
      shouldResetBorrowFormForCatalog({
        intent,
        markets: [otherMarket, makeBorrowMarket()],
      })
    ).toBe(false);
    expect(
      shouldResetBorrowFormForCatalog({
        intent,
        markets: [otherMarket],
      })
    ).toBe(true);
    expect(
      shouldResetBorrowFormForCatalog({
        intent,
        markets: [
          makeBorrowMarket({
            isBorrowEnabled: false,
          }),
        ],
      })
    ).toBe(false);
    expect(
      shouldResetBorrowFormForCatalog({
        intent,
        markets: [
          makeBorrowMarket({
            collateralTokens: [],
          }),
        ],
      })
    ).toBe(true);
  });

  it("projects borrow form risk from existing selected-market positions", () => {
    const market = makeBorrowMarket();
    const integration = makeBorrowIntegration();
    const positions = deriveBorrowPositions({
      integrationAccountSnapshots: [
        {
          integration,
          accountSnapshot: makeBorrowAccountSnapshot({
            supplyBalances: [
              makeBorrowSupplyBalanceDto({ marketId: market.id }),
            ],
            totalCollateralUsd: "1000",
            totalSuppliedUsd: "1000",
          }),
        },
      ],
      markets: [market],
    });
    const [position] = positions.items;

    if (!position) {
      throw new Error("Expected borrow position");
    }

    const view = resolveBorrowEntryView({
      integrationsResult: AsyncResult.success([integration]),
      intent: {
        borrowAmount: "500",
        collateralAmount: "0",
        selectedCollateralTokenId: decodeTokenId(
          market.collateralTokens[0]!.token
        ),
        selectedMarketId: market.id,
      },
      key: new BorrowEntryKey({
        network: "ethereum",
        scope: walletScope,
      }),
      marketsResult: AsyncResult.success([market]),
      positionsResult: AsyncResult.success(positions),
      tokenBalances: [],
    });

    expect(view.projection.existingCollateralUsd?.toString(10)).toBe("1000");
    expect(view.projection.existingDebtUsd?.toString(10)).toBe("400");
    expect(view.projection.projectedCollateralUsd?.toString(10)).toBe("1000");
    expect(view.projection.projectedDebtUsd?.toString(10)).toBe("900");
    expect(view.projection.projectedLtv).toEqual(new BigNumber("0.9"));
    // $850 of liquidation capacity behind $900 of debt: health factor 0.94.
    expect(view.validation.riskBlock).toBe("healthFactor");
  });

  it("validates borrow-only intent against the account's limits, not the selected collateral's", () => {
    const strictToken = makeBorrowCollateralTokenDto({
      liquidationThreshold: "0.6",
      maxLtv: "0.5",
    });
    const defaultToken = makeBorrowCollateralTokenDto({
      liquidationThreshold: "0.9",
      maxLtv: "0.8",
      token: {
        address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599",
        decimals: 8,
        name: "Wrapped BTC",
        symbol: "WBTC",
      },
    });
    const market = makeBorrowMarket({
      collateralTokens: [defaultToken, strictToken],
    });
    const integration = makeBorrowIntegration();
    const positions = deriveBorrowPositions({
      integrationAccountSnapshots: [
        {
          integration,
          accountSnapshot: makeBorrowAccountSnapshot({
            debtBalances: [
              makeBorrowDebtBalanceDto({ balance: "400", balanceUsd: "400" }),
            ],
            supplyBalances: [
              makeBorrowSupplyBalanceDto({
                marketId: market.id,
                tokenAddress: wethTokenAddress,
                tokenSymbol: "WETH",
              }),
            ],
            healthFactor: "1.5",
            liquidationThreshold: "0.6",
            maxLtv: "0.5",
            totalBorrowedUsd: "400",
            totalCollateralUsd: "1000",
            totalSuppliedUsd: "1000",
          }),
        },
      ],
      markets: [market],
    });
    const [position] = positions.items;

    if (!position) {
      throw new Error("Expected borrow position");
    }

    const view = resolveBorrowEntryView({
      integrationsResult: AsyncResult.success([integration]),
      intent: {
        borrowAmount: "200",
        collateralAmount: "0",
        selectedCollateralTokenId: decodeTokenId(
          market.collateralTokens[0]!.token
        ),
        selectedMarketId: market.id,
      },
      key: new BorrowEntryKey({
        network: "ethereum",
        scope: walletScope,
      }),
      marketsResult: AsyncResult.success([market]),
      positionsResult: AsyncResult.success(positions),
      tokenBalances: [],
    });

    expect(view.projection.maxLtv).toEqual(new BigNumber("0.5"));
    expect(view.projection.projectedHealthFactor).toEqual(new BigNumber(1));
    expect(view.validation.riskBlock).toBe("ltv");
    // 60% projected LTV is past the 52.5% blocking margin over 50% max LTV.
    expect(view.isActionReady).toBe(false);
  });

  it("allows review without presenting unavailable projected risk", () => {
    const market = makeBorrowMarket({
      collateralTokens: [makeBorrowCollateralTokenDto({ priceUsd: "0" })],
    });
    const view = resolveBorrowEntryView({
      integrationsResult: AsyncResult.success([]),
      intent: {
        borrowAmount: "1",
        collateralAmount: "1",
        selectedCollateralTokenId: decodeTokenId(
          market.collateralTokens[0]!.token
        ),
        selectedMarketId: market.id,
      },
      key: new BorrowEntryKey({
        network: "ethereum",
        scope: walletScope,
      }),
      marketsResult: AsyncResult.success([market]),
      tokenBalances: Schema.decodeSync(TokenBalancesResponse)([
        {
          amount: "2",
          availableYields: [],
          token: {
            address: wethTokenAddress,
            decimals: 18,
            name: "Wrapped Ether",
            network: "ethereum",
            symbol: "WETH",
          },
        },
      ]),
    });

    expect(view.projection.riskStatus).toBe("unavailable");
    expect(view.isActionReady).toBe(true);
    expect(view.preparation?._tag).toBe("Ready");
    if (view.preparation?._tag !== "Ready") {
      throw new Error("Expected ready Borrow action preparation");
    }
    expect(view.preparation.review.summary).toMatchObject({
      riskStatus: "unavailable",
    });
    expect("projectedHealthFactor" in view.preparation.review.summary).toBe(
      false
    );
    expect("projectedLtv" in view.preparation.review.summary).toBe(false);
  });
});
