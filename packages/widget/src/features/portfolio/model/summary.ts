import type BigNumber from "bignumber.js";
import { AsyncResult } from "effect/reactivity";
import type { TFunction } from "i18next";

import type { BorrowPositions } from "../../../domain/borrow/borrow-positions.ts";
import type { YieldCampaign } from "../../../domain/earn/campaign.ts";
import { isEncryptedBalance } from "../../../domain/earn/confidential-vault.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { exactZero } from "../../../domain/finance/exact.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import { getHeldTwiceUsd } from "../../../domain/portfolio/held-twice.ts";
import {
  getEarningPositionBalances,
  getPositionValueTotal,
  getTokenSumsUsd,
  unpricedBalances,
} from "../../../domain/portfolio/positions.ts";
import {
  type Presentable,
  toPresentable,
} from "../../../shared/effect/async-result.ts";
import { formatList } from "../../../shared/lib/formatters.ts";
import {
  type BorrowListItem,
  managedBorrowPositions,
} from "./positions-list.ts";
import { getPositionItemRate, type PositionItem } from "./positions.ts";

/** What the positions show is worth: a hidden balance counts zero. */
export const getPositionsTotal = (positions: ReadonlyArray<PositionItem>) =>
  positions.reduce(
    (sum, position) => sum.plus(getTokenSumsUsd(position.total)),
    exactZero()
  );

/** How much the total value leaves out, by why. */
export type LeftOut = Readonly<{
  /** Balances without a price; a position's others still count. */
  unpriced: number;
  /** Unchecked Yields with no earlier position to count. */
  unchecked: number;
  /** Borrow integrations never read, so no last account to count. */
  uncheckedBorrow: number;
  /** Confidential balances not revealed. */
  hidden: number;
}>;

const nothingLeftOut: LeftOut = {
  unpriced: 0,
  unchecked: 0,
  uncheckedBorrow: 0,
  hidden: 0,
};

const leftOutOf = (
  positions: ReadonlyArray<PositionItem>,
  uncheckedYields: number,
  uncheckedBorrow: number
): LeftOut => ({
  unpriced: positions.flatMap((position) =>
    unpricedBalances(position.balancesWithAmount)
  ).length,
  unchecked: uncheckedYields,
  uncheckedBorrow,
  hidden: positions
    .flatMap((position) => position.balancesWithAmount)
    .filter(isEncryptedBalance).length,
});

/** The line under the total saying what it leaves out; null for nothing. */
export const describeLeftOut = (
  { unpriced, unchecked, uncheckedBorrow, hidden }: LeftOut,
  t: TFunction,
  locale: string
): string | null => {
  const parts = [
    ...(unpriced > 0
      ? [t("portfolio.summary.left_out_unpriced", { count: unpriced })]
      : []),
    ...(unchecked > 0
      ? [t("portfolio.summary.left_out_unchecked", { count: unchecked })]
      : []),
    ...(uncheckedBorrow > 0
      ? [
          t("portfolio.summary.left_out_unchecked_borrow", {
            count: uncheckedBorrow,
          }),
        ]
      : []),
    ...(hidden > 0
      ? [t("portfolio.summary.left_out_hidden", { count: hidden })]
      : []),
  ];
  return parts.length === 0
    ? null
    : t("portfolio.summary.left_out", { items: formatList(parts, locale) });
};

/**
 * The rate type of an average: the one its positions' rates share, or
 * "mixed" for differing or unknown types, which it never reads as APY.
 */
type AverageRateType = "apy" | "apr" | "mixed";

export type AverageRate = {
  /** In whole percents, such as 4.2. */
  readonly rate: BigNumber;
  readonly rateType: AverageRateType;
};

// No rates read as APY, the label Manage has always shown.
const getAverageRateType = (
  rateTypes: ReadonlyArray<string | undefined>
): AverageRateType => {
  const distinct = new Set(rateTypes);
  if (distinct.size === 0) return "apy";
  const [shared] = distinct;
  return distinct.size === 1 && (shared === "apy" || shared === "apr")
    ? shared
    : "mixed";
};

/**
 * The earning positions' rates weighed by their value, each rate the one
 * its page leads with (the Position Reward Rate). `shownCampaignOf` gives the
 * Campaign a yield shows, asked only of a balance rate with a campaign part.
 */
