import type BigNumber from "bignumber.js";
import { AsyncResult } from "effect/reactivity";

import type { YieldCampaign } from "../../../domain/earn/campaign.ts";
import {
  hasEncryptedBalance,
  isEncryptedBalance,
} from "../../../domain/earn/confidential-vault.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { exactZero } from "../../../domain/finance/exact.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import {
  getEarningPositionBalances,
  getPositionValueTotal,
  getTokenSumsUsd,
} from "../../../domain/portfolio/positions.ts";
import {
  type Presentable,
  toPresentable,
} from "../../../shared/effect/async-result.ts";
import { getPositionItemRate, type PositionItem } from "./positions.ts";

/** A position still showing an encrypted balance, whose amount is unknown. */
const isHiddenPosition = (position: PositionItem) =>
  hasEncryptedBalance(position.balancesWithAmount);

export const hasHiddenPositions = (positions: ReadonlyArray<PositionItem>) =>
  positions.some(isHiddenPosition);

// Hidden amounts are unknown, so totals leave those positions out.
const getSummableYield = (
  position: PositionItem,
  yields: ReadonlyMap<YieldId, EarnYieldWithProvider>
) => (isHiddenPosition(position) ? null : yields.get(position.integrationId));

export const getPositionsTotal = (
  positions: ReadonlyArray<PositionItem>,
  yields: ReadonlyMap<YieldId, EarnYieldWithProvider>
) =>
  positions.reduce((sum, position) => {
    const yieldDto = getSummableYield(position, yields);
    if (!yieldDto) return sum;

    return sum.plus(getTokenSumsUsd(position.total));
  }, exactZero());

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
    const yieldDto = getSummableYield(position, yields);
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
 * value sums what the list shows: Earn positions and borrow collateral.
 * Average rate weighs the Earn positions' reward rates by their value, so a
 * borrowing cost never lowers it.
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
  readonly excludesHidden: boolean;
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
}: {
  readonly averageRate: Presentable<AverageRate, unknown>;
  readonly borrow: BorrowSummarySource | null;
  readonly claimableRewards: Presentable<BigNumber, unknown>;
  readonly earnPositions: Presentable<unknown, unknown>;
  readonly earnValue: Presentable<
    { readonly allPositionsSum: BigNumber; readonly excludesHidden: boolean },
    unknown
  >;
}): ManageSummary => {
  const sources = borrow ? [earnPositions, borrow.positions] : [earnPositions];
  const isPartial =
    sources.some((source) => source._tag === "Failed") &&
    sources.some((source) => source._tag === "Ready");
  const totalValue = combineSummaryValues(
    toSummaryValue(earnValue, (value) => value.allPositionsSum),
    borrow
      ? toSummaryValue(borrow.totals, (totals) => totals.totalSuppliedUsd)
      : readySummaryValue(exactZero()),
    (earn, collateral) => earn.plus(collateral)
  );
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
    excludesHidden:
      earnValue._tag === "Ready" && earnValue.value.excludesHidden,
    isPartial,
    totalValue,
  };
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
  yields,
}: {
  readonly borrow: BorrowSummarySource | null;
  readonly positions: AsyncResult.AsyncResult<
    ReadonlyArray<PositionItem>,
    PositionsError
  >;
  readonly shownCampaignOf: (yieldId: YieldId) => YieldCampaign | null;
  readonly yields: AsyncResult.AsyncResult<
    ReadonlyMap<YieldId, EarnYieldWithProvider>,
    YieldsError
  >;
}): ManageSummary => {
  const both = AsyncResult.all({ positions, yields });
  return deriveManageSummary({
    averageRate: toPresentable(
      AsyncResult.map(both, (sources) =>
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
      AsyncResult.map(both, (sources) => ({
        allPositionsSum: getPositionsTotal(sources.positions, sources.yields),
        excludesHidden: hasHiddenPositions(sources.positions),
      }))
    ),
  });
};
