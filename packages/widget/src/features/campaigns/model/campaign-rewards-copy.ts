import type BigNumber from "bignumber.js";
import { Predicate } from "effect";
import type { TFunction } from "i18next";

import {
  type CampaignPayout,
  type CampaignQualificationState,
  getCampaignPayoutAmount,
  getCampaignQualificationState,
  type CampaignRewardsStage,
  getCampaignRewardsAmounts,
} from "../../../domain/earn/campaign-rewards.ts";
import { exactZero } from "../../../domain/finance/exact.ts";
import type { Token } from "../../../domain/token/token.ts";
import {
  formatRequiredTokenAmount,
  formatTokenAmountWithSymbol,
} from "../../../shared/lib/number-format.ts";
import { formatCampaignDate } from "./campaign-copy.ts";
import type {
  PositionCampaignRow,
  ReadyCampaignRewardsView,
} from "./campaign-rewards-view.ts";

type RewardsMetric = {
  readonly id: "earned" | "paid" | "pending";
  readonly label: string;
  readonly value: string;
  readonly caption?: string;
};

type RewardsNotice = {
  readonly id: string;
  readonly tone: "neutral" | "warning" | "info";
  readonly title?: string;
  readonly text: string;
};

const formatAmount = (amount: BigNumber, token: Token, locale: string) =>
  formatTokenAmountWithSymbol({ amount, token }, locale);

/** Whether the campaign counts nothing that earns: too little, or an excluded wallet. */
const isBlocked = (state: CampaignQualificationState) => {
  switch (state._tag) {
    case "NotEligible":
    case "BelowCampaignMinimum":
    case "DepositPending":
    case "NothingHeld":
      return true;
    case "Earning":
    case "OverCap":
    case "Unknown":
      return false;
  }
};

export type CampaignRowBadgeTone = "accent" | "warning" | "neutral";

/**
 * The row's badge follows the campaign the yield runs now; without one, where
 * the wallet's rewards stand, so an ended campaign reads neutral.
 */
const getRowBadgeTone = (row: PositionCampaignRow): CampaignRowBadgeTone => {
  if (row.lifecycle === "paused") return "warning";
  if (row.lifecycle) return "accent";
  switch (row.rewards?.stage) {
    case "paused":
      return "warning";
    case "earning":
      return "accent";
    default:
      return "neutral";
  }
};

/**
 * A campaign position's row: its badge, and what the wallet earned there,
 * or why it doesn't earn when it earned nothing. The badge stays while the
 * rewards load or fail.
 */
export const getCampaignRowModel = (
  row: PositionCampaignRow,
  yieldToken: Token,
  t: TFunction,
  locale: string
) => {
  const rewards = row.rewards?.rewards ?? null;
  // The row names no amounts, so it needs neither the minimum nor the balance.
  const state = rewards
    ? getCampaignQualificationState(rewards, null, exactZero())
    : null;
  const amounts = rewards
    ? getCampaignRewardsAmounts(rewards, yieldToken)
    : null;
  const notEarning =
    state !== null && isBlocked(state) && amounts?.earned.isZero() === true;

  const getLine = () => {
    if (!amounts || !state) return null;
    if (!notEarning) {
      return {
        label: t("campaign.rewards.earned_line"),
        value: formatAmount(amounts.earned, amounts.token, locale),
      };
    }
    return {
      label: t("campaign.rewards.title"),
      value:
        state._tag === "NotEligible"
          ? t("campaign.rewards.row_not_earning")
          : t("campaign.rewards.row_below_minimum"),
    };
  };

  return { badgeTone: getRowBadgeTone(row), line: getLine() };
};

const getUnpaidMetric = (
  stage: CampaignRewardsStage,
  unpaid: string,
  t: TFunction
): RewardsMetric => {
  switch (stage) {
    case "paused":
      return {
        id: "pending",
        label: t("campaign.rewards.pending"),
        value: unpaid,
        caption: t("campaign.rewards.paused_caption"),
      };
    case "final_payout_pending":
      return {
        id: "pending",
        label: t("campaign.rewards.final_payout"),
        value: unpaid,
      };
    case "earning":
    case "paid_out":
      return {
        id: "pending",
        label: t("campaign.rewards.pending"),
        value: unpaid,
      };
  }
};

