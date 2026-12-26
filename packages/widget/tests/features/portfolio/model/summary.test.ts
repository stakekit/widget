import BigNumber from "bignumber.js";
import { Cause, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { deriveBorrowPositions } from "../../../../src/domain/borrow/borrow-positions.ts";
import type { Market } from "../../../../src/domain/borrow/market.ts";
import {
  type EarnBalance,
  EarnPosition,
  getEncryptedHandle,
} from "../../../../src/domain/earn/balance.ts";
import { fillConfidentialPosition } from "../../../../src/domain/earn/confidential-balance.ts";
import type {
  EarnYield,
  EarnYieldWithProvider,
} from "../../../../src/domain/earn/yield-schema.ts";
import { getYieldCategory } from "../../../../src/domain/earn/yield.ts";
import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import type { YieldId } from "../../../../src/domain/identity/identifiers.ts";
import { toPositionsData } from "../../../../src/domain/portfolio/positions.ts";
import { positionsListRows } from "../../../../src/features/portfolio/model/positions-list.ts";
import { toPositionItems } from "../../../../src/features/portfolio/model/positions.ts";
import {
  deriveManageSummary,
  getClaimableRewardsUsd,
  getPositionsAverageRate,
  getPositionsTotal,
  describeLeftOut,
  manageSummary,
} from "../../../../src/features/portfolio/model/summary.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import { yieldActionSupport } from "../../../../src/services/wallet/yield-action-support.ts";
import {
  type Presentable,
  toPresentable,
} from "../../../../src/shared/effect/async-result.ts";
import {
  type BorrowDebtBalanceDto,
  type BorrowSupplyBalanceDto,
  makeBorrowAccountSnapshot,
  makeBorrowCollateralTokenDto,
  makeBorrowDebtBalanceDto,
  makeBorrowIntegration,
  makeBorrowMarket,
  makeBorrowSupplyBalanceDto,
  usdcTokenAddress,
  wethTokenAddress,
} from "../../../fixtures/borrow.ts";
import {
  confidentialYieldFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";

const makePosition = ({
  amount = "1",
  amountUsd,
  handle,
  revealed,
  rewardRate,
  yieldId,
}: {
  readonly amount?: string;
  readonly amountUsd: string | null;
  /** An encrypted balance's handle, for a confidential position. */
  readonly handle?: string;
  /** The cleartext the user revealed for that handle. */
  readonly revealed?: bigint;
  readonly rewardRate: Parameters<typeof exactDecimal>[0];
  readonly yieldId: string;
}) => {
  const yieldDto = yieldApiYieldFixture({
    id: yieldId,
    rewardRate: { components: [], rateType: "APY", total: rewardRate },
  });
  const decoded = Schema.decodeSync(EarnPosition)({
    balances: [
      yieldBalanceFixture({
        token: yieldDto.token,
        // The widget reads an encrypted balance's empty amount as zero.
        ...(handle
          ? {
              amount: "0",
              amountRaw: "0",
              amountUsd: null,
              isEncrypted: true,
              shareAmountRaw: handle,
            }
          : { amount, amountUsd }),
      }),
    ],
    outputTokenBalance: null,
    yieldId: yieldDto.id,
  });
  const encryptedHandle = decoded.balances[0]
    ? getEncryptedHandle(decoded.balances[0])
    : null;
  const position =
    encryptedHandle && revealed !== undefined
      ? fillConfidentialPosition(
          decoded,
          new Map([[encryptedHandle, revealed]]),
          { yieldDto, usdPrice: exactDecimal(amountUsd ?? 0) }
        )
      : decoded;
  const item = toPositionItems(
    toPositionsData([position]),
    false,
    yieldActionSupport({ connector: null })
  )[0]!;

  return { item, yieldDto };
};

const nothingLeftOut = {
  unpriced: 0,
  unchecked: 0,
  uncheckedBorrow: 0,
  hidden: 0,
};

/** What the summary of loaded `positions` leaves out of its total. */
const leftOutOf = (
  positions: ReturnType<typeof toPositionItems>,
  uncheckedYields = 0
) =>
  manageSummary({
    borrow: null,
    positions: AsyncResult.success(positions),
    shownCampaignOf: () => null,
    uncheckedYields,
    yields: AsyncResult.success(new Map()),
  }).leftOut;

describe("what the total leaves out", () => {
  const english = standaloneTranslator();
  const french = standaloneTranslator("fr");
  const line = (
    leftOut: Partial<typeof nothingLeftOut>,
    { t, language }: typeof english = english
  ) => describeLeftOut({ ...nothingLeftOut, ...leftOut }, t, language);

  it("says nothing when it counts everything", () => {
    expect(line({})).toBeNull();
  });

  it.each([
    [
      { unpriced: 1 },
      "Excludes 1 balance without a price.",
      "Hors 1 solde sans prix.",
    ],
    [
      { unpriced: 2 },
      "Excludes 2 balances without a price.",
      "Hors 2 soldes sans prix.",
    ],
    [
      { unchecked: 1 },
      "Excludes 1 yield we couldn't check.",
      "Hors 1 rendement que nous n'avons pas pu vérifier.",
    ],
    [
      { unchecked: 2 },
      "Excludes 2 yields we couldn't check.",
      "Hors 2 rendements que nous n'avons pas pu vérifier.",
    ],
    [
      { hidden: 1 },
      "Excludes 1 hidden confidential balance.",
      "Hors 1 solde confidentiel masqué.",
    ],
    [
      { hidden: 2 },
      "Excludes 2 hidden confidential balances.",
      "Hors 2 soldes confidentiels masqués.",
    ],
    [
      { unpriced: 1, unchecked: 2 },
      "Excludes 1 balance without a price and 2 yields we couldn't check.",
      "Hors 1 solde sans prix et 2 rendements que nous n'avons pas pu vérifier.",
    ],
    [
      { unpriced: 2, hidden: 1 },
      "Excludes 2 balances without a price and 1 hidden confidential balance.",
      "Hors 2 soldes sans prix et 1 solde confidentiel masqué.",
    ],
    [
      { unchecked: 1, hidden: 2 },
      "Excludes 1 yield we couldn't check and 2 hidden confidential balances.",
      "Hors 1 rendement que nous n'avons pas pu vérifier et 2 soldes confidentiels masqués.",
    ],
    [
      { unpriced: 1, unchecked: 1, hidden: 1 },
      "Excludes 1 balance without a price, 1 yield we couldn't check, and 1 hidden confidential balance.",
      "Hors 1 solde sans prix, 1 rendement que nous n'avons pas pu vérifier et 1 solde confidentiel masqué.",
    ],
  ])("says so in one line for %j", (leftOut, inEnglish, inFrench) => {
    expect(line(leftOut)).toBe(inEnglish);
    expect(line(leftOut, french)).toBe(inFrench);
  });

  it("counts the balances without a price and totals the rest, points and dust aside", () => {
    const { token, id } = yieldApiYieldFixture({ id: "mixed-yield" });
    const itemsOf = (
      ...balances: ReadonlyArray<Parameters<typeof yieldBalanceFixture>[0]>
    ) =>
      toPositionItems(
        toPositionsData([
          Schema.decodeSync(EarnPosition)({
            balances: balances.map((balance) =>
              yieldBalanceFixture({ token, ...balance })
            ),
            outputTokenBalance: null,
            yieldId: id,
          }),
        ]),
        false,
        yieldActionSupport({ connector: null })
      );
    const priced = { amount: "1", amountUsd: "100" };
    const other = {
      ...token,
      address: "0x00000000000000000000000000000000000000f1",
      symbol: "XYZ",
    };

    const partlyPriced = itemsOf(
      priced,
      { amount: "5000", amountUsd: null, token: other },
      { amount: "20", amountUsd: null, token: other, type: "claimable" }
    );
    expect(getPositionsTotal(partlyPriced).toFixed()).toBe("100");
    expect(leftOutOf(partlyPriced)).toEqual({ ...nothingLeftOut, unpriced: 2 });
    expect(
      leftOutOf(itemsOf({ amount: "5000", amountUsd: "0.000000" }))
    ).toEqual({ ...nothingLeftOut, unpriced: 1 });
    expect(
      leftOutOf(
        itemsOf(
          priced,
          // Worth under a millionth of a dollar, at a price the API has.
          { amount: "0.000000000000000001", amountUsd: "0.000000" },
          {
            amount: "10",
            amountUsd: null,
            token: { ...other, isPoints: true },
          }
        )
      )
    ).toEqual(nothingLeftOut);
  });

  it("counts the yields that went unchecked, with no position found", () => {
    expect(leftOutOf([], 3)).toEqual({ ...nothingLeftOut, unchecked: 3 });
  });
});

describe("claimable rewards", () => {
  it("sums the USD value of every position's claimable balances", () => {
    const yieldDto = yieldApiYieldFixture({ id: "rewarding-yield" });
    const position = Schema.decodeSync(EarnPosition)({
      balances: [
        yieldBalanceFixture({
          amount: "10",
          amountUsd: "10",
          token: yieldDto.token,
        }),
        yieldBalanceFixture({
          amount: "2",
          amountUsd: "2.5",
          token: yieldDto.token,
          type: "claimable",
        }),
      ],
      outputTokenBalance: null,
      yieldId: yieldDto.id,
    });
    const unclaimable = makePosition({
      amountUsd: "7",
      rewardRate: 0.05,
      yieldId: "plain-yield",
    });

    expect(
      getClaimableRewardsUsd([
        ...toPositionItems(
          toPositionsData([position]),
          false,
          yieldActionSupport({ connector: null })
        ),
        unclaimable.item,
      ]).toFixed()
    ).toBe("2.5");
    expect(getClaimableRewardsUsd([unclaimable.item]).toFixed()).toBe("0");
  });
});

describe("summary derivations", () => {
  it("matches the Manage summary zeros when a position has amount but no amountUsd", () => {
    // Screenshot repro: list shows "0.2 USDG" + "3.92%" while Total staked is $0.00
    // and Average APY is "-". The list renders token amount without a USD subline when
    // amountUsd is missing; summary only sums amountUsd and skips APY when USD is 0.
    const position = makePosition({
      amount: "0.2",
      amountUsd: null,
      rewardRate: 0.0392,
      yieldId: "robinhood-usdg-morpho-steakhouse-v2",
    });
    const yields = new Map([[position.yieldDto.id, position.yieldDto]]);

    expect(position.item.balancesWithAmount[0]?.amount.toFixed()).toBe("0.2");
    expect(getPositionsTotal([position.item]).toFixed()).toBe("0");
    expect(
      getPositionsAverageRate(
        [position.item],
        yields,
        () => null
      ).rate.toFixed()
    ).toBe("0");
  });

  it("counts a position whose Yield is missing in the total, not in the average rate", () => {
    const position = makePosition({
      amount: "0.2",
      amountUsd: "0.2",
      rewardRate: 0.0392,
      yieldId: "robinhood-usdg-morpho-steakhouse-v2",
    });

    expect(getPositionsTotal([position.item]).toFixed()).toBe("0.2");
    expect(
      getPositionsAverageRate(
        [position.item],
        new Map(),
        () => null
      ).rate.toFixed()
    ).toBe("0");
  });

  it("leaves hidden confidential positions out of the totals until revealed", () => {
    const plain = makePosition({
      amountUsd: "4",
      rewardRate: 0.05,
      yieldId: "plain-vault",
    });
    const confidential = {
      amountUsd: "6",
      handle: `0x${"ab".repeat(32)}`,
      rewardRate: 0.12,
      yieldId: confidentialYieldFixture().id,
    };
    const hidden = makePosition(confidential);
    const revealed = makePosition({ ...confidential, revealed: 10n ** 18n });
    const otherHidden = makePosition({
      amountUsd: "3",
      handle: `0x${"cd".repeat(32)}`,
      rewardRate: 0.2,
      yieldId: "other-confidential-vault",
    });
    const yields = new Map([
      [plain.yieldDto.id, plain.yieldDto],
      [hidden.yieldDto.id, hidden.yieldDto],
      [otherHidden.yieldDto.id, otherHidden.yieldDto],
    ]);

    const hiddenPositions = [plain.item, hidden.item];
    expect(getPositionsTotal(hiddenPositions).toFixed()).toBe("4");
    expect(
      getPositionsAverageRate(
        hiddenPositions,
        yields,
        () => null
      ).rate.toFixed()
    ).toBe("5");
    expect(leftOutOf(hiddenPositions)).toEqual({
      ...nothingLeftOut,
      hidden: 1,
    });

    const revealedPositions = [plain.item, revealed.item];
    expect(getPositionsTotal(revealedPositions).toFixed()).toBe("10");
    expect(
      getPositionsAverageRate(
        revealedPositions,
        yields,
        () => null
      ).rate.toFixed()
    ).toBe("9.2");
    expect(leftOutOf(revealedPositions)).toEqual(nothingLeftOut);

    const partiallyHidden = [plain.item, revealed.item, otherHidden.item];
    expect(getPositionsTotal(partiallyHidden).toFixed()).toBe("10");
    expect(leftOutOf(partiallyHidden)).toEqual({
      ...nothingLeftOut,
      hidden: 1,
    });
  });

  it("counts what is revealed of a position with a balance still hidden", () => {
    const yieldDto = yieldApiYieldFixture({
      id: "confidential-vault",
      rewardRate: { components: [], rateType: "APY", total: 0.05 },
    });
    const { token } = yieldDto;
    const positions = toPositionItems(
      toPositionsData([
        Schema.decodeSync(EarnPosition)({
          balances: [
            yieldBalanceFixture({ amount: "1000", amountUsd: "1000", token }),
            // An Instant Exit left unfinished: only finishing it reveals it.
            yieldBalanceFixture({
              amount: "0",
              amountRaw: "0",
              amountUsd: null,
              isEarning: false,
              isEncrypted: true,
              shareAmountRaw: `0x${"ab".repeat(32)}`,
              token,
              type: "withdrawable",
            }),
          ],
          outputTokenBalance: null,
          yieldId: yieldDto.id,
        }),
      ]),
      false,
      yieldActionSupport({ connector: null })
    );

    expect(getPositionsTotal(positions).toFixed()).toBe("1000");
    expect(
      getPositionsAverageRate(
        positions,
        new Map([[yieldDto.id, yieldDto]]),
        () => null
      ).rate.toFixed()
    ).toBe("5");
    expect(leftOutOf(positions)).toEqual({ ...nothingLeftOut, hidden: 1 });
  });

  it("keeps the total when the Yields fail, which only the average rate needs", () => {
    const position = makePosition({
      amountUsd: "5",
      rewardRate: 0.05,
      yieldId: "yield-1",
    });
    const summary = manageSummary({
      borrow: null,
      positions: AsyncResult.success([position.item]),
      shownCampaignOf: () => null,
      uncheckedYields: 0,
      yields: AsyncResult.fail(new Error("Yield summary unavailable")),
    });

    expect(summary.totalValue).toEqual({
      _tag: "Ready",
      value: new BigNumber(5),
    });
    expect(summary.averageRate).toEqual({ _tag: "Unavailable" });
    expect(summary.claimableRewards).toEqual({
      _tag: "Ready",
      value: new BigNumber(0),
    });
  });

  it("keeps the last positions total and average APY when a Yield directory refetch fails", () => {
    const position = makePosition({
      amountUsd: "5",
      rewardRate: 0.05,
      yieldId: "yield-1",
    });
    const refetchFailed = AsyncResult.fail(new Error("rejected"), {
      previousSuccess: Option.some(
        AsyncResult.success(
          new Map([[position.yieldDto.id, position.yieldDto]])
        )
      ),
    });
    const summary = manageSummary({
      borrow: null,
      positions: AsyncResult.success([position.item]),
      shownCampaignOf: () => null,
      uncheckedYields: 0,
      yields: refetchFailed,
    });

    expect(summary.totalValue).toEqual({
      _tag: "Ready",
      value: new BigNumber(5),
    });
    expect(summary.averageRate).toEqual({
      _tag: "Ready",
      value: new BigNumber(5),
    });
    expect(summary.isPartial).toBe(false);
  });

  it("lists a position worth less than a cent as a row in its category", () => {
    const position = makePosition({
      amountUsd: "5",
      rewardRate: 0.05,
      yieldId: "yield-1",
    });
    const dust = makePosition({
      amount: "0.0000001",
      amountUsd: "0.0003",
      rewardRate: 0.05,
      yieldId: "yield-2",
    });
    const category = getYieldCategory(position.yieldDto);
    if (!category) throw new Error("expected a dashboard Yield category");

    expect(
      positionsListRows({
        borrow: [],
        earn: [position.item, dust.item],
        grouping: { yieldGrouping: "category", yieldCategoryOrder: [category] },
        yields: new Map([
          [position.yieldDto.id, position.yieldDto],
          [dust.yieldDto.id, dust.yieldDto],
        ]),
      })
    ).toEqual([
      { category, count: 2, kind: "section" },
      { item: { kind: "earn", position: position.item }, kind: "position" },
      { item: { kind: "earn", position: dust.item }, kind: "position" },
    ]);
  });
});

describe("a holding both Earn and Borrow list", () => {
  const usdc = {
    address: usdcTokenAddress,
    decimals: 6,
    name: "USD Coin",
    network: "ethereum",
    symbol: "USDC",
  } as const;
  const receipt = (address: string, symbol: string) => ({
    ...usdc,
    address,
    name: symbol,
    symbol,
  });
  const aUsdc = receipt("0x98C23E9d8f34FEFb1B7BD6a91B7FF122F4e16F5c", "aUSDC");
  const allocatorVault = receipt(
    "0x00000000000000000000000000000000000000f1",
    "avUSDC"
  );
  const aaveV4Id = "ethereum-usdc-aave-v4-core-main-lending";
  const aaveLending = {
    id: "ethereum-usdc-aave-v3-lending",
    mechanics: { ...yieldApiYieldDtoFixture().mechanics, type: "lending" },
    outputToken: aUsdc,
    providerId: "aave",
    token: usdc,
  } as const;
  const suppliedUsdc = makeBorrowSupplyBalanceDto({
    balance: "1000",
    balanceRaw: "1000000000",
    balanceUsd: "1000",
    tokenAddress: usdcTokenAddress,
    tokenSymbol: "USDC",
  });

  type Holdings = {
    readonly balance?: Partial<typeof EarnBalance.Encoded>;
    /** The Borrow integration's provider. */
    readonly borrowProviderId?: string;
    readonly debts?: ReadonlyArray<BorrowDebtBalanceDto>;
    readonly markets?: ReadonlyArray<Market>;
    readonly supplied?: BorrowSupplyBalanceDto;
    readonly yieldDto?: EarnYield;
    readonly yields?: AsyncResult.AsyncResult<
      ReadonlyMap<YieldId, EarnYieldWithProvider>,
      Error
    >;
  };

  /** The summary of $1,000 lent through Earn beside a Borrow account. */
  const summaryOf = ({
    balance = {},
    borrowProviderId = "aave",
    debts = [makeBorrowDebtBalanceDto()],
    markets = [makeBorrowMarket()],
    supplied = suppliedUsdc,
    yieldDto = yieldApiYieldFixture(aaveLending),
    yields = AsyncResult.success(new Map([[yieldDto.id, yieldDto]])),
  }: Holdings = {}) => {
    const borrow = deriveBorrowPositions({
      integrationAccountSnapshots: [
        {
          accountSnapshot: makeBorrowAccountSnapshot({
            debtBalances: debts,
            supplyBalances: [supplied],
            totalBorrowedUsd: String(400 * debts.length),
            totalSuppliedUsd: supplied.balanceUsd,
          }),
          integration: makeBorrowIntegration({ providerId: borrowProviderId }),
        },
      ],
      markets,
    });
    return manageSummary({
      borrow: {
        positions: toPresentable(
          AsyncResult.success([...borrow.items, ...borrow.unmanagedBalances])
        ),
        totals: toPresentable(AsyncResult.success(borrow.totals)),
        unchecked: borrow.unchecked,
      },
      positions: AsyncResult.success(
        toPositionItems(
          toPositionsData([
            Schema.decodeSync(EarnPosition)({
              balances: [
                yieldBalanceFixture({
                  amount: "1000",
                  amountUsd: "1000",
                  token: yieldDto.token,
                  ...balance,
                }),
              ],
              outputTokenBalance: null,
              yieldId: yieldDto.id,
            }),
          ]),
          false,
          yieldActionSupport({ connector: null })
        )
      ),
      shownCampaignOf: () => null,
      uncheckedYields: 0,
      yields,
    });
  };
  const ready = (value: BigNumber.Value) => ({
    _tag: "Ready",
    value: new BigNumber(value),
  });

  it("counts a pool deposit once, in the total and the net worth", () => {
    expect(summaryOf()).toMatchObject({
      borrow: { debt: ready(400), netWorth: ready(600) },
      totalValue: ready(1000),
    });
  });

  it("counts a SparkLend deposit once, whose provider the APIs name differently", () => {
    expect(
      summaryOf({
        borrowProviderId: "sparklend",
        yieldDto: yieldApiYieldFixture({
          ...aaveLending,
          id: "ethereum-usdc-sparklend",
          providerId: "spark",
        }),
      }).totalValue
    ).toEqual(ready(1000));
  });

  it("counts a direct pool deposit once in a yield that now enters an allocator vault", () => {
    expect(
      summaryOf({
        yieldDto: yieldApiYieldFixture({
          ...aaveLending,
          outputToken: allocatorVault,
          state: {
            pricePerShareState: {
              price: 1.02,
              quoteToken: usdc,
              shareToken: allocatorVault,
            },
          },
        }),
      }).totalValue
    ).toEqual(ready(1000));
  });

  it("counts it once however many debts it backs", () => {
    const dai = "aave-v3-ethereum-dai";
    expect(
      summaryOf({
        debts: [
          makeBorrowDebtBalanceDto(),
          makeBorrowDebtBalanceDto({ marketId: dai }),
        ],
        markets: [makeBorrowMarket(), makeBorrowMarket({ id: dai })],
      })
    ).toMatchObject({
      borrow: { debt: ready(800), netWorth: ready(200) },
      totalValue: ready(1000),
    });
  });

  it("counts the larger reading when the two were read apart", () => {
    expect(
      summaryOf({ supplied: { ...suppliedUsdc, balanceUsd: "1500" } })
        .totalValue
    ).toEqual(ready(1500));
    expect(
      summaryOf({ supplied: { ...suppliedUsdc, balanceUsd: "250" } }).totalValue
    ).toEqual(ready(1000));
  });

  it.each<[string, Holdings]>([
    ["is still loading", { yields: AsyncResult.initial(true) }],
    ["didn't load", { yields: AsyncResult.success(new Map()) }],
    ["failed to load", { yields: AsyncResult.fail(new Error("unavailable")) }],
  ])("counts it once while its Yield %s", (_case, options) => {
    expect(summaryOf(options).totalValue).toEqual(ready(1000));
  });

  it("counts it once when its reserve can't be read", () => {
    expect(summaryOf({ debts: [], markets: [] }).totalValue).toEqual(
      ready(1000)
    );
  });

  it.each<[string, Holdings]>([
    [
      "another provider's yield",
      {
        yieldDto: yieldApiYieldFixture({
          ...aaveLending,
          id: "ethereum-usdc-sparklend",
          providerId: "spark",
        }),
      },
    ],
    [
      "an Aave v4 yield, which lends into another pool",
      {
        yieldDto: Struct.omit(
          yieldApiYieldFixture({ ...aaveLending, id: aaveV4Id }),
          ["outputToken"]
        ),
      },
    ],
    [
      "an Aave v4 yield whose allocator vault has no share price yet",
      {
        yieldDto: yieldApiYieldFixture({
          ...aaveLending,
          id: aaveV4Id,
          outputToken: allocatorVault,
        }),
      },
    ],
    [
      "shares of an allocator vault, which holds the receipt token itself",
      { balance: { shareToken: allocatorVault } },
    ],
    [
      "another token",
      {
        supplied: { ...suppliedUsdc, tokenAddress: wethTokenAddress },
      },
    ],
    [
      "the same token on another network",
      {
        yieldDto: yieldApiYieldFixture({
          ...aaveLending,
          network: "base",
          token: { ...usdc, network: "base" },
        }),
      },
    ],
    [
      "collateral of an isolated market",
      {
        markets: [
          makeBorrowMarket({
            type: "isolated",
            collateralTokens: [
              makeBorrowCollateralTokenDto({
                token: {
                  address: usdcTokenAddress,
                  decimals: 6,
                  name: "USD Coin",
                  symbol: "USDC",
                },
              }),
            ],
          }),
        ],
      },
    ],
  ])("counts both for %s", (_case, options) => {
    expect(summaryOf(options).totalValue).toEqual(ready(2000));
  });
});

describe("Manage summary", () => {
  const ready = <A>(value: A): Presentable<A, unknown> => ({
    _tag: "Ready",
    refreshFailure: Option.none(),
    refreshing: false,
    value,
  });
  const failed: Presentable<never, unknown> = {
    _tag: "Failed",
    cause: Cause.fail(new Error("unavailable")),
  };
  const loading: Presentable<never, unknown> = { _tag: "Loading" };
  const earn = {
    averageRate: ready({
      rate: new BigNumber("3.97"),
      rateType: "apr" as const,
    }),
    claimableRewards: ready(new BigNumber("5.09")),
    earnPositions: ready([]),
    earnValue: ready({
      allPositionsSum: new BigNumber(1_230_000),
      leftOut: nothingLeftOut,
    }),
    heldTwiceUsd: ready(new BigNumber(0)),
  };
  const borrow = {
    positions: ready([{}, {}]),
    totals: ready({
      totalBorrowedUsd: new BigNumber(18_250),
      totalSuppliedUsd: new BigNumber(30_720),
    }),
  };
  const readyFigure = (value: BigNumber.Value) => ({
    _tag: "Ready",
    value: new BigNumber(value),
  });
  const unavailable = { _tag: "Unavailable" };

  it("shows the same figures without borrow positions in every Layout", () => {
    expect(deriveManageSummary({ ...earn, borrow: null })).toEqual({
      averageRate: readyFigure("3.97"),
      averageRateType: "apr",
      borrow: null,
      claimableRewards: readyFigure("5.09"),
      leftOut: nothingLeftOut,
      isPartial: false,
      totalValue: readyFigure(1_230_000),
    });
  });

  it("adds borrow collateral to the total and shows debt and net worth, keeping the Earn APY", () => {
    expect(deriveManageSummary({ ...earn, borrow })).toEqual({
      averageRate: readyFigure("3.97"),
      averageRateType: "apr",
      borrow: { debt: readyFigure(18_250), netWorth: readyFigure(1_242_470) },
      claimableRewards: readyFigure("5.09"),
      leftOut: nothingLeftOut,
      isPartial: false,
      totalValue: readyFigure(1_260_720),
    });
  });

  it("leaves out debt and net worth while borrow positions owe nothing", () => {
    const summary = deriveManageSummary({
      ...earn,
      borrow: {
        ...borrow,
        totals: ready({
          totalBorrowedUsd: new BigNumber(0),
          totalSuppliedUsd: new BigNumber(30_720),
        }),
      },
    });

    expect(summary).toMatchObject({
      borrow: null,
      totalValue: readyFigure(1_260_720),
    });
  });

  it("marks Earn figures partial instead of totalling the borrow positions alone", () => {
    const summary = deriveManageSummary({
      averageRate: failed,
      borrow,
      claimableRewards: failed,
      earnPositions: failed,
      earnValue: failed,
      heldTwiceUsd: failed,
    });

    expect(summary).toMatchObject({
      averageRate: unavailable,
      averageRateType: "apy",
      borrow: { debt: readyFigure(18_250), netWorth: unavailable },
      claimableRewards: unavailable,
      isPartial: true,
      totalValue: unavailable,
    });
  });

  it("marks the total partial when borrow positions fail", () => {
    const summary = deriveManageSummary({
      ...earn,
      borrow: { positions: failed, totals: failed },
    });

    expect(summary).toMatchObject({
      averageRate: readyFigure("3.97"),
      borrow: null,
      isPartial: true,
      totalValue: unavailable,
    });
  });

  it("is not partial when every source failed, and loads while one loads", () => {
    expect(
      deriveManageSummary({
        averageRate: failed,
        borrow: null,
        claimableRewards: failed,
        earnPositions: failed,
        earnValue: failed,
        heldTwiceUsd: failed,
      }).isPartial
    ).toBe(false);
    expect(
      deriveManageSummary({
        ...earn,
        borrow: { positions: loading, totals: loading },
      }).totalValue
    ).toEqual({ _tag: "Loading" });
  });
});