export const getPositionsAverageRate = (
  positions: ReadonlyArray<PositionItem>,
  yields: ReadonlyMap<YieldId, EarnYieldWithProvider>,
  shownCampaignOf: (yieldId: YieldId) => YieldCampaign | null
): AverageRate => {
  const weighed = positions.flatMap((position) => {
    const yieldDto = yields.get(position.integrationId);
    if (!yieldDto) return [];

    const value = getTokenSumsUsd(
      getPositionValueTotal(
        getEarningPositionBalances(position.balancesWithAmount)
      )
    );
    const { rate, rateType } = getPositionItemRate(
      position,
      yieldDto.rewardRate,
      () => shownCampaignOf(position.integrationId)
    );

    return rate.isGreaterThan(0) && value.gt(0)
      ? [{ value, rate, rateType: rateType?.toLowerCase() }]
      : [];
  });
  const totalValue = weighed.reduce(
    (sum, { value }) => sum.plus(value),
    exactZero()
  );

  return {
    rate: totalValue.gt(0)
      ? weighed
          .reduce(
            (sum, { value, rate }) => sum.plus(value.times(rate).times(100)),
            exactZero()
          )
          .div(totalValue)
      : exactZero(),
    rateType: getAverageRateType(weighed.map(({ rateType }) => rateType)),
  };
};

/**
 * What the positions' claimable rewards are worth in USD: every claimable
 * balance with a known value, points left out as they have no price.
 */
export const getClaimableRewardsUsd = (
  positions: ReadonlyArray<PositionItem>
) =>
  positions
    .flatMap((position) => position.balancesWithAmount)
    .reduce(
      (sum, balance) =>
        balance.type === "claimable" &&
        !isEncryptedBalance(balance) &&
        balance.token.isPoints !== true
          ? sum.plus(balance.amountUsd ?? 0)
          : sum,
      exactZero()
    );

/**
 * A Manage summary value: loading, known, or unknown ("—"). Not a
 * `Presentable`: a value combined from two sources has no one failure cause
 * or refresh state to carry.
 */
export type SummaryValue =
  | { readonly _tag: "Loading" }
  | { readonly _tag: "Ready"; readonly value: BigNumber }
  | { readonly _tag: "Unavailable" };

/**
 * The Manage summary, one set of figures for every Layout and state. Total
 * value sums what the list shows, Earn positions and borrow collateral, and
 * counts a holding both list once. Average rate weighs the Earn positions'
 * reward rates by their value, so a borrowing cost never lowers it.
 */
export type ManageSummary = {
  readonly totalValue: SummaryValue;
  /** In whole percents, such as 4.2. */
  readonly averageRate: SummaryValue;
  /** What the average rate is, until it loads APY. */
  readonly averageRateType: AverageRateType;
  readonly claimableRewards: SummaryValue;
  /** With borrow positions that owe debt: it, and the total value less it. */
  readonly borrow: {
    readonly debt: SummaryValue;
    readonly netWorth: SummaryValue;
  } | null;
  /**
   * A position source failed while another loaded: the figures it feeds are
   * unavailable rather than totals of what loaded.
   */
  readonly isPartial: boolean;
  readonly leftOut: LeftOut;
};

export type BorrowSummarySource = {
  readonly positions: Presentable<ReadonlyArray<unknown>, unknown>;
  readonly totals: Presentable<
    {
      readonly totalBorrowedUsd: BigNumber;
      readonly totalSuppliedUsd: BigNumber;
    },
    unknown
  >;
};

const loadingSummaryValue: SummaryValue = { _tag: "Loading" };
const unavailableSummaryValue: SummaryValue = { _tag: "Unavailable" };
const readySummaryValue = (value: BigNumber): SummaryValue => ({
  _tag: "Ready",
  value,
});

const toSummaryValue = <A>(
  presentable: Presentable<A, unknown>,
  value: (a: A) => BigNumber
): SummaryValue => {
  if (presentable._tag === "Loading") return loadingSummaryValue;
  if (presentable._tag === "Failed") return unavailableSummaryValue;
  return readySummaryValue(value(presentable.value));
};

/** Two values combined once both are known; unknown if either is. */
const combineSummaryValues = (
  a: SummaryValue,
  b: SummaryValue,
  combine: (a: BigNumber, b: BigNumber) => BigNumber
): SummaryValue => {
  if (a._tag === "Ready" && b._tag === "Ready") {
    return readySummaryValue(combine(a.value, b.value));
  }
  if (a._tag === "Unavailable" || b._tag === "Unavailable") {
    return unavailableSummaryValue;
  }
  return loadingSummaryValue;
};

/**
 * Builds the Manage summary from its sources. `borrow` is null while no
 * borrow wallet is connected.
 */
