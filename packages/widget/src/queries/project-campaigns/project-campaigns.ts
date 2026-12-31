import { type DateTime, Effect, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import {
  getEarningCampaign,
  YieldCampaign,
} from "../../domain/earn/campaign.ts";
import { withCampaignRate } from "../../domain/earn/reward-rate.ts";
import type { YieldId } from "../../domain/identity/identifiers.ts";
import {
  type ProjectCampaignsRequest,
  YieldResourceSource,
} from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import { groupBy } from "../../shared/lib/general.ts";
import { API_MAX_PAGE_SIZE, loadAllPages } from "../../shared/pagination.ts";
import { ApiReadError } from "../conventions.ts";
import type { LiveCampaignRate } from "../yield-provider/yield-provider.ts";

/**
 * Ended campaigns are never shown, so only running (upcoming included) and
 * paused ones are read.
 */
const shownStatuses = ["active", "paused"] as const satisfies ReadonlyArray<
  ProjectCampaignsRequest["status"]
>;

/**
 * Every running, upcoming and paused campaign of the project, in one read
 * that serves every Yield. Fresh as long as the Yields, whose reward rates
 * include campaign incentives.
 */
export class ProjectCampaigns extends Query.Service<ProjectCampaigns>()(
  "@stakekit/widget/queries/ProjectCampaigns",
  {
    success: Schema.Array(Schema.toType(YieldCampaign)),
    error: ApiReadError,
    // Read ahead: a function, so a failed prefetch is read again (conventions.ts).
    staleTime: () => "5 minutes",
    reactivityKeys: () => resourceInvalidationKeys.yieldCatalog(),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return () =>
        Effect.forEach(
          shownStatuses,
          (status) =>
            loadAllPages({
              concurrency: 2,
              pageSize: API_MAX_PAGE_SIZE,
              fetchPage: (offset) =>
                source.listProjectCampaigns({
                  limit: API_MAX_PAGE_SIZE,
                  offset,
                  status,
                }),
            }),
          { concurrency: "unbounded" }
        ).pipe(Effect.map((pages) => pages.flat()));
    })
  );
}

/**
 * Each Yield's campaigns as far as they have loaded: none while they load or
 * after they failed, so nothing that reads them waits on them.
 */
export const loadedCampaignsByYield = (
  campaigns: AsyncResult.AsyncResult<ReadonlyArray<YieldCampaign>, ApiReadError>
): ReadonlyMap<YieldId, ReadonlyArray<YieldCampaign>> =>
  groupBy(
    Option.getOrElse(
      AsyncResult.value(campaigns),
      (): ReadonlyArray<YieldCampaign> => []
    ),
    (campaign) => campaign.yieldId
  );

/**
 * Each Yield's earning campaign at `now`, in the order the API lists the
 * campaigns.
 */
export const earningCampaigns = (
  campaigns: AsyncResult.AsyncResult<
    ReadonlyArray<YieldCampaign>,
    ApiReadError
  >,
  now: DateTime.Utc
): ReadonlyMap<YieldId, YieldCampaign> =>
  new Map(
    [...loadedCampaignsByYield(campaigns)].flatMap(([yieldId, byYield]) => {
      const earning = getEarningCampaign(byYield, now);
      return earning ? [[yieldId, earning] as const] : [];
    })
  );

/**
 * The `LiveCampaignRate` of the Yield queries: adds to a Yield its earning
 * campaign's rate when its own rate doesn't list one yet (see
 * `withCampaignRate`), so a campaign that starts or ends while the widget is
 * open moves the rate with it.
 */
export const liveCampaignRate =
  (earning: ReadonlyMap<YieldId, YieldCampaign>): LiveCampaignRate =>
  (yieldModel) => {
    const campaign = earning.get(yieldModel.id);
    return campaign ? withCampaignRate(yieldModel, campaign) : yieldModel;
  };
