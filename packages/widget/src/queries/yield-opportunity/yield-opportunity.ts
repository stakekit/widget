import { Effect, Schema, Semaphore } from "effect";
import type { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import {
  EarnYield,
  type EarnYieldWithProvider,
} from "../../domain/earn/yield-schema.ts";
import { YieldId } from "../../domain/identity/identifiers.ts";
import { YieldResourceSource } from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import { ApiReadError } from "../conventions.ts";
import {
  type LiveCampaignRate,
  type ProvidersById,
  withoutCampaignRate,
  withProvider,
  withProviderList,
} from "../yield-provider/yield-provider.ts";

/** As many reads at once as the directory's; a wallet can hold many Yields. */
const CONCURRENCY = 5;

/** One Yield, read on its own. */
export class YieldOpportunity extends Query.Service<YieldOpportunity>()(
  "@stakekit/widget/queries/YieldOpportunity",
  {
    args: { yieldId: YieldId },
    success: Schema.toType(EarnYield),
    error: ApiReadError,
    staleTime: "5 minutes",
    reactivityKeys: () => resourceInvalidationKeys.enterableYields(),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      const reads = yield* Semaphore.make(CONCURRENCY);
      return ({ yieldId }) => reads.withPermit(source.getOpportunity(yieldId));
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