export const deriveManageSummary = ({
  averageRate,
  borrow,
  claimableRewards,
  earnPositions,
  earnValue,
  heldTwiceUsd,
}: {
  readonly averageRate: Presentable<AverageRate, unknown>;
  readonly borrow: BorrowSummarySource | null;
  readonly claimableRewards: Presentable<BigNumber, unknown>;
  readonly earnPositions: Presentable<unknown, unknown>;
  readonly earnValue: Presentable<
    { readonly allPositionsSum: BigNumber; readonly leftOut: LeftOut },
    unknown
  >;
  /** What both `earnValue` and the borrow collateral count. */
  readonly heldTwiceUsd: Presentable<BigNumber, unknown>;
}): ManageSummary => {
  const sources = borrow ? [earnPositions, borrow.positions] : [earnPositions];
  const isPartial =
    sources.some((source) => source._tag === "Failed") &&
    sources.some((source) => source._tag === "Ready");
  const earned = toSummaryValue(earnValue, (value) => value.allPositionsSum);
  const totalValue = borrow
    ? combineSummaryValues(
        combineSummaryValues(
          earned,
          toSummaryValue(borrow.totals, (totals) => totals.totalSuppliedUsd),
          (earn, collateral) => earn.plus(collateral)
        ),
        toSummaryValue(heldTwiceUsd, (value) => value),
        (listed, heldTwice) => listed.minus(heldTwice)
      )
    : earned;
  const debt = borrow
    ? toSummaryValue(borrow.totals, (totals) => totals.totalBorrowedUsd)
    : unavailableSummaryValue;
  // Debt and net worth show once borrow positions owe something: without
  // debt, net worth would only repeat the total value.
  const owesDebt =
    borrow?.positions._tag === "Ready" &&
    borrow.positions.value.length > 0 &&
    !(debt._tag === "Ready" && debt.value.isZero());

  return {
    averageRate: toSummaryValue(averageRate, (value) => value.rate),
    averageRateType:
      averageRate._tag === "Ready" ? averageRate.value.rateType : "apy",
    borrow: owesDebt
      ? {
          debt,
          netWorth: combineSummaryValues(totalValue, debt, (value, owed) =>
            value.minus(owed)
          ),
        }
      : null,
    claimableRewards: toSummaryValue(claimableRewards, (value) => value),
    leftOut:
      earnValue._tag === "Ready" ? earnValue.value.leftOut : nothingLeftOut,
    isPartial,
    totalValue,
  };
};

/**
 * What the Earn and Borrow positions both count. A Yield that can't be read
 * can't tell, so its position counts in full.
 */
const heldTwiceUsdOf = <PositionsError, YieldsError>(
  borrow: Presentable<ReadonlyArray<BorrowListItem>, unknown>,
  positions: AsyncResult.AsyncResult<
    ReadonlyArray<PositionItem>,
    PositionsError
  >,
  yields: AsyncResult.AsyncResult<
    ReadonlyMap<YieldId, EarnYieldWithProvider>,
    YieldsError
  >
): Presentable<BigNumber, unknown> => {
  const known = toPresentable(
    AsyncResult.map(AsyncResult.all({ positions, yields }), (sources) =>
      borrow._tag === "Ready"
        ? getHeldTwiceUsd(
            sources.positions.flatMap((position) => {
              const yieldDto = sources.yields.get(position.integrationId);
              return yieldDto
                ? [{ balances: position.balancesWithAmount, yieldDto }]
                : [];
            }),
            managedBorrowPositions(borrow.value)
          )
        : exactZero()
    )
  );
  return known._tag === "Failed"
    ? toPresentable(AsyncResult.success(exactZero()))
    : known;
};

/**
 * The Manage summary every Layout shows, from the Earn positions, their
 * Yields by id and, while a borrow wallet is connected, its borrow positions.
 * `shownCampaignOf` gives the Campaign a Yield shows.
 */
export const manageSummary = <PositionsError, YieldsError>({
  borrow,
  positions,
  shownCampaignOf,
  uncheckedYields,
  yields,
}: {
  readonly borrow:
    | (Pick<BorrowSummarySource, "totals"> &
        Pick<BorrowPositions, "unchecked"> & {
          readonly positions: Presentable<
            ReadonlyArray<BorrowListItem>,
            unknown
          >;
        })
    | null;
  readonly positions: AsyncResult.AsyncResult<
    ReadonlyArray<PositionItem>,
    PositionsError
  >;
  readonly shownCampaignOf: (yieldId: YieldId) => YieldCampaign | null;
  /** The Unchecked Yields with no earlier position among `positions`. */
  readonly uncheckedYields: number;
  readonly yields: AsyncResult.AsyncResult<
    ReadonlyMap<YieldId, EarnYieldWithProvider>,
    YieldsError
  >;
}): ManageSummary =>
  deriveManageSummary({
    averageRate: toPresentable(
      AsyncResult.map(AsyncResult.all({ positions, yields }), (sources) =>
        getPositionsAverageRate(
          sources.positions,
          sources.yields,
          shownCampaignOf
        )
      )
    ),
    borrow,
    claimableRewards: toPresentable(
      AsyncResult.map(positions, getClaimableRewardsUsd)
    ),
    earnPositions: toPresentable(positions),
    earnValue: toPresentable(
      AsyncResult.map(positions, (loaded) => ({
        allPositionsSum: getPositionsTotal(loaded),
        leftOut: leftOutOf(
          loaded,
          uncheckedYields,
          borrow?.unchecked.filter(({ kept }) => !kept).length ?? 0
        ),
      }))
    ),
    heldTwiceUsd: borrow
      ? heldTwiceUsdOf(borrow.positions, positions, yields)
      : toPresentable(AsyncResult.success(exactZero())),
  });
