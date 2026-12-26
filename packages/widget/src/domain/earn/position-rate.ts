import { exactZero } from "../finance/exact.ts";
import type { YieldCampaign } from "./campaign.ts";
import {
  getRateComposition,
  type RateComposition,
  type RatePart,
  type YieldRewardRate,
} from "./reward-rate.ts";
import { type EarnValidator, isNonEarningValidator } from "./validator.ts";

/** Where a position's rate comes from. */
export type PositionRateSources = {
  /** The rate the balances endpoint gives the wallet's position. */
  readonly balanceRewardRate: YieldRewardRate | null;
  /**
   * The Campaign the yield shows: not while Campaigns load, nor once it ends.
   * Asked only of a balance rate with a campaign part.
   */
  readonly getShownCampaign: () => YieldCampaign | null;
  /** The validators the position is staked with; null for a provider's. */
  readonly validators: ReadonlyArray<
    Pick<EarnValidator, "rewardRate" | "status">
  > | null;
  readonly yieldRewardRate: YieldRewardRate;
};

/**
 * The Position Reward Rate: the summary leads with `headline` and projects
 * it, and Details splits `composition`.
 */
export type PositionRate = {
  readonly headline: RatePart;
  /**
   * The campaign part is the wallet's own, exact under a per-wallet cap; not
   * the "up to" campaign part every wallet shares.
   */
  readonly personalized: boolean;
  /** Null when there is no campaign part the wallet earns to split out. */
  readonly composition: RateComposition | null;
  /**
   * False when the position is staked only with Non-earning Validators, so
   * it earns nothing whatever its rate.
   */
  readonly earning: boolean;
};

// The rate of a position staked with validators: the mean of those with
// rates, a Non-earning Validator counting as zero, in the rate type of the
// first one that has one.
const getValidatorsRate = (
  validators: PositionRateSources["validators"]
): RatePart | null => {
  const rated = (validators ?? []).flatMap((validator) => {
    const { rewardRate } = validator;
    if (isNonEarningValidator(validator)) {
      return [{ rate: exactZero(), rateType: rewardRate?.rateType }];
    }
    return rewardRate
      ? [{ rate: rewardRate.total, rateType: rewardRate.rateType }]
      : [];
  });
  if (rated.length === 0) return null;
  return {
    rate: rated
      .reduce((total, { rate }) => total.plus(rate), exactZero())
      .dividedBy(rated.length),
    rateType: rated.find(({ rateType }) => rateType !== undefined)?.rateType,
  };
};

/**
 * Nothing for a position staked only with Non-earning Validators. Else the
 * balance's rate when its campaign part is the wallet's own: only under the
 * shown Campaign's per-wallet cap, since without one every wallet that earns
 * it earns the same. Otherwise the validators' mean, which has no
 * composition and which the balance rate, built from the yield's, doesn't
 * know; else the balance's rate, which leaves out a campaign the wallet
 * doesn't earn; else the yield's rate.
 */
const resolvePositionRate = ({
  balanceRewardRate,
  getShownCampaign,
  validators,
  yieldRewardRate,
}: PositionRateSources): PositionRate => {
  const earning = !(
    validators?.length && validators.every(isNonEarningValidator)
  );
  const yieldRate = getRateComposition(yieldRewardRate, null);
  const validatorsRate = getValidatorsRate(validators);
  const validatorsHeadline = validatorsRate && {
    ...validatorsRate,
    rateType: validatorsRate.rateType ?? yieldRate.total.rateType,
  };
  // Every validator counts as zero, so the mean is zero.
  if (!earning && validatorsHeadline) {
    return {
      headline: validatorsHeadline,
      personalized: false,
      composition: null,
      earning,
    };
  }

  const balance = balanceRewardRate
    ? getRateComposition(balanceRewardRate, null)
    : null;
  if (
    balance?.campaign &&
    getShownCampaign()?.qualificationConfig?.maxIncentivizedTvlToken
  ) {
    return {
      headline: balance.total,
      personalized: true,
      composition: balance,
      earning,
    };
  }

  if (validatorsHeadline) {
    return {
      headline: validatorsHeadline,
      personalized: false,
      composition: null,
      earning,
    };
  }
  const rate = balance ?? yieldRate;
  return {
    headline: rate.total,
    personalized: false,
    composition: rate,
    earning,
  };
};

/** The rate a position leads with, wherever it shows. */
export const getPositionHeadlineRate = (sources: PositionRateSources) =>
  resolvePositionRate(sources).headline;

/**
 * The Position Reward Rate for its page. Details splits the wallet's own
 * rate, or the balance's or else the yield's when the wallet can earn its
 * campaign part ("up to" it); a validators' mean is not split.
 */
export const getPositionRate = ({
  canEarnCampaign,
  ...sources
}: PositionRateSources & {
  /**
   * False below the campaign's minimum or for an excluded wallet. Asked only
   * of a rate with a campaign part that isn't the wallet's own.
   */
  readonly canEarnCampaign: () => boolean;
}): PositionRate => {
  const rate = resolvePositionRate(sources);
  return rate.personalized || (rate.composition?.campaign && canEarnCampaign())
    ? rate
    : { ...rate, composition: null };
};
