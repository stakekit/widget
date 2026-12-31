import { Cause, Effect, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { EarnProvider } from "../../domain/earn/provider.ts";
import type { EarnYield } from "../../domain/earn/yield-schema.ts";
import { ProviderId } from "../../domain/identity/identifiers.ts";
import { YieldResourceSource } from "../../services/api/resource-sources.ts";
import { API_MAX_PAGE_SIZE, loadAllPages } from "../../shared/pagination.ts";
import { ApiReadError } from "../conventions.ts";

const ProvidersById = Schema.ReadonlyMap(
  ProviderId,
  Schema.toType(EarnProvider)
);
export type ProvidersById = typeof ProvidersById.Type;

/** Every Yield Provider by id, in one read that serves every Yield. */
export class YieldProviders extends Query.Service<YieldProviders>()(
  "@stakekit/widget/queries/YieldProviders",
  {
    success: ProvidersById,
    error: ApiReadError,
    // Read ahead: a function, so a failed prefetch is read again (conventions.ts).
    staleTime: () => "5 minutes",
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return () =>
        loadAllPages({
          concurrency: 5,
          fetchPage: (offset) =>
            source.listProviders({ limit: API_MAX_PAGE_SIZE, offset }),
          pageSize: API_MAX_PAGE_SIZE,
        }).pipe(
          Effect.map(
            (providers): ProvidersById =>
              new Map(providers.map((provider) => [provider.id, provider]))
          )
        );
    })
  );
}

/**
 * One Yield Provider from the provider list: absent when the list lacks it,
 * failed when the list failed.
 */
export const yieldProviderOf = (
  providers: AsyncResult.AsyncResult<ProvidersById, ApiReadError>,
  providerId: ProviderId
): AsyncResult.AsyncResult<Option.Option<EarnProvider>, ApiReadError> =>
  AsyncResult.map(providers, (byId) =>
    Option.fromNullishOr(byId.get(providerId))
  );

/**
 * What the provider list gives a Yield's enrichment: the providers it holds,
 * or none with the failure that left it empty.
 */
type ProviderLookup = {
  readonly byId: ProvidersById;
  /** Whether `byId` is the list; false when it failed. */
  readonly loaded: boolean;
  readonly failure: ApiReadError | null;
};

const noProviders: ProvidersById = new Map();

const providerLookup = (
  providers: AsyncResult.AsyncResult<ProvidersById, ApiReadError>
): Option.Option<ProviderLookup> =>
  Option.match(AsyncResult.value(providers), {
    onSome: (byId) => Option.some({ byId, loaded: true, failure: null }),
    onNone: () =>
      AsyncResult.isFailure(providers)
        ? Option.some({
            byId: noProviders,
            loaded: false,
            failure: Cause.findErrorOption(providers.cause).pipe(
              Option.getOrNull
            ),
          })
        : Option.none(),
  });

/**
 * `base` enriched from the provider list once the list has settled. Provider
 * details are optional: a failed list enriches with no provider and never
 * fails `base`.
 */
export const withProviderList = <A, B>(
  base: AsyncResult.AsyncResult<A, ApiReadError>,
  providers: AsyncResult.AsyncResult<ProvidersById, ApiReadError>,
  enrich: (value: A, lookup: ProviderLookup) => B
): AsyncResult.AsyncResult<B, ApiReadError> =>
  Option.match(providerLookup(providers), {
    onSome: (lookup) => AsyncResult.map(base, (value) => enrich(value, lookup)),
    onNone: () =>
      AsyncResult.isSuccess(base)
        ? AsyncResult.initial(true)
        : AsyncResult.map(base, (value) =>
            enrich(value, { byId: noProviders, loaded: false, failure: null })
          ),
  });

/** A Yield with its provider, when the list holds it. */
export const withProvider = <Y extends EarnYield>(
  yieldModel: Y,
  providers: ProvidersById
): Y & { readonly provider?: EarnProvider } => {
  const provider = providers.get(yieldModel.providerId);
  return provider ? { ...yieldModel, provider } : yieldModel;
};

/**
 * Adds to a Yield its earning campaign's rate (the project-campaigns query
 * provides it); without campaigns, the Yield as it is.
 */
export type LiveCampaignRate = <Y extends Pick<EarnYield, "id" | "rewardRate">>(
  yieldModel: Y
) => Y;

export const withoutCampaignRate: LiveCampaignRate = (yieldModel) => yieldModel;
