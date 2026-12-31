import type BigNumber from "bignumber.js";
import { Option } from "effect";
import type { TFunction } from "i18next";

import type {
  ConfidentialHandle,
  YieldBalanceType,
} from "../../../domain/earn/balance.ts";
import { isCampaignRewardsBalance } from "../../../domain/earn/campaign-rewards.ts";
import { isCancellingBalance } from "../../../domain/earn/confidential-balance.ts";
import {
  hasEncryptedBalance,
  isEncryptedBalance,
} from "../../../domain/earn/confidential-vault.ts";
import {
  getPositionShares,
  type TokenAmount,
} from "../../../domain/earn/denomination.ts";
import type { PositionRate } from "../../../domain/earn/position-rate.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getExtendedYieldType,
  isDepositYieldType,
} from "../../../domain/earn/yield.ts";
import { exactDecimal } from "../../../domain/finance/exact.ts";
import type { YieldRewardsSummary } from "../../../domain/portfolio/models.ts";
import {
  getEarningPositionBalances,
  getPositionValueTotal,
  getTokenSumsUsd,
  groupPositionBalanceRows,
  type PositionBalanceRow,
  type PositionBalancesByType,
  sortBalancesByPriority,
} from "../../../domain/portfolio/positions.ts";
import type { Presentable } from "../../../shared/effect/async-result.ts";
import type { PresentationTime } from "../../../shared/effect/presentation-clock.ts";
import {
  formatRoundedPercent,
  formatTokenAmountWithSymbol,
  formatUsd,
} from "../../../shared/lib/number-format.ts";
import {
  formatRateTypeLabel,
  getEstimatedRewardsUsd,
  type YieldFactId,
} from "../../yield-presentation/index.ts";
import { formatPendingBalanceTiming } from "./pending-balance-timing.ts";
import { getPositionEarned, type PositionEarned } from "./position-earned.ts";

/** Under a cent a year a projection reads as "<$0.01" and says nothing. */
const MIN_PROJECTED_USD = 0.01;

type PositionSummaryRow = {
  id: "earned-week" | "earned-total" | "projected";
  label: string;
  /** The token amount under a USD value. */
  caption?: string;
  /** What an info button beside the label explains. */
  info?: { label: string; text: string };
  tone: "default" | "muted" | "success" | "danger";
  value: string;
};

/** What the position's summary card shows: its value, rate and rows. */
type PositionOverviewSummary = {
  /** The hero: the USD value when priced, else the token amount. */
  value: string;
  /**
   * The token amount under a USD hero, then "incl. rewards" when it counts
   * unclaimed rewards; under a token hero, that note alone.
   */
  subvalue?: string;
  /**
   * The reward rate beside the hero, such as "4.06% APY", or "Not earning"
   * for a position staked only with Non-earning Validators.
   */
  rate?: string;
  /** Set when the rate badge warns: the position is not earning. */
  rateTone?: "warning";
  /** What the wallet earned and is projected to earn, under the hero. */
  rows: PositionSummaryRow[];
};

type PositionOverviewBreakdownRow = {
  id: string;
  label: string;
  subValue?: string;
  /** An amount the user can collect now reads as a gain. */
  tone: "default" | "success";
  value: string;
};

type PositionOverviewDetailRow = {
  id: string;
  label: string;
  value: string;
};

export type PositionOverviewModel = {
  breakdownRows: PositionOverviewBreakdownRow[];
  detailRows: PositionOverviewDetailRow[];
  hasEarningBalances: boolean;
  /** The yield's facts the page already shows, left out of its facts section. */
  omittedYieldFacts: YieldFactId[];
  summary: PositionOverviewSummary;
};

type ProviderDetail = {
  address?: string | undefined;
  name?: string | undefined;
};

/**
 * A position's page below its header: the summary card's figures, and what
 * its Details disclosure lists of the position itself. The yield's facts
 * section after it leaves out the summary's reward rate, which the page
 * already shows.
 */
