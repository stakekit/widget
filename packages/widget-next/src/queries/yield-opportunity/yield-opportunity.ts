import { Effect, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import {
  EarnYield,
  type EarnYieldWithProvider,
} from "#legacy/domain/earn/yield-schema.ts";
import { YieldId } from "#legacy/domain/identity/identifiers.ts";
import { YieldResourceSource } from "#legacy/services/api/resource-sources.ts";

import { ApiReadError } from "../conventions.ts";
import {
  type LiveCampaignRate,
  type ProvidersById,
  withoutCampaignRate,
  withProvider,
  withProviderList,
} from "../yield-provider/yield-provider.ts";

/** One Yield, read on its own. */
export class YieldOpportunity extends Query.Service<YieldOpportunity>()(
  "@stakekit/widget-next/queries/YieldOpportunity",
  {
    args: { yieldId: YieldId },
    success: Schema.toType(EarnYield),
    error: ApiReadError,
    staleTime: "5 minutes",
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return ({ yieldId }) => source.getOpportunity(yieldId);
    })
  );
}

/**
 * The Yield with its provider and its earning campaign's rate. Provider
 * details are optional enrichment: a failed or lacking provider list leaves
 * the Yield without one.
 */
export const enrichedYieldOpportunity = (
  opportunity: AsyncResult.AsyncResult<EarnYield, ApiReadError>,
  providers: AsyncResult.AsyncResult<ProvidersById, ApiReadError>,
  liveCampaignRate: LiveCampaignRate = withoutCampaignRate
): AsyncResult.AsyncResult<EarnYieldWithProvider, ApiReadError> =>
  withProviderList(opportunity, providers, (yieldModel, { byId }) =>
    liveCampaignRate(withProvider(yieldModel, byId))
  );
