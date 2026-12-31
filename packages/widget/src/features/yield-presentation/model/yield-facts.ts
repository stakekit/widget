import type { DateTime } from "effect";
import type { TFunction } from "i18next";

import { isConfidentialYield } from "../../../domain/earn/confidential.ts";
import type { SelectedValidators } from "../../../domain/earn/reward-rate.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getYieldRiskDisplay,
  isMakinaYield,
  type YieldRiskDisplay,
} from "../../../domain/earn/yield.ts";
import type { Token } from "../../../domain/token/token.ts";
import { formatNetworkName } from "../../../shared/lib/formatters.ts";
import {
  formatRoundedPercent,
  formatTokenAmountWithSymbol,
} from "../../../shared/lib/number-format.ts";
import {
  formatDailyBatch,
  formatNextBatchLabel,
  formatNextBatchTiming,
} from "./next-batch.ts";
import { getYieldRiskSourceLabel } from "./risk-rating.ts";
import {
  formatMeaningfulCompactUsd,
  formatMinStake,
  formatMinStakeLabel,
  formatPricePerShare,
  formatProviderWebsite,
  formatProviderWebsiteHref,
  formatRequirementStatus,
  formatRewardClaiming,
  formatRewardTokenLabel,
} from "./yield-details-formatters.ts";
import { getYieldFigures } from "./yield-figures.ts";
import { getYieldTypeLabels } from "./yield-type-labels.ts";

export type YieldFactId =
  | "reward-rate"
  | "reward-token"
  | "price-per-share"
  | "capacity"
  | "risk"
  | "min-stake"
  | "cooldown"
  | "warmup"
  | "lockup"
  | "withdrawal"
  | "tvl"
  | "deposit-fee"
  | "withdrawal-fee"
  | "management-fee"
  | "performance-fee"
  | "status"
  | "average-position"
  | "type"
  | "reward-schedule"
  | "reward-claiming"
  | "website";

export type YieldFactValue =
  | string
  | Readonly<{
      readonly _tag: "Risk";
      readonly risk: YieldRiskDisplay;
    }>
  | Readonly<{
      readonly _tag: "Link";
      readonly href: string;
      readonly label: string;
    }>;

/** One thing true of a yield, whoever holds it. */
export type YieldFact = Readonly<{
  readonly id: YieldFactId;
  readonly label: string;
  /** A line under the value where the fact stands as a figure on its own. */
  readonly subValue?: string;
  /** A line under the value wherever the fact is listed. */
  readonly caption?: string;
  readonly value: YieldFactValue;
  /** The token the value names, whose logo leads it. */
  readonly token?: Token;
  /** Explains the fact, behind an info button beside its value. */
  readonly info?: Readonly<{
    /** Names the info button, such as "About Deposit fee". */
    readonly label: string;
    readonly text: string;
  }>;
  /**
   * Whether the fact says more than the default, such as a minimum or a
   * cooldown that is not zero; a page leading with a few figures picks these.
   */
  readonly notable: boolean;
}>;

/** A contract of the yield the user can copy. */
export type YieldContract = Readonly<{
  readonly address: string;
  readonly label: string;
}>;

/**
 * The yield's facts, in the order its pages list them: the Earn pane and a
 * position's page both read them here. The rate is the selected validators'
 * when any are selected. With presentation time, a batched vault's cooldown
 * reads as its next batch.
 */