export const getPositionOverviewModel = ({
  cancellingHandles = new Set(),
  integrationData,
  locale,
  presentationTime = null,
  positionBalancesByType,
  rate,
  rewardsSummary,
  t,
}: {
  /** Handles of pending balances whose cancel is in flight. */
  cancellingHandles?: ReadonlySet<ConfidentialHandle>;
  integrationData: EarnYieldWithProvider;
  locale: string;
  /** Presentation time; pending balance timing is omitted without it. */
  presentationTime?: PresentationTime | null;
  positionBalancesByType: PositionBalancesByType;
  /** The rate the summary leads with and projects. */
  rate: PositionRate;
  /**
   * The wallet's tracked earnings as the page can present them; none when
   * untracked.
   */
  rewardsSummary?:
    | Presentable<Option.Option<YieldRewardsSummary>, unknown>
    | undefined;
  t: TFunction;
}): PositionOverviewModel => {
  const balances = getBalancesByPriority(positionBalancesByType);
  const earningBalances = getEarningPositionBalances(balances);
  const hasEarningBalances = earningBalances.length > 0;
  const balanceRows = groupPositionBalanceRows(balances, (balance) =>
    isCancellingBalance(balance, cancellingHandles)
  );
  // Shown only from a current success: while loading, and whenever the
  // latest attempt failed, even after an earlier success, the figure hides
  // rather than read a stale amount as current.
  const earned = getPositionEarned({
    locale,
    positionBalancesByType,
    rewardsSummary:
      rewardsSummary?._tag === "Ready" &&
      Option.isNone(rewardsSummary.refreshFailure)
        ? Option.getOrUndefined(rewardsSummary.value)
        : undefined,
  });
  const summary = getPositionSummary({
    balances,
    earned,
    earningBalances,
    locale,
    rate,
    t,
  });

  return {
    breakdownRows: getBreakdownRows({
      balanceRows,
      integrationData,
      locale,
      presentationTime,
      t,
    }),
    detailRows: getDetailRows({
      locale,
      positionBalancesByType,
      t,
    }),
    hasEarningBalances,
    // A position's page says where it stands through its actions, not
    // through the yield's status; the Earn tab keeps that fact.
    omittedYieldFacts: [
      "status",
      ...(hasEarningBalances && summary.rate === undefined
        ? []
        : (["reward-rate"] as const)),
    ],
    summary,
  };
};

/**
 * The summary card: the position's total, in USD when priced with its token
 * amount under it, its reward rate beside it, then what it earned over the
 * last 7 days and all time when tracked, and what it would earn a year at
 * its rate. The projection is left out under a cent a year, where it says
 * nothing, as for a dust or unpriced position.
 */
