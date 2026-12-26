import * as Schema from "effect/Schema";
import { describe, expect, it } from "vitest";

import { IntegrationId } from "../../../../../src/domain/borrow/ids.ts";
import { TokenBalancesResponse } from "../../../../../src/domain/finance/models.ts";
import {
  type BorrowCollateralOption,
  filterBorrowCollateralOptions,
  filterBorrowMarketGroups,
  rankBorrowCollateralOptions,
} from "../../../../../src/features/borrow/borrow-entry/model/market-groups.ts";
import {
  makeBorrowCollateralTokenDto,
  makeBorrowMarket,
} from "../../../../fixtures/borrow.ts";

const usdc = {
  address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  symbol: "USDC",
  name: "USD Coin",
  decimals: 6,
} as const;

const usdt = {
  address: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
  symbol: "USDT",
  name: "Tether USD",
  decimals: 6,
} as const;

const collateralToken = (
  token: {
    readonly address: string;
    readonly decimals: number;
    readonly name: string;
    readonly symbol: string;
  },
  { maxLtv = "0.8", priceUsd = "2000" } = {}
) => makeBorrowCollateralTokenDto({ maxLtv, priceUsd, token });

const weth = {
  address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
  symbol: "WETH",
  name: "Wrapped Ether",
  decimals: 18,
} as const;

const wbtc = {
  address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599",
  symbol: "WBTC",
  name: "Wrapped BTC",
  decimals: 8,
} as const;

const makeMarket = ({
  availableLiquidity = "500000",
  borrowRate,
  collateralTokens,
  id,
  integrationId,
  isBorrowEnabled = true,
  loanToken,
  loanTokenPriceUsd = "1",
}: {
  readonly availableLiquidity?: string;
  readonly borrowRate: string;
  readonly collateralTokens: ReadonlyArray<ReturnType<typeof collateralToken>>;
  readonly id: string;
  readonly integrationId: string;
  readonly isBorrowEnabled?: boolean;
  readonly loanToken: typeof usdc | typeof usdt;
  readonly loanTokenPriceUsd?: string;
}) =>
  makeBorrowMarket({
    availableLiquidity,
    borrowRate,
    collateralTokens,
    id,
    integrationId,
    isBorrowEnabled,
    loanToken,
    loanTokenPriceUsd,
  });

const aaveUsdc = makeMarket({
  borrowRate: "0.06",
  collateralTokens: [collateralToken(weth)],
  id: "aave-v3-ethereum-usdc",
  integrationId: "aave-borrow",
  loanToken: usdc,
});

const morphoUsdc = makeMarket({
  borrowRate: "0.04",
  collateralTokens: [collateralToken(wbtc)],
  id: "morpho-blue-ethereum-usdc",
  integrationId: "morpho-blue-borrow",
  loanToken: usdc,
});

const aaveUsdt = makeMarket({
  borrowRate: "0.07",
  collateralTokens: [collateralToken(weth)],
  id: "aave-v3-ethereum-usdt",
  integrationId: "aave-borrow",
  loanToken: usdt,
});

const integrations = [
  { id: Schema.decodeSync(IntegrationId)("aave-borrow"), name: "Aave V3" },
  {
    id: Schema.decodeSync(IntegrationId)("morpho-blue-borrow"),
    name: "Morpho Blue",
  },
];

const markets = [aaveUsdc, morphoUsdc, aaveUsdt];