export const getYieldFacts = ({
  locale,
  now = null,
  selectedValidators = null,
  t,
  yieldDto,
}: {
  readonly locale: string;
  readonly now?: DateTime.Utc | null;
  readonly selectedValidators?: SelectedValidators | null;
  readonly t: TFunction;
  readonly yieldDto: EarnYieldWithProvider;
}): YieldFact[] => {
  const figures = getYieldFigures({ locale, selectedValidators, t, yieldDto });
  const risk = getYieldRiskDisplay(yieldDto);
  const minStake = formatMinStake(yieldDto, t, locale);
  const pricePerShare = formatPricePerShare(yieldDto, locale);
  const lockup = formatYieldWait(yieldDto.mechanics.lockupPeriod?.seconds, t);
  const cooldown = getWithdrawalTiming({ now, t, yieldDto });
  const averagePosition = formatMeaningfulCompactUsd(
    yieldDto.statistics?.averagePositionSizeUsd,
    locale
  );
  const website = yieldDto.provider?.website;
  const rewardSchedule = t(
    `earn_details.reward_schedules.${yieldDto.mechanics.rewardSchedule}`
  );

  const facts: Array<YieldFact | null> = [
    figures.rate && {
      id: "reward-rate",
      label: figures.rate.label,
      notable: true,
      value: figures.rate.value,
    },
    {
      id: "reward-token",
      label: t("earn_details.reward_token"),
      notable: false,
      token: yieldDto.outputToken ?? yieldDto.token,
      value: formatRewardTokenLabel(yieldDto, t),
    },
    pricePerShare
      ? {
          id: "price-per-share",
          label: t("earn_details.price_per_share"),
          notable: false,
          value: pricePerShare,
        }
      : null,
    getCapacityFact({ locale, t, yieldDto }),
    risk
      ? {
          id: "risk",
          label: t("earn_details.risk"),
          notable: true,
          subValue: getYieldRiskSourceLabel(risk.source, t).toUpperCase(),
          value: { _tag: "Risk", risk },
        }
      : null,
    minStake
      ? {
          id: "min-stake",
          label: formatMinStakeLabel(yieldDto, t),
          notable: minStake.kpiPrimaryEligible,
          value: minStake.value,
        }
      : null,
    cooldown
      ? {
          id: "cooldown",
          label: t("earn_details.cooldown"),
          notable: cooldown.kind !== "none",
          value: cooldown.value,
        }
      : null,
    getWarmupFact({ t, yieldDto }),
    lockup
      ? {
          id: "lockup",
          label: t("earn_details.lockup"),
          notable: true,
          value: lockup,
        }
      : null,
    {
      id: "withdrawal",
      label: t("earn_details.withdrawal"),
      notable: true,
      value: yieldDto.status.exit
        ? t("earn_details.available")
        : t("earn_details.unavailable"),
    },
    figures.tvl && {
      id: "tvl",
      label: t("earn_details.tvl"),
      notable: true,
      ...(figures.tvl.token === null ? {} : { subValue: figures.tvl.token }),
      value: figures.tvl.usd,
    },
    ...getFeeFacts({ locale, t, yieldDto }),
    {
      id: "status",
      label: t("earn_details.status"),
      notable: true,
      subValue:
        yieldDto.provider?.name ??
        formatNetworkName(yieldDto.network).toUpperCase(),
      value: formatRequirementStatus(yieldDto, t),
    },
    averagePosition
      ? {
          id: "average-position",
          label: t("earn_details.average_position"),
          notable: true,
          value: averagePosition,
        }
      : null,
    {
      id: "type",
      label: t("earn_details.type"),
      notable: false,
      value: getYieldTypeLabels(yieldDto, t).title,
    },
    {
      id: "reward-schedule",
      label: t("earn_details.reward_schedule"),
      notable: false,
      value: rewardSchedule.charAt(0).toUpperCase() + rewardSchedule.slice(1),
    },
    {
      id: "reward-claiming",
      label: t("earn_details.reward_claiming"),
      notable: false,
      value: formatRewardClaiming(yieldDto, t),
    },
    website
      ? {
          id: "website",
          label: t("details.validators_website"),
          notable: false,
          value: {
            _tag: "Link",
            href: formatProviderWebsiteHref(website),
            label: formatProviderWebsite(website),
          },
        }
      : null,
  ];

  return facts.filter((fact): fact is YieldFact => !!fact);
};

/** Capacity amounts are in the yield's token, as the API reports them. */
const getCapacityFact = ({
  locale,
  t,
  yieldDto,
}: {
  readonly locale: string;
  readonly t: TFunction;
  readonly yieldDto: EarnYieldWithProvider;
}): YieldFact | null => {
  const capacity = yieldDto.state?.capacityState;
  if (!isMakinaYield(yieldDto) || !capacity) return null;
  const amount = (value: typeof capacity.current) =>
    formatTokenAmountWithSymbol(
      { amount: value, token: yieldDto.token },
      locale
    );
  const used = t("earn_details.capacity_used", {
    amount: amount(capacity.current),
  });
  const fact = {
    id: "capacity",
    label: t("earn_details.capacity"),
    notable: false,
  } as const;
  if (capacity.max === null && capacity.remaining === null) {
    return {
      ...fact,
      value: t("earn_details.capacity_unlimited"),
      caption: used,
    };
  }
  const remaining = capacity.remaining;
  const getAvailability = (): string | undefined => {
    if (remaining == null) return undefined;
    return remaining.isZero()
      ? t("earn_details.capacity_full")
      : t("earn_details.capacity_remaining", {
          amount: amount(remaining),
        });
  };
  const availability = getAvailability();
  if (capacity.max != null) {
    return {
      ...fact,
      value: `${amount(capacity.current)} / ${amount(capacity.max)}`,
      ...(availability === undefined ? {} : { caption: availability }),
    };
  }
  return {
    ...fact,
    value: availability ?? t("earn_details.capacity_unknown"),
    caption: used,
  };
};

