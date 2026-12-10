import type { DateTime } from "effect";

import {
  type CampaignRewardsStage,
  getCampaignRewardsStage,
  getYieldCampaignRewards,
  type WalletCampaignRewards,
} from "../../../domain/earn/campaign-rewards.ts";
import type { YieldCampaign } from "../../../domain/earn/campaign.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import type { PositionCampaignRow } from "./campaign-rewards-view.ts";
import type { YieldCampaignView } from "./yield-campaign-view.ts";

/** The wallet's rewards in a yield's Campaign, and where they stand. */
export type YieldCampaignRewards = Readonly<{
  /** The campaign as the catalogue lists it, while it runs or is paused. */
  campaign: YieldCampaign | null;
  rewards: WalletCampaignRewards;
  stage: CampaignRewardsStage;
}>;

/**
 * The wallet's rewards in a yield's Campaign, from the one rewards read
 * every position shares, with where they stand and the catalogue campaign
 * they belong to, when the catalogue lists it; null without rewards there,
 * or before the presentation clock first ticks.
 */
export const yieldCampaignRewards = ({
  campaignsByYield,
  items,
  now,
  yieldId,
}: {
  readonly campaignsByYield: ReadonlyMap<YieldId, ReadonlyArray<YieldCampaign>>;
  /** The wallet's rewards, once loaded. */
  readonly items: ReadonlyArray<WalletCampaignRewards> | null;
  readonly now: DateTime.Utc | null;
  readonly yieldId: YieldId;
}): YieldCampaignRewards | null => {
  const rewards = items ? getYieldCampaignRewards(items, yieldId) : null;
  if (!rewards || now === null) return null;
  const campaign =
    campaignsByYield
      .get(yieldId)
      ?.find(({ id }) => id === rewards.campaignId) ?? null;
  return {
    campaign,
    rewards,
    stage: getCampaignRewardsStage(rewards, {
      endTime: campaign?.endTime ?? null,
      now,
    }),
  };
};

/**
 * A yield's Campaign on the wallet's positions row: the wallet's rewards
 * there, and the campaign the yield runs. While the rewards load or fail, a
 * running campaign still shows; null with neither.
 */
export const positionCampaignRow = (
  rewarded: YieldCampaignRewards | null,
  shown: YieldCampaignView | null
): PositionCampaignRow | null =>
  rewarded || shown
    ? {
        lifecycle: shown?.lifecycle ?? null,
        rewards: rewarded
          ? { rewards: rewarded.rewards, stage: rewarded.stage }
          : null,
      }
    : null;
