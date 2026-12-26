import { Duration, Effect, Schedule, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import {
  EarnYield,
  type EarnYieldWithProvider,
} from "../../domain/earn/yield-schema.ts";
import { type ProviderId, YieldId } from "../../domain/identity/identifiers.ts";
import { Network } from "../../domain/network/network.ts";
import { YieldResourceSource } from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import {
  API_MAX_PAGE_SIZE,
  loadAllPages,
  loadAllPagesByIdChunks,
  YIELD_IDS_CHUNK_SIZE,
} from "../../shared/pagination.ts";
import { ApiReadError } from "../conventions.ts";
import {
  type LiveCampaignRate,
  type ProvidersById,
  withoutCampaignRate,
  withProvider,
  withProviderList,
} from "../yield-provider/yield-provider.ts";

const CONCURRENCY = 5;

const YieldType = EarnYield.fields.mechanics.fields.type;
type YieldType = typeof YieldType.Type;

const YieldDirectoryArgs = Schema.Struct({
  network: Schema.NullOr(Network),
  token: Schema.NullOr(Schema.String),
  types: Schema.Array(YieldType),
  yieldIds: Schema.Array(YieldId),
});
type YieldDirectoryArgs = typeof YieldDirectoryArgs.Type;

/**
 * A directory's args, normalized so equivalent filters share one entry:
 * absent filters are null and the types and Yield IDs are sorted and unique.
 */
export const yieldDirectoryArgs = (input: {
  readonly network?: Network | null;
  readonly token?: string | null;
  readonly types?: ReadonlyArray<YieldType>;
  readonly yieldIds?: ReadonlyArray<YieldId>;
}): YieldDirectoryArgs => ({
  network: input.network ?? null,
  token: input.token ?? null,
  types: [...new Set(input.types ?? [])].sort(),
  yieldIds: [...new Set(input.yieldIds ?? [])].sort(),
});

const YieldDirectoryResult = Schema.Struct({
  items: Schema.Array(Schema.toType(EarnYield)),
  missingYieldIds: Schema.Array(YieldId),
});
type YieldDirectoryResult = typeof YieldDirectoryResult.Type;

/**
 * A failure the API may not repeat: it was unreachable, was rate limited or
 * failed on its side. An answer it gave for the request itself, such as a
 * 400, or a body that could not be read, would fail again.
 */
const isTransientFailure = (error: ApiReadError) => {
  if (error._tag !== "ApiRequestError") return false;
  const { failure } = error;
  if (failure._tag === "Unreachable") return true;
  return (
    failure._tag === "ErrorStatus" &&
    (failure.status === 429 || failure.status >= 500)
  );
};

/**
 * Past the transport's immediate retries, the directory asks again twice,
 * 1 s and then 2 s later, so a brief outage settles before the page shows
 * its failure.
 */
const transientBackoff = {
  schedule: Schedule.exponential(Duration.seconds(1)),
  times: 2,
  while: isTransientFailure,
} as const;

/**
 * The Yields matching a token, or with the given IDs (with the IDs the API
 * did not return); empty without either.
 */
export class YieldDirectory extends Query.Service<YieldDirectory>()(
  "@stakekit/widget/queries/YieldDirectory",
  {
    args: YieldDirectoryArgs,
    success: YieldDirectoryResult,
    error: ApiReadError,
    staleTime: "5 minutes",
    reactivityKeys: () => resourceInvalidationKeys.yieldCatalog(),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return (args) =>
        Effect.gen(function* () {
          if (!args.token && args.yieldIds.length === 0) {
            return { items: [], missingYieldIds: [] };
          }

          const fetchPage = (
            offset: number,
            yieldIds?: ReadonlyArray<YieldId>
          ) =>
            source.listYields({
              limit: API_MAX_PAGE_SIZE,
              offset,
              ...(args.network ? { network: args.network } : {}),
              ...(args.token ? { token: args.token } : {}),
              ...(args.types.length > 0 ? { types: args.types } : {}),
              ...(yieldIds && yieldIds.length > 0 ? { yieldIds } : {}),
            });

          // Chunking a token's IDs would lose the directory's global ordering.
          const tokenIds =
            args.yieldIds.length <= YIELD_IDS_CHUNK_SIZE
              ? args.yieldIds
              : undefined;
          const items = args.token
            ? yield* loadAllPages({
                concurrency: CONCURRENCY,
                fetchPage: (offset) => fetchPage(offset, tokenIds),
                pageSize: API_MAX_PAGE_SIZE,
              })
            : yield* loadAllPagesByIdChunks({
                chunkSize: YIELD_IDS_CHUNK_SIZE,
                concurrency: CONCURRENCY,
                fetchPage: ({ ids, offset }) => fetchPage(offset, ids),
                getItemId: (yieldModel) => yieldModel.id,
                ids: args.yieldIds,
                pageSize: API_MAX_PAGE_SIZE,
              });
          const returnedIds = new Set(items.map((yieldModel) => yieldModel.id));

          return {
            items,
            missingYieldIds: args.yieldIds.filter(
              (yieldId) => !returnedIds.has(yieldId)
            ),
          };
        }).pipe(Effect.retry(transientBackoff));
    })
  );
}

type EnrichedYieldDirectory = {
  readonly items: ReadonlyArray<EarnYieldWithProvider>;
  readonly missingProviderIds: ReadonlyArray<ProviderId>;
  readonly missingYieldIds: ReadonlyArray<YieldId>;
  /** Why the provider list is missing, leaving every Yield without one. */
  readonly providerFailure: ApiReadError | null;
};

/**
 * The directory's Yields with their providers and earning campaigns' rates,
 * read alongside it. A failed provider list leaves every Yield without one.
 */
export const enrichedYieldDirectory = (
  directory: AsyncResult.AsyncResult<YieldDirectoryResult, ApiReadError>,
  providers: AsyncResult.AsyncResult<ProvidersById, ApiReadError>,
  liveCampaignRate: LiveCampaignRate = withoutCampaignRate
): AsyncResult.AsyncResult<EnrichedYieldDirectory, ApiReadError> =>
  withProviderList(
    directory,
    providers,
    (result, { byId, loaded, failure }) => ({
      items: result.items.map((yieldModel) =>
        liveCampaignRate(withProvider(yieldModel, byId))
      ),
      missingProviderIds: loaded
        ? [
            ...new Set(result.items.map((yieldModel) => yieldModel.providerId)),
          ].filter((providerId) => !byId.has(providerId))
        : [],
      missingYieldIds: result.missingYieldIds,
      providerFailure: failure,
    })
  );
