import BigNumber from "bignumber.js";
import { Cause, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import {
  EarnPosition,
  getEncryptedHandle,
} from "../../../../src/domain/earn/balance.ts";
import { fillConfidentialPosition } from "../../../../src/domain/earn/confidential-balance.ts";
import { getYieldCategory } from "../../../../src/domain/earn/yield.ts";
import type { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import { toPositionsData } from "../../../../src/domain/portfolio/positions.ts";
import { positionsListRows } from "../../../../src/features/portfolio/model/positions-list.ts";
import { toPositionItems } from "../../../../src/features/portfolio/model/positions.ts";
import {
  deriveManageSummary,
  getClaimableRewardsUsd,
  getPositionsAverageRate,
  getPositionsTotal,
  hasHiddenPositions,
  manageSummary,
} from "../../../../src/features/portfolio/model/summary.ts";
import type { Presentable } from "../../../../src/shared/effect/async-result.ts";
import {
  confidentialYieldFixture,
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
        amount,
        ...(amountUsd === null ? { amountUsd: null } : { amountUsd }),
        ...(handle ? { isEncrypted: true, shareAmountRaw: handle } : {}),
        token: yieldDto.token,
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
          new Map([[encryptedHandle, revealed]])
        )
      : decoded;
  const item = toPositionItems(toPositionsData([position]), false)[0]!;

  return { item, yieldDto };
};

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
        ...toPositionItems(toPositionsData([position]), false),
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
    expect(getPositionsTotal([position.item], yields).toFixed()).toBe("0");
    expect(
      getPositionsAverageRate(
        [position.item],
        yields,
        () => null
      ).rate.toFixed()
    ).toBe("0");
  });

  it("also zeros the summary when the Yield is missing from the multi-yield map", () => {
    const position = makePosition({
      amount: "0.2",
      amountUsd: "0.2",
      rewardRate: 0.0392,
      yieldId: "robinhood-usdg-morpho-steakhouse-v2",
    });

    expect(getPositionsTotal([position.item], new Map()).toFixed()).toBe("0");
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
    expect(getPositionsTotal(hiddenPositions, yields).toFixed()).toBe("4");
    expect(
      getPositionsAverageRate(
        hiddenPositions,
        yields,
        () => null
      ).rate.toFixed()
    ).toBe("5");
    expect(hasHiddenPositions(hiddenPositions)).toBe(true);

    const revealedPositions = [plain.item, revealed.item];
    expect(getPositionsTotal(revealedPositions, yields).toFixed()).toBe("10");
    expect(
      getPositionsAverageRate(
        revealedPositions,
        yields,
        () => null
      ).rate.toFixed()
    ).toBe("9.2");
    expect(hasHiddenPositions(revealedPositions)).toBe(false);

    const partiallyHidden = [plain.item, revealed.item, otherHidden.item];
    expect(getPositionsTotal(partiallyHidden, yields).toFixed()).toBe("10");
    expect(hasHiddenPositions(partiallyHidden)).toBe(true);
  });

  it("carries a Yields failure into the figures it feeds", () => {
    const position = makePosition({
      amountUsd: "5",
      rewardRate: 0.05,
      yieldId: "yield-1",
    });
    const summary = manageSummary({
      borrow: null,
      positions: AsyncResult.success([position.item]),
      shownCampaignOf: () => null,
      yields: AsyncResult.fail(new Error("Yield summary unavailable")),
    });

    expect(summary.totalValue).toEqual({ _tag: "Unavailable" });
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
      excludesHidden: false,
    }),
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
      excludesHidden: false,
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
      excludesHidden: false,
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