/** Each fee type, and the basis its percent reads on. */
const feeBases = {
  deposit: null,
  withdrawal: null,
  management: "earn_details.fee_per_year",
  performance: "earn_details.fee_of_earnings",
} as const;

const feeTypes = [
  "deposit",
  "withdrawal",
  "management",
  "performance",
] as const;

/**
 * One fact per fee the yield charges, each on its own basis: deposit and
 * withdrawal fees of the amount moved, the management fee yearly, the
 * performance fee of earnings. Labels and explanations match the Review's.
 */
const getFeeFacts = ({
  locale,
  t,
  yieldDto,
}: {
  readonly locale: string;
  readonly t: TFunction;
  readonly yieldDto: EarnYieldWithProvider;
}): YieldFact[] =>
  feeTypes.flatMap((type): YieldFact[] => {
    const percentage = yieldDto.mechanics.fee?.[type];
    if (percentage == null || !percentage.isGreaterThan(0)) return [];
    const fee = formatRoundedPercent(percentage.dividedBy(100), locale);
    const basis = feeBases[type];
    const label = t(`review.${type}_fee`);

    return [
      {
        id: `${type}-fee`,
        info: {
          label: t("review.fee_info", { fee: label }),
          text: t(`review.${type}_fee_explanation`),
        },
        label,
        notable: true,
        value: basis === null ? fee : t(basis, { fee }),
      },
    ];
  });

const hourSeconds = 3600;
const daySeconds = 24 * hourSeconds;

/**
 * A wait in days from 48 hours, in hours from one hour, else in minutes,
 * rounded up so it is never understated.
 */
export const formatYieldWait = (seconds: number | undefined, t: TFunction) => {
  if (!seconds || seconds < 0) return null;
  if (seconds >= 2 * daySeconds) {
    return t("position_details.duration.days", {
      count: Math.ceil(seconds / daySeconds),
    });
  }
  if (seconds >= hourSeconds) {
    return t("position_details.duration.hours", {
      count: Math.ceil(seconds / hourSeconds),
    });
  }
  return t("position_details.duration.minutes", {
    count: Math.ceil(seconds / 60),
  });
};

/**
 * When withdrawals pay out: a batched vault's next batch with presentation
 * time, else its daily batch, else the yield's cooldown. A confidential vault
 * states only its published next batch: its balances settle in the batch the
 * API assigns.
 */
export const getWithdrawalTiming = ({
  now,
  t,
  yieldDto,
}: {
  readonly now: DateTime.Utc | null;
  readonly t: TFunction;
  readonly yieldDto: EarnYieldWithProvider;
}) => {
  if (!yieldDto.status.exit) return null;
  const batch = { now, side: "redemption" as const, t, yieldDto };
  const next = formatNextBatchTiming(batch);
  if (next)
    return { kind: "batch", value: formatNextBatchLabel(next, t) } as const;
  if (isConfidentialYield(yieldDto)) return null;
  const daily = formatDailyBatch(batch);
  if (daily) return { kind: "batch", value: daily } as const;
  const seconds = yieldDto.mechanics.cooldownPeriod?.seconds;
  if (seconds === 0)
    return { kind: "none", value: t("earn_details.no_cooldown") } as const;
  const value = formatYieldWait(seconds, t);
  return value ? ({ kind: "duration", value } as const) : null;
};

const getWarmupFact = ({
  t,
  yieldDto,
}: {
  readonly t: TFunction;
  readonly yieldDto: EarnYieldWithProvider;
}): YieldFact | null => {
  if (isConfidentialYield(yieldDto)) return null;
  const value =
    formatDailyBatch({ side: "subscription", t, yieldDto }) ??
    formatYieldWait(yieldDto.mechanics.warmupPeriod?.seconds, t);

  return value
    ? {
        id: "warmup",
        label: t("earn_details.warmup"),
        notable: true,
        value,
      }
    : null;
};

/** The yield's vault and asset contracts. */
export const getYieldContracts = (
  yieldDto: EarnYieldWithProvider,
  t: TFunction
): YieldContract[] => [
  ...(yieldDto.outputToken?.address
    ? [
        {
          label: t("earn_details.vault"),
          address: yieldDto.outputToken.address,
        },
      ]
    : []),
  ...(yieldDto.token.address
    ? [
        {
          label: t("earn_details.asset", {
            symbol: yieldDto.token.symbol,
          }),
          address: yieldDto.token.address,
        },
      ]
    : []),
];