const getPositionSummary = ({
  balances,
  earned,
  earningBalances,
  locale,
  rate,
  t,
}: {
  balances: PricedBalances;
  earned: PositionEarned | null;
  /** The balances that earn the rate, which alone project rewards. */
  earningBalances: PricedBalances;
  locale: string;
  rate: PositionRate;
  t: TFunction;
}): PositionOverviewSummary => {
  // The same total Manage shows, in the primary Value Token when priced.
  const sums = getPositionValueTotal(balances).filter((sum) =>
    sum.amount.isGreaterThan(0)
  );
  const totalUsd = getTokenSumsUsd(sums);
  const tokenLine = sums
    .map((sum) => formatTokenAmountWithSymbol(sum, locale))
    .join(" · ");
  // Hidden balances count zero, so a fully hidden position reads as hidden.
  const hidden = sums.length === 0 && hasEncryptedBalance(balances);
  // The token line counts unclaimed rewards with the rest, and says so.
  const rewardsNote = balances.some(
    (balance) =>
      !balance.token.isPoints &&
      balance.amount.isGreaterThan(0) &&
      isRewardsBalance(balance)
  )
    ? t("position_details.includes_rewards")
    : undefined;
  const getHero = (): Pick<PositionOverviewSummary, "subvalue" | "value"> => {
    if (hidden) return { value: t("shared.confidential.hidden") };
    if (totalUsd.isGreaterThan(0)) {
      const subvalue = [tokenLine, rewardsNote]
        .filter((part) => !!part)
        .join(" · ");
      return {
        value: formatUsd(totalUsd, locale),
        ...(subvalue ? { subvalue } : {}),
      };
    }
    return {
      value: tokenLine || formatUsd(totalUsd, locale),
      ...(tokenLine && rewardsNote ? { subvalue: rewardsNote } : {}),
    };
  };

  const { headline } = rate;
  // The rate is only earned on earning balances; without any it is not shown.
  const hasEarningBalances = earningBalances.length > 0;
  const hasRate =
    hasEarningBalances && headline.rate.isFinite() && !headline.rate.isZero();
  const yearly = rate.earning
    ? getEstimatedRewardsUsd({
        amountUsd: getTokenSumsUsd(getPositionValueTotal(earningBalances)),
        estimatedRewards: { rewardRateAverage: headline.rate },
      })?.yearly
    : undefined;
  const rateLabel = rate.personalized
    ? t("position_details.personalized_apy")
    : formatRateTypeLabel(headline.rateType ?? "", t);
  const earnedRow = (
    id: "earned-week" | "earned-total",
    label: string,
    figure: PositionEarned["week"]
  ): PositionSummaryRow => ({
    id,
    label,
    ...(figure.caption === undefined ? {} : { caption: figure.caption }),
    tone: figure.tone,
    value: figure.value,
  });
  const rows: PositionSummaryRow[] = [
    ...(earned
      ? [
          earnedRow(
            "earned-week",
            t("position_details.earned_last_7d"),
            earned.week
          ),
          {
            ...earnedRow(
              "earned-total",
              t("position_details.earned_all_time"),
              earned.total
            ),
            info: {
              label: t("position_details.earned_info_label"),
              text: t("position_details.earned_info"),
            },
          },
        ]
      : []),
    ...(yearly?.isGreaterThanOrEqualTo(MIN_PROJECTED_USD)
      ? [
          {
            id: "projected" as const,
            label: t("position_details.projected_yearly"),
            tone: "muted" as const,
            value: t("position_details.projected_amount", {
              amount: formatUsd(yearly, locale),
            }),
          },
        ]
      : []),
  ];

  const getRate = (): Pick<PositionOverviewSummary, "rate" | "rateTone"> => {
    if (hasEarningBalances && !rate.earning) {
      return { rate: t("position_details.not_earning"), rateTone: "warning" };
    }
    if (!hasRate) return {};
    return {
      rate: t("position_details.rate_badge", {
        label: rateLabel,
        rate: formatRoundedPercent(headline.rate, locale),
      }),
    };
  };

  return { ...getHero(), ...getRate(), rows };
};

/**
 * The position's Shares, one per share token, valued by the balances
 * carrying them when all are priced.
 */
const formatShares = ({
  locale,
  positionBalancesByType,
  t,
}: {
  locale: string;
  positionBalancesByType: PositionBalancesByType;
  t: TFunction;
}) => {
  const shares = getPositionShares(
    getBalancesByPriority(positionBalancesByType)
  );
  if (!shares) return null;
  if (shares._tag === "Hidden") return t("shared.confidential.hidden");

  const amounts = shares.groups
    .map((group: TokenAmount) => formatTokenAmountWithSymbol(group, locale))
    .join(" · ");
  const usd = formatUsdSubValue(shares.amountUsd, locale);

  return usd ? `${amounts} (${usd})` : amounts;
};

/**
 * The position's balance rows, its rewards among them. A lone staked balance
 * beside the rewards is the summary's figure, so it is left out; a pending
 * one stays for its timing, and points, which the summary never counts,
 * always stay.
 */
