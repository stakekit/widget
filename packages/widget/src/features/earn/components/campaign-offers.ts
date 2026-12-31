import type { DateTime } from "effect";
import { AsyncResult } from "effect/reactivity";

import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { ApiReadError } from "../../../queries/conventions.ts";
import {
  earningCampaigns,
  liveCampaignRate,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import {
  enrichedYieldOpportunity,
  YieldOpportunity,
} from "../../../queries/yield-opportunity/yield-opportunity.ts";
import { firstCampaignOffer } from "../model/campaign-offer.ts";
import type { EarnQueryResults } from "./earn-reads.ts";

type OfferReads = Pick<
  EarnQueryResults,
  "campaigns" | "providers" | "categoryCatalogs" | "tokenCatalog"
>;
export type CampaignOfferQueries = Readonly<{
  offerYields: ReadonlyArray<
    Readonly<{
      result: AsyncResult.AsyncResult<
        typeof YieldOpportunity.success.Type,
        ApiReadError
      >;
    }>
  >;
}>;

type Subject = Readonly<{
  selectedYield: EarnYieldWithProvider | null;
  now: DateTime.Utc | null;
  categoryGrouping: boolean;
}>;

/** The catalog decides what can be selected, the campaign list which offer wins. */
export const campaignOffers = <
  Current extends {
    readonly queries: Partial<OfferReads & CampaignOfferQueries>;
  },
>(
  subject: (current: Current) => Subject
) => {
  const candidates = (current: Current) => {
    const { selectedYield, now, categoryGrouping } = subject(current);
    if (!selectedYield || !now) return null;
    const earning = earningCampaigns(
      current.queries.campaigns ?? AsyncResult.initial(true),
      now
    );
    return earning.size && !earning.has(selectedYield.id)
      ? { selectedYield, categoryGrouping, earning }
      : null;
  };
  return {
    queries: {
      offerYields: {
        queryMany: YieldOpportunity,
        args: (current: Current) => {
          const offer = candidates(current);
          return offer
            ? Array.from(offer.earning.keys(), (yieldId) => ({ yieldId }))
            : [];
        },
      },
    },
    resolve: (current: Current) => {
      const offer = candidates(current);
      if (!offer) return null;
      const { queries } = current;
      const { selectedYield, categoryGrouping, earning } = offer;
      const providers = queries.providers ?? AsyncResult.initial(true);
      const rate = liveCampaignRate(earning);
      return firstCampaignOffer({
        candidates: (queries.offerYields ?? []).map(({ result }) =>
          enrichedYieldOpportunity(result, providers, rate)
        ),
        categoryGrouping,
        catalogOf: (category) =>
          (categoryGrouping
            ? queries.categoryCatalogs?.find(
                (entry) => entry.args.category === category
              )?.result
            : queries.tokenCatalog) ?? AsyncResult.initial(true),
        selectedYield,
      });
    },
  };
};
