/**
 * The token and yield sheets' lists: the client-side search over their
 * options, the yields' sort, and the funded balance each token shows.
 */
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import type { YieldSort } from "../../../../src/domain/earn/yield-sort.ts";
import {
  ProviderId,
  TokenAddress,
} from "../../../../src/domain/identity/identifiers.ts";
import type { Token } from "../../../../src/domain/token/token.ts";
import {
  earnTokenSelection,
  earnValidationKey,
  earnYieldSelection,
} from "../../../../src/features/earn/model/earn-page.ts";
import type { EarnSelectionView } from "../../../../src/features/earn/model/earn-selection/types.ts";
import { disconnectedNormalizedWalletState } from "../../../../src/services/wallet/wallet-state.ts";
import {
  yieldApiProviderFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import {
  catalogOf,
  earnReads,
  type FakeEarnApi,
} from "../../../support/earn-reads.ts";

const ethStaking = yieldApiYieldFixture();
const eth = ethStaking.token;

/** An ETH-network token `symbol` at `address`. */
const tokenAt = (symbol: string, address: string): Token => ({
  ...eth,
  address: Schema.decodeSync(TokenAddress)(address),
  name: symbol,
  symbol,
});

/** The view of Earn without a wallet over `api`. */
const browsing = (api: FakeEarnApi) =>
  earnReads({ wallet: disconnectedNormalizedWalletState }).resolve(api).view;

const tokens = (view: EarnSelectionView, search: string) =>
  earnTokenSelection({ search, view }).filtered.map(
    ({ token }) => token.address ?? token.symbol
  );

const yieldIds = (
  view: EarnSelectionView,
  search: string,
  sort: YieldSort = "recommended"
) =>
  earnYieldSelection({
    campaignYieldIds: new Set(),
    categoryGrouping: false,
    search,
    sort,
    view,
  }).filtered.map(({ id }) => id);

describe("Earn token sheet search", () => {
  it("finds token contracts without matching addressless tokens", () => {
    const contract = tokenAt("ETH", "0xaBc123");
    const view = browsing({
      catalog: [
        { token: eth, availableYields: [ethStaking.id] },
        { token: contract, availableYields: [ethStaking.id] },
      ],
      yields: [ethStaking],
    });

    for (const search of ["  0xABC123  ", "Bc12", "ETH 0xabc"]) {
      expect(tokens(view, search)).toEqual(["0xaBc123"]);
    }
    expect(tokens(view, "0xdef456")).toEqual([]);
    expect(tokens(view, " \t ")).toEqual(["ETH", "0xaBc123"]);
  });
});

describe("Earn token and yield sheet search", () => {
  const view = browsing({
    catalog: catalogOf([ethStaking]),
    yields: [ethStaking],
    providers: AsyncResult.success(
      new Map([
        [
          ProviderId.make(ethStaking.providerId),
          yieldApiProviderFixture({
            id: ethStaking.providerId,
            name: "Unique Provider",
          }),
        ],
      ])
    ),
  });

  it("matches tokens by their terms, whatever the case and spacing", () => {
    expect(tokens(view, " \t eTh \n ")).toEqual(["ETH"]);
    expect(tokens(view, "Ethereum ETH")).toEqual(["ETH"]);
    expect(tokens(view, "Ethereum missing")).toEqual([]);
  });

  it("matches yields by their name, token and provider", () => {
    expect(yieldIds(view, ethStaking.metadata.name)).toEqual([ethStaking.id]);
    for (const search of [
      "unique provider",
      "PrOvIdEr",
      "  Provider  ",
      "Provider\tEthereum",
      " \n ",
      "",
    ]) {
      expect(yieldIds(view, search)).toEqual([ethStaking.id]);
    }
    expect(yieldIds(view, "Ethereum missing")).toEqual([]);
    expect(yieldIds(view, "unmatched provider")).toEqual([]);
  });
});

describe("Earn yield sheet sort", () => {
  it("sorts the matching yields, and every yield once the search clears", () => {
    const yieldOf = (
      id: string,
      name: string,
      total: number,
      type: "staking" | "lending"
    ) => {
      const fixture = yieldApiYieldFixture({
        id,
        rewardRate: { rateType: "APY", total },
        mechanics: { ...yieldApiYieldDtoFixture().mechanics, type },
      });
      return { ...fixture, metadata: { ...fixture.metadata, name } };
    };
    // Recommended, the staking yields lead their lending one.
    const yields = [
      yieldOf("low", "Aave USDC", 0.02, "staking"),
      yieldOf("other", "Lido ETH", 0.05, "staking"),
      yieldOf("high", "Morpho USDC", 0.08, "lending"),
    ];
    const view = browsing({ catalog: catalogOf(yields), yields });

    expect(yieldIds(view, "")).toEqual(["other", "low", "high"]);
    expect(yieldIds(view, "USDC", "rewardRate")).toEqual(["high", "low"]);
    expect(yieldIds(view, "", "rewardRate")).toEqual(["high", "other", "low"]);
  });
});

describe("Earn token sheet balances", () => {
  /** What each listed token shows of the wallet's balance. */
  const shown = (
    balances: ReadonlyArray<{
      readonly symbol: string;
      readonly amount: string;
    }>,
    prices: Readonly<Record<string, number>>,
    listed: ReadonlyArray<Token>
  ) => {
    const earn = earnReads();
    const { reads, view } = earn.resolve({
      catalog: listed.map((token) => ({
        token,
        availableYields: [ethStaking.id],
      })),
      yields: [ethStaking],
      prices,
      balances: balances.map(({ amount, symbol }) => ({
        token: listed.find((token) => token.symbol === symbol)!,
        amount,
      })),
    });
    const priced = reads.balancePrices ?? [];
    return {
      priced: priced.map(({ symbol }) => symbol),
      // A row shows a funded balance only, with its value once priced.
      shown: earnTokenSelection({ search: "", view }).filtered.map(
        ({ amount, funded, token, valueUsd }) => ({
          symbol: token.symbol,
          fundedAmount: (funded && amount?.toString(10)) || null,
          fundedUsd: (funded && valueUsd?.toString(10)) || null,
        })
      ),
    };
  };

  it("shows the wallet's amount and USD value of funded tokens only", () => {
    expect(
      shown(
        [
          { symbol: "PRC", amount: "1.234567891" },
          { symbol: "UNP", amount: "5" },
          { symbol: "EMP", amount: "0" },
        ],
        { PRC: 100 },
        [
          tokenAt("PRC", "0xAAA"),
          tokenAt("UNP", "0xbbb"),
          tokenAt("EMP", "0xccc"),
          tokenAt("DEF", "0xddd"),
        ]
      )
    ).toEqual({
      // Only the positive balances are priced.
      priced: ["PRC", "UNP"],
      shown: [
        {
          symbol: "PRC",
          fundedAmount: "1.234567891",
          fundedUsd: "123.4567891",
        },
        { symbol: "UNP", fundedAmount: "5", fundedUsd: null },
        { symbol: "EMP", fundedAmount: null, fundedUsd: null },
        { symbol: "DEF", fundedAmount: null, fundedUsd: null },
      ],
    });
  });

  it("hides the wallet's amount and USD value of a dust balance", () => {
    expect(
      shown(
        [
          { symbol: "FND", amount: "0.002" },
          { symbol: "PDU", amount: "0.001" },
        ],
        { FND: 2500, PDU: 1 },
        [tokenAt("FND", "0xaaa"), tokenAt("PDU", "0xbbb")]
      ).shown
    ).toEqual([
      { symbol: "FND", fundedAmount: "0.002", fundedUsd: "5" },
      { symbol: "PDU", fundedAmount: null, fundedUsd: null },
    ]);
  });
});

describe("Earn validation key", () => {
  it("starts a submitted validation over for another yield, token or category", () => {
    const token = {
      token: eth,
      availableYields: [ethStaking.id],
      amount: null,
      funded: false,
      valueUsd: null,
      source: "default",
    } as const;
    const selection = {
      category: null,
      token,
      yield: ethStaking,
      validators: [],
      provisional: false,
    } as const;
    const lending = yieldApiYieldFixture({ id: "ethereum-eth-lending" });

    for (const other of [
      { ...selection, yield: lending },
      { ...selection, token: { ...token, token: tokenAt("WETH", "0xaaa") } },
      { ...selection, category: "defi" as const },
    ]) {
      expect(earnValidationKey(other)).not.toBe(earnValidationKey(selection));
    }
  });
});
