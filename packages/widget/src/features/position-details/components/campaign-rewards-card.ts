import type { Html } from "effect/ui/html";

import { getLiveCampaignBalance } from "../../../domain/earn/campaign-rewards.ts";
import { tokenString } from "../../../domain/token/token.ts";
import { walletScopeOwnerArgs } from "../../../queries/conventions.ts";
import { heldEarnPositions } from "../../../queries/earn-positions/earn-positions.ts";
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
  const { integration, entryReads } = sources;
  if (!integration || !scope) return null;
  // The campaign counts the wallet's whole holding in the yield, not only the
  // balance this page shows.
  const held = heldEarnPositions(entryReads.positions).find(
    ({ yieldId }) => yieldId === integration.id
  );
  return CampaignRewardsSection(h, {
    key: `campaign-rewards:${integration.id}`,
    props: {
      yieldDto: integration,
      owner: walletScopeOwnerArgs(scope),
      liveBalance: getLiveCampaignBalance(
        held?.balances ?? [],
        tokenString(integration.token)
      ),
    },
  });
};