const getBreakdownRows = ({
  balanceRows,
  integrationData,
  locale,
  presentationTime,
  t,
}: {
  balanceRows: ReadonlyArray<PositionBalanceRow>;
  integrationData: EarnYieldWithProvider;
  locale: string;
  presentationTime: PresentationTime | null;
  t: TFunction;
}): PositionOverviewBreakdownRow[] => {
  const deposit = isDepositYieldType(getExtendedYieldType(integrationData));
  const balancesBesideRewards = balanceRows.filter(
    (row) => !isRewardsBalance(row)
  );
  const [lone] = balancesBesideRewards;
  const omitted =
    balancesBesideRewards.length === 1 &&
    lone?.type === "active" &&
    !lone.token.isPoints
      ? lone
      : null;

  return balanceRows.flatMap((row, index) => {
    if (row === omitted) return [];
    const amountSubValue = row.token.isPoints
      ? t("shared.points")
      : formatUsdSubValue(row.amountUsd, locale);
    const batchTiming = formatPendingBalanceTiming({
      integrationData,
      locale,
      presentationTime,
      row,
      t,
    });
    const shares =
      row.shares && !isEncryptedBalance(row)
        ? formatTokenAmountWithSymbol(row.shares, locale)
        : null;
    const subValue = [shares, amountSubValue, batchTiming]
      .filter((part) => !!part)
      .join(" · ");
    const collectable =
      !isEncryptedBalance(row) &&
      (row.type === "claimable" || row.type === "withdrawable");
    const breakdownRow: PositionOverviewBreakdownRow = {
      id: `${row.type}-${row.token.symbol}-${index}`,
      label: isCampaignRewardsBalance(row)
        ? t("position_details.balance_type.campaign_rewards")
        : formatBalanceTypeLabel(row.type, deposit, t),
      ...(subValue ? { subValue } : {}),
      tone: collectable ? "success" : "default",
      value: isEncryptedBalance(row)
        ? t("shared.confidential.hidden")
        : formatTokenAmountWithSymbol(row, locale),
    };
    return [breakdownRow];
  });
};

/** Rewards: unclaimed ones, and a Campaign's unpaid ones. */
const isRewardsBalance = (
  balance: Parameters<typeof isCampaignRewardsBalance>[0]
) => balance.type === "claimable" || isCampaignRewardsBalance(balance);

/**
 * What the Details disclosure lists of the position itself: its Shares. What
 * it has earned is the summary's, so it is not repeated here. The yield's
 * facts follow it in their own section.
 */
const getDetailRows = ({
  locale,
  positionBalancesByType,
  t,
}: {
  locale: string;
  positionBalancesByType: PositionBalancesByType;
  t: TFunction;
}): PositionOverviewDetailRow[] => {
  const shares = formatShares({ locale, positionBalancesByType, t });

  return shares
    ? [
        {
          id: "shares",
          label: t("position_details.shares"),
          value: shares,
        },
      ]
    : [];
};

const getBalancesByPriority = (
  positionBalancesByType: PositionBalancesByType
) => sortBalancesByPriority([...positionBalancesByType.values()].flat());

/** A position's balances with their token prices, in display priority. */
type PricedBalances = ReturnType<typeof getBalancesByPriority>;

const formatBalanceTypeLabel = (
  type: YieldBalanceType,
  deposit: boolean,
  t: TFunction
) =>
  t(
    `position_details.balance_type.${type}`,
    deposit ? { context: "yearn_or_deposit" } : {}
  );

const formatUsdSubValue = (
  value: string | number | BigNumber | null | undefined,
  locale: string
) => {
  if (value == null) return undefined;

  const amount = exactDecimal(value);

  return amount.isGreaterThan(0) ? formatUsd(amount, locale) : undefined;
};

export const getPositionHeaderBadges = (
  integrationData: EarnYieldWithProvider,
  t: TFunction
) => {
  const yieldType = getExtendedYieldType(integrationData);
  const badges: { label: string; tone: "auto" | "default" }[] = [];

  if (yieldType === "native_staking") {
    badges.push({
      label: t("earn_details.native"),
      tone: "default",
    });
  }

  if (yieldType === "pooled_staking") {
    badges.push({
      label: t("earn_details.pooled"),
      tone: "default",
    });
  }

  if (integrationData.mechanics.rewardClaiming === "auto") {
    badges.push({
      label: t("earn_details.auto_compound"),
      tone: "auto",
    });
  }

  return badges;
};

/**
 * Who provides the position, as its header names it: its validator, else
 * the yield's provider.
 */
export const getPositionProviderName = ({
  integrationData,
  providersDetails,
}: {
  integrationData: EarnYieldWithProvider;
  providersDetails: ReadonlyArray<ProviderDetail>;
}) => {
  const [provider] = providersDetails;

  return (
    provider?.name ??
    provider?.address ??
    integrationData.provider?.name ??
    integrationData.providerId
  );
};
