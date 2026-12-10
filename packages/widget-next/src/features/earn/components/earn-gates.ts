import type { DateTime } from "effect";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  getLiveCampaignBalance,
  getWalletCampaignStanding,
  type WalletCampaignRewardsPage,
  type WalletCampaignStanding,
} from "../../../domain/earn/campaign-rewards.ts";
import type { YieldCampaign } from "../../../domain/earn/campaign.ts";
import type { RevealedBalances } from "../../../domain/earn/confidential-balance.ts";
import type { EarnPositionsResponse } from "../../../domain/earn/responses.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { exactZero } from "../../../domain/finance/exact.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import { tokenString } from "../../../domain/token/token.ts";
import type {
  ApiInputReadError,
  ApiReadError,
} from "../../../queries/conventions.ts";
import { yieldCampaignView } from "../../campaigns/index.ts";
import type { YieldKycGate } from "../../yield-summary/index.ts";
import type { EarnEntryGates } from "../model/earn-page.ts";

type Read<A> =
  | AsyncResult.AsyncResult<A, ApiReadError | ApiInputReadError>
  | undefined;

/** Whether the KYC status of `yieldDto` is read for a connected wallet. */
export const kycRequired = (
  yieldDto: EarnYieldWithProvider | null,
  connected: boolean
) => connected && yieldDto?.mechanics.requirements?.kycRequired === true;

/**
 * What the connected wallet holds toward the Campaign a yield shows: the
 * higher of its Qualifying Balance, from the wallet's rewards, and its live
 * balance in the yield, which a recent deposit reaches first. Without a
 * wallet it holds nothing; while the rewards load or after they failed, it
 * is unknown.
 */
const earnCampaignStanding = ({
  campaign,
  connected,
  positions,
  rewards,
  yieldDto,
}: {
  readonly campaign: YieldCampaign | null;
  readonly connected: boolean;
  readonly positions: Read<typeof EarnPositionsResponse.Type>;
  readonly rewards: Read<typeof WalletCampaignRewardsPage.Type>;
  readonly yieldDto: EarnYieldWithProvider;
}): WalletCampaignStanding => {
  if (!campaign || !connected) return { _tag: "Counted", held: exactZero() };
  const page = rewards
    ? AsyncResult.value(rewards).pipe(Option.getOrNull)
    : null;
  if (page === null) return { _tag: "Unknown" };
  // Positions that load or fail count nothing live; the rewards still do.
  const balances =
    (positions
      ? AsyncResult.value(positions).pipe(Option.getOrNull)
      : null
    )?.items.find((position) => position.yieldId === yieldDto.id)?.balances ??
    [];
  return getWalletCampaignStanding({
    liveBalance: getLiveCampaignBalance(balances, tokenString(yieldDto.token)),
    rewards: page.items.find((item) => item.campaignId === campaign.id) ?? null,
  });
};

/** The Earn entry's gates from the page's reads; see `EarnEntryGates`. */
export const earnEntryGates = ({
  campaignsByYield,
  connected,
  kyc,
  now,
  positions,
  revealed,
  rewards,
  yieldDto,
}: {
  readonly campaignsByYield: ReadonlyMap<YieldId, ReadonlyArray<YieldCampaign>>;
  readonly connected: boolean;
  readonly kyc: YieldKycGate;
  readonly now: DateTime.Utc | null;
  readonly positions: Read<typeof EarnPositionsResponse.Type>;
  readonly revealed: RevealedBalances | null;
  readonly rewards: Read<typeof WalletCampaignRewardsPage.Type>;
  readonly yieldDto: EarnYieldWithProvider | null;
}): EarnEntryGates => {
  const campaign = yieldDto
    ? yieldCampaignView(campaignsByYield, yieldDto.id, now)
    : null;
  return {
    campaign,
    campaignStanding: yieldDto
      ? earnCampaignStanding({
          campaign: campaign?.campaign ?? null,
          connected,
          positions,
          rewards,
          yieldDto,
        })
      : { _tag: "Unknown" },
    kyc: { blocking: kyc.blocking, loading: kyc.loading },
    revealed,
  };
};