const getQualificationNotice = (
  state: CampaignQualificationState,
  yieldToken: Token,
  t: TFunction,
  locale: string
): RewardsNotice | null => {
  switch (state._tag) {
    case "NotEligible":
      return {
        id: "not-eligible",
        tone: "neutral",
        title: t("campaign.rewards.notice.not_eligible_title"),
        text: t("campaign.rewards.notice.not_eligible"),
      };
    case "BelowCampaignMinimum": {
      const { minimum, shortfall } = state;
      return {
        id: "below-minimum",
        tone: "warning",
        title: t("campaign.rewards.notice.below_minimum_title"),
        text:
          minimum && shortfall
            ? t("campaign.rewards.notice.below_minimum", {
                shortfall: `${formatRequiredTokenAmount(shortfall, locale)} ${yieldToken.symbol}`,
                minimum: `${formatRequiredTokenAmount(minimum, locale)} ${yieldToken.symbol}`,
              })
            : t("campaign.rewards.notice.below_minimum_unknown"),
      };
    }
    case "DepositPending":
      return {
        id: "deposit-pending",
        tone: "info",
        title: t("campaign.rewards.notice.below_minimum_title"),
        text: t("campaign.rewards.notice.deposit_pending"),
      };
    case "NothingHeld":
      return {
        id: "nothing-held",
        tone: "neutral",
        title: t("campaign.rewards.notice.below_minimum_title"),
        text: t("campaign.rewards.notice.nothing_held"),
      };
    case "OverCap":
      return {
        id: "over-cap",
        tone: "info",
        text: t("campaign.rewards.notice.over_cap", {
          cap: formatAmount(state.cap, yieldToken, locale),
          rest: formatAmount(state.uncapped, yieldToken, locale),
        }),
      };
    case "Earning":
    case "Unknown":
      return null;
  }
};

const getStageNotice = (
  stage: CampaignRewardsStage,
  t: TFunction
): RewardsNotice | null => {
  switch (stage) {
    case "paused":
      return {
        id: "paused",
        tone: "warning",
        text: t("campaign.rewards.notice.paused"),
      };
    case "final_payout_pending":
      return {
        id: "final-payout",
        tone: "neutral",
        text: t("campaign.rewards.notice.final_payout"),
      };
    case "paid_out":
      return {
        id: "paid-out",
        tone: "neutral",
        text: t("campaign.rewards.notice.paid_out"),
      };
    case "earning":
      return null;
  }
};

/**
 * What a position's Campaign rewards section says: the totals over the whole
 * campaign, why the wallet does or doesn't earn, and where the campaign
 * stands. A wallet that earned nothing and can't earn shows its notice
 * without empty totals.
 */
export const getCampaignRewardsSectionModel = (
  view: ReadyCampaignRewardsView,
  yieldToken: Token,
  t: TFunction,
  locale: string
) => {
  const { rewards } = view;
  const amounts = getCampaignRewardsAmounts(rewards, yieldToken);
  const state = getCampaignQualificationState(
    rewards,
    view.campaign?.qualificationConfig?.threshold ?? null,
    view.liveBalance
  );
  // What a deposit would earn says nothing once the campaign stops earning.
  const showsQualification =
    view.stage === "earning" || state._tag === "NotEligible";
  const showsTotals = !(isBlocked(state) && amounts.earned.isZero());
  const paidIntoPosition =
    rewards.rewardMode === "compound" &&
    rewards.inputTokenTotals?.paid.isGreaterThan(0)
      ? rewards.inputTokenTotals.paid
      : null;
  const metrics: ReadonlyArray<RewardsMetric> = [
    {
      id: "earned",
      label: t("campaign.rewards.total_earned"),
      value: formatAmount(amounts.earned, amounts.token, locale),
    },
    {
      id: "paid",
      label: t("campaign.rewards.paid_out"),
      value: formatAmount(amounts.paid, amounts.token, locale),
    },
    getUnpaidMetric(
      view.stage,
      formatAmount(amounts.unpaid, amounts.token, locale),
      t
    ),
  ];

  return {
    metrics: showsTotals ? metrics : [],
    notices: [
      showsQualification
        ? getQualificationNotice(state, yieldToken, t, locale)
        : null,
      getStageNotice(view.stage, t),
    ].filter(Predicate.isNotNull),
    compoundNote: paidIntoPosition
      ? t("campaign.rewards.compound_payouts", {
          symbol: rewards.rewardToken.symbol,
          amount: formatAmount(paidIntoPosition, yieldToken, locale),
        })
      : null,
  };
};

/** One payout row: its date, or "Pending", its amount, and its reward-token amount. */
export const getCampaignPayoutRow = (
  payout: CampaignPayout,
  view: ReadyCampaignRewardsView,
  yieldToken: Token,
  t: TFunction,
  locale: string
) => {
  const { rewards } = view;
  const shown = getCampaignPayoutAmount(payout, rewards, yieldToken);
  const shownInYieldToken = shown.token !== rewards.rewardToken;

  return {
    label:
      payout.status === "pending" || !payout.paidAt
        ? t("campaign.rewards.payouts.pending")
        : formatCampaignDate(payout.paidAt, view.timeZone, locale),
    value: `+${formatAmount(shown.amount, shown.token, locale)}`,
    ...(shownInYieldToken
      ? { caption: formatAmount(payout.amount, rewards.rewardToken, locale) }
      : {}),
  };
};
