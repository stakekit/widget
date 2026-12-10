import type { EarnBalance } from "../../../domain/earn/balance.ts";
import {
  getLiveCampaignBalance,
  getWalletCampaignStanding,
  type WalletCampaignRewards,
  type WalletCampaignStanding,
} from "../../../domain/earn/campaign-rewards.ts";
import type { YieldCampaign } from "../../../domain/earn/campaign.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { exactZero } from "../../../domain/finance/exact.ts";
import { tokenString } from "../../../domain/token/token.ts";
import type { EnterReviewIntake } from "../../../domain/yield-flow/enter-review-intake.ts";

/**
 * What the connected wallet holds toward the Campaign the position's yield
 * shows, as entering it further counts: the higher of its Qualifying
 * Balance, from the wallet's rewards, and its live balance in the yield
 * (every balance of the yield, not only the position's). Without a
 * campaign or a wallet it holds nothing; while the rewards load or after
 * they failed (`rewards: null`), it is unknown.
 */
export const positionCampaignStanding = ({
  campaign,
  connected,
  rewards,
  yieldBalances,
  yieldDto,
}: Readonly<{
  campaign: YieldCampaign | null;
  connected: boolean;
  /** The wallet's campaign rewards; null until they loaded. */
  rewards: ReadonlyArray<WalletCampaignRewards> | null;
  /** The wallet's balances in the yield; none while they load. */
  yieldBalances: ReadonlyArray<EarnBalance>;
  yieldDto: EarnYieldWithProvider;
}>): WalletCampaignStanding => {
  if (campaign === null || !connected) {
    return { _tag: "Counted", held: exactZero() };
  }
  if (rewards === null) return { _tag: "Unknown" };
  return getWalletCampaignStanding({
    liveBalance: getLiveCampaignBalance(
      yieldBalances,
      tokenString(yieldDto.token)
    ),
    rewards: rewards.find((item) => item.campaignId === campaign.id) ?? null,
  });
};

/** The standing as Review's intake carries it, its amount a decimal string. */
export const intakeCampaignStanding = (
  standing: WalletCampaignStanding
): EnterReviewIntake["campaignStanding"] =>
  standing._tag === "Counted"
    ? { _tag: "Counted", held: standing.held.toString(10) }
    : standing;