describe("borrow market groups", () => {
  it("groups markets by loan token and keeps the best borrow rate", () => {
    const groups = filterBorrowMarketGroups({
      integrations,
      markets,
      search: "",
    });

    expect(
      groups.map((group) => ({
        bestRate: group.bestRate.toString(),
        markets: group.marketItems.length,
        symbol: group.loanToken.symbol,
      }))
    ).toEqual([
      { bestRate: "0.04", markets: 2, symbol: "USDC" },
      { bestRate: "0.07", markets: 1, symbol: "USDT" },
    ]);
  });

  it("keeps every market of a group whose loan token matches the search", () => {
    const groups = filterBorrowMarketGroups({
      integrations,
      markets,
      search: "  UsDc ",
    });

    expect(groups).toHaveLength(1);
    expect(groups[0]?.marketItems.map((market) => market.id)).toEqual([
      aaveUsdc.id,
      morphoUsdc.id,
    ]);
  });

  it("narrows a group to the markets matching a provider search", () => {
    const groups = filterBorrowMarketGroups({
      integrations,
      markets,
      search: "morpho",
    });

    expect(groups).toHaveLength(1);
    expect(groups[0]?.marketItems.map((market) => market.id)).toEqual([
      morphoUsdc.id,
    ]);
  });

  it("matches markets by collateral token symbol", () => {
    const groups = filterBorrowMarketGroups({
      integrations,
      markets,
      search: "wbtc",
    });

    expect(
      groups.flatMap((group) => group.marketItems.map((m) => m.id))
    ).toEqual([morphoUsdc.id]);
  });

  it("drops groups with no matching market", () => {
    expect(
      filterBorrowMarketGroups({ integrations, markets, search: "solana" })
    ).toEqual([]);
  });

  it("excludes markets where new borrowing is disabled", () => {
    const disabledMarket = makeMarket({
      borrowRate: "0.01",
      collateralTokens: [collateralToken(wbtc)],
      id: "disabled-usdc",
      integrationId: "aave-borrow",
      isBorrowEnabled: false,
      loanToken: usdc,
    });

    const groups = filterBorrowMarketGroups({
      integrations,
      markets: [disabledMarket, aaveUsdt],
      search: "",
    });

    expect(
      groups.flatMap((group) => group.marketItems.map((market) => market.id))
    ).toEqual([aaveUsdt.id]);
  });

  it("hides markets too thin, unpriced, or too expensive to borrow from", () => {
    const listed = makeMarket({
      availableLiquidity: "10000",
      borrowRate: "0.05",
      collateralTokens: [collateralToken(weth)],
      id: "listed-usdc",
      integrationId: "aave-borrow",
      loanToken: usdc,
    });
    const thin = makeMarket({
      availableLiquidity: "9999.99",
      borrowRate: "0.001",
      collateralTokens: [collateralToken(weth)],
      id: "thin-usdc",
      integrationId: "morpho-blue-borrow",
      loanToken: usdc,
    });
    const unpriced = makeMarket({
      borrowRate: "0.001",
      collateralTokens: [collateralToken(weth)],
      id: "unpriced-usdc",
      integrationId: "morpho-blue-borrow",
      loanToken: usdc,
      loanTokenPriceUsd: "0",
    });
    const runaway = makeMarket({
      borrowRate: "1.01",
      collateralTokens: [collateralToken(weth)],
      id: "runaway-usdc",
      integrationId: "morpho-blue-borrow",
      loanToken: usdc,
    });

    const groups = filterBorrowMarketGroups({
      integrations,
      markets: [thin, unpriced, runaway, listed],
      search: "",
    });

    expect(
      groups.map((group) => ({
        bestRate: group.bestRate.toString(),
        ids: group.marketItems.map((market) => market.id),
      }))
    ).toEqual([{ bestRate: "0.05", ids: [listed.id] }]);
  });

  it("orders groups and their markets by available USD liquidity", () => {
    const shallowUsdc = makeMarket({
      availableLiquidity: "20000",
      borrowRate: "0.01",
      collateralTokens: [collateralToken(wbtc)],
      id: "shallow-usdc",
      integrationId: "morpho-blue-borrow",
      loanToken: usdc,
    });
    const deepUsdc = makeMarket({
      availableLiquidity: "900000",
      borrowRate: "0.05",
      collateralTokens: [collateralToken(weth)],
      id: "deep-usdc",
      integrationId: "aave-borrow",
      loanToken: usdc,
    });
    const deepUsdt = makeMarket({
      availableLiquidity: "1000",
      borrowRate: "0.07",
      collateralTokens: [collateralToken(weth)],
      id: "deep-usdt",
      integrationId: "aave-borrow",
      loanToken: usdt,
      loanTokenPriceUsd: "1000",
    });

    const groups = filterBorrowMarketGroups({
      integrations,
      markets: [shallowUsdc, deepUsdc, deepUsdt],
      search: "",
    });

    expect(
      groups.map((group) => group.marketItems.map((market) => market.id))
    ).toEqual([[deepUsdt.id], [deepUsdc.id, shallowUsdc.id]]);
  });
});

describe("borrow collateral options", () => {
  const walletOf = (
    holdings: ReadonlyArray<{
      readonly amount: string;
      readonly token: typeof weth | typeof wbtc | typeof usdc;
    }>
  ) =>
    Schema.decodeSync(TokenBalancesResponse)(
      holdings.map(({ amount, token }) => ({
        amount,
        availableYields: [],
        token: { ...token, network: "ethereum" },
      }))
    );
  const poolMarket = makeMarket({
    borrowRate: "0.05",
    collateralTokens: [
      collateralToken(weth, { maxLtv: "0.8" }),
      collateralToken(wbtc, { maxLtv: "0.7", priceUsd: "80000" }),
      collateralToken(usdc, { maxLtv: "0.75", priceUsd: "1" }),
      collateralToken(usdt, { maxLtv: "0.0005", priceUsd: "1" }),
    ],
    id: "aave-v3-ethereum-usdc-pool",
    integrationId: "aave-borrow",
    loanToken: usdc,
  });
  const symbolsOf = (options: readonly BorrowCollateralOption[]) =>
    options.map((option) => option.collateralToken.token.symbol);

  it("hides the loan token and near-zero LTV collateral, then ranks by max LTV", () => {
    expect(
      symbolsOf(
        rankBorrowCollateralOptions({ balances: null, market: poolMarket })
      )
    ).toEqual(["WETH", "WBTC"]);
  });

  it("does not match markets by collateral they hide", () => {
    expect(
      filterBorrowMarketGroups({
        integrations,
        markets: [poolMarket],
        search: "tether",
      })
    ).toEqual([]);
  });

  it("ranks held collateral first by wallet USD value", () => {
    const options = rankBorrowCollateralOptions({
      balances: walletOf([
        { amount: "1", token: weth },
        { amount: "0.1", token: wbtc },
      ]),
      market: poolMarket,
    });

    expect(symbolsOf(options)).toEqual(["WBTC", "WETH"]);
    expect(options.map((option) => option.walletUsd?.toString())).toEqual([
      "8000",
      "2000",
    ]);
  });

  it("reports zero for unheld collateral once balances load", () => {
    const options = rankBorrowCollateralOptions({
      balances: walletOf([]),
      market: poolMarket,
    });

    expect(options.map((option) => option.walletAmount?.toString())).toEqual([
      "0",
      "0",
    ]);
  });

  it("filters by symbol, name, and address", () => {
    const options = rankBorrowCollateralOptions({
      balances: null,
      market: aaveUsdc,
    });

    expect(filterBorrowCollateralOptions({ options, search: "   " })).toEqual(
      options
    );
    for (const search of ["weth", "Wrapped Ether", weth.address]) {
      expect(filterBorrowCollateralOptions({ options, search })).toHaveLength(
        1
      );
    }
    expect(filterBorrowCollateralOptions({ options, search: "wbtc" })).toEqual(
      []
    );
  });
});
