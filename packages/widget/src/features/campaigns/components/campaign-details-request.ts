import { Schema } from "effect";
import { Component } from "effect/ui";

import { YieldId } from "../../../domain/identity/identifiers.ts";

/**
 * The latest ask to show a yield's campaign details, numbered so asking
 * again shows them again; null before any ask.
 */
export const CampaignDetailsRequestShare = Schema.NullOr(
  Schema.Struct({ yieldId: YieldId, count: Schema.Number })
);
export type CampaignDetailsRequest = typeof CampaignDetailsRequestShare.Type;

/** A campaign strip asked to bring up its yield's Campaign section. */
export const RequestedCampaignDetails = Schema.TaggedStruct(
  "RequestedCampaignDetails",
  { yieldId: YieldId }
);

/**
 * The shared key of the campaign-details request (spec §4), owned by the
 * shell above the routes: a strip asks through it, and the yield's Campaign
 * section opens and comes into view, wherever the Layout places the two.
 */
export const CampaignDetailsRequestKey = Component.sharedKey({
  name: "CampaignDetailsRequest",
  schema: CampaignDetailsRequestShare,
  message: Schema.Union([RequestedCampaignDetails]),
  receives: ["RequestedCampaignDetails"],
});

/** The request after another ask for `yieldId`'s details. */
export const nextCampaignDetailsRequest = (
  previous: CampaignDetailsRequest,
  yieldId: YieldId
): CampaignDetailsRequest => ({
  yieldId,
  count: (previous?.count ?? 0) + 1,
});
