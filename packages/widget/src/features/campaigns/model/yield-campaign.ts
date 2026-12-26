import { DateTime } from "effect";

import {
  getDisplayedCampaign,
  type YieldCampaign,
} from "../../../domain/earn/campaign.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import type { YieldCampaignView } from "./yield-campaign-view.ts";

/**
 * The campaign a yield shows at `now`, upcoming and paused ones included,
 * from the project's campaigns by yield; null without one, or before the
 * presentation clock first ticks. Dates read in the device's time zone.
 */
export const yieldCampaignView = (
  campaignsByYield: ReadonlyMap<YieldId, ReadonlyArray<YieldCampaign>>,
  yieldId: YieldId,
  now: DateTime.Utc | null
): YieldCampaignView | null => {
  if (now === null) return null;
  const displayed = getDisplayedCampaign(
    campaignsByYield.get(yieldId) ?? [],
    now
  );
  return displayed
    ? { ...displayed, now, timeZone: DateTime.zoneMakeLocal() }
    : null;
};
