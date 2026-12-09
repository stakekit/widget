import type { Html } from "effect/ui/html";

import { walletScopeOwnerArgs } from "../../../queries/conventions.ts";
import { CampaignRewardsSection } from "../../campaigns/views.ts";
import type { WalletShare } from "../../wallet/index.ts";
import {
  type PositionDetailsSources,
  walletScope,
} from "./position-details-source.ts";

/**
 * The position's rewards in its yield's Campaign, between its sources and
 * its Details, once the yield and the wallet are known.
 */
export const PositionCampaignRewards = <M>(
  h: Html.H<M>,
  {
    sources,
    wallet,
  }: Readonly<{ sources: PositionDetailsSources; wallet: WalletShare }>
) => {
  const scope = walletScope(wallet);
  const { integration } = sources;
  return integration && scope
    ? CampaignRewardsSection(h, {
        key: `campaign-rewards:${integration.id}`,
        props: { yieldDto: integration, owner: walletScopeOwnerArgs(scope) },
      })
    : null;
};
