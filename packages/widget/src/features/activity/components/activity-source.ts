/**
 * What every Activity view reads (the list and an action's details): the
 * wallet's feed for the shell's filter, and the facts its rows are enriched
 * with: their yields with providers, the validators they name, and Borrow's
 * markets and integrations. A component declares `feedQueries` and
 * `enrichmentQueries` and derives its rows with `enrichedFeed`. The feed and
 * the discovery of External Requests can hold the same Yield Action: the list
 * and the details read both through here, so they show its newest copy.
 */
import { Cause, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Component, Query } from "effect/ui";

import { getActionValidatorAddresses } from "../../../domain/action/rules.ts";
import { newestYieldAction } from "../../../domain/activity/newest-action.ts";
import type { IntegrationId, MarketId } from "../../../domain/borrow/ids.ts";
import type { Integration } from "../../../domain/borrow/integration.ts";
import type { Market } from "../../../domain/borrow/market.ts";
import type { YieldAction } from "../../../domain/earn/action-models.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type {
  ActionId,
  YieldId,
} from "../../../domain/identity/identifiers.ts";
import type { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";
import {
  ActivityCount,
  ActivityHistory,
  activityHistoryArgs,
} from "../../../queries/activity-history/activity-history.ts";
import { BorrowIntegrations } from "../../../queries/borrow-integrations/borrow-integrations.ts";
import { BorrowMarkets } from "../../../queries/borrow-markets/borrow-markets.ts";
import {
  ValidatorsAtAddresses,
  validatorsAtAddressesArgs,
} from "../../../queries/validator-directory/validator-directory.ts";
import {
  enrichedYieldOpportunity,
  YieldOpportunity,
} from "../../../queries/yield-opportunity/yield-opportunity.ts";
import { YieldProviders } from "../../../queries/yield-provider/yield-provider.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import { canTrackExternalRequests } from "../../../services/wallet/external-provider.ts";
import { walletScopeFromState } from "../../../services/wallet/wallet-scope-adapter.ts";
import type { WalletShare } from "../../wallet/index.ts";
import type {
  ActivityActionItem,
  ActivityHistoryEntry,
  ActivityTarget,
} from "../model/activity-action.ts";
import {
  type ActivityEnrichmentFacts,
  projectActivityActionItem,
  validatorFactKey,
} from "../model/activity-enrichment.ts";
import {
  type ActivityFeedFilter,
  type ActivityFilter,
  activityFilterCategories,
  feedStatuses,
  getActivityFeedFilter,
  getActivityFilterSources,
  mayHoldActivity,
  projectActivityFilterOptions,
} from "../model/filters.ts";
import type {
  ActivityActionsBatch,
  ActivityActionsResult,
  ActivityFilterOptionsResult,
} from "../model/page-view.ts";
import {
  pendingExternalOf,
  type PendingExternalResult,
} from "./external-requests-source.ts";

export type SourceReads = Readonly<{
  reads: Readonly<{
    wallet: WalletShare;
    instance: Readonly<{ configuration: WidgetConfig }>;
  }>;
}>;

/** The Wallet Scope whose Activity shows; none until the wallets started. */
export const walletScope = (wallet: WalletShare): WalletScopeKey | null =>
  wallet.ready ? walletScopeFromState(wallet.connection) : null;

/**
 * A feed's args: the Yield and Borrow actions a filter reads, in the
 * statuses the feed shows; one that reads neither, such as Borrow's with
 * Borrow off, holds nothing. None without a wallet.
 */
export const feedArgs = (
  scope: WalletScopeKey | null,
  filter: ActivityFeedFilter,
  borrowEnabled: boolean,
  externalProviders?: WidgetConfig["externalProviders"]
) => {
  const { includeBorrow, includeYield, yieldTypes } = getActivityFilterSources(
    filter,
    borrowEnabled
  );
  return scope === null
    ? undefined
    : activityHistoryArgs({
        includeBorrow,
        includeExternalCancellations:
          canTrackExternalRequests(externalProviders),
        includeYield,
        scope,
        statuses: feedStatuses,
        yieldTypes: yieldTypes ?? [],
      });
};

type ActivityActionsValue = Readonly<{
  done: boolean;
  items: ReadonlyArray<ActivityActionsBatch>;
}>;

/** A query's result as a component reads it. */
type ResultOf<Q> = AsyncResult.AsyncResult<Query.Success<Q>, Query.Error<Q>>;

export type FeedResult = AsyncResult.AsyncResult<
  Component.InfiniteData<typeof ActivityHistory>,
  Query.Error<typeof ActivityHistory>
>;
type CountResult = ResultOf<typeof ActivityCount>;

type Many<Q extends Query.Query.Any> = ReadonlyArray<
  Readonly<{ args: Query.Args<Q>; result: ResultOf<Q> }>
>;

/** The counts behind the filter chips: All, then each category once All has any. */
type CountQueries = Readonly<{
  queries: Readonly<{ allCount: CountResult }>;
}>;

/** What the chips' counts and the feed read. */
export type FeedQueryResults = Readonly<{
  allCount: CountResult;
  categoryCounts: Many<typeof ActivityCount>;
  feed: FeedResult;
}>;

/** The filter chips with their counts. */
export const filterOptionsOf = (
  queries: Pick<FeedQueryResults, "allCount" | "categoryCounts">
): ActivityFilterOptionsResult<unknown> => {
  const all = queries.allCount;
  if (!AsyncResult.isSuccess(all)) {
    return AsyncResult.isFailure(all)
      ? AsyncResult.failure<never, unknown>(all.cause, {
          waiting: all.waiting,
        })
      : AsyncResult.initial(true);
  }
  if (!mayHoldActivity(all.value))
    return AsyncResult.success([], { waiting: all.waiting });
  const categories = activityFilterCategories;
  const counts = queries.categoryCounts;
  const failed = counts.find(({ result }) => AsyncResult.isFailure(result));
  if (failed !== undefined && AsyncResult.isFailure(failed.result)) {
    return AsyncResult.failure<never, unknown>(failed.result.cause, {
      waiting: failed.result.waiting,
    });
  }
  const values = counts.map(({ result }) =>
    Option.getOrNull(AsyncResult.value(result))
  );
  const categoryCounts = categories.flatMap((filter, index) => {
    const found = values[index] ?? null;
    return found === null ? [] : [{ filter, counts: found }];
  });
  if (categoryCounts.length < categories.length) {
    return AsyncResult.initial(true);
  }
  return AsyncResult.success(
    projectActivityFilterOptions({
      allCounts: all.value,
      categoryCounts,
    }),
    {
      waiting:
        all.waiting || counts.some(({ result }) => result.waiting === true),
    }
  );
};

/**
 * The feed's queries: the counts behind the chips and the feed of the
 * shell's filter (its All feed for Other). A filter whose chip no longer
 * shows reads All, as `resolveActivityPageFilter` decides.
 */
export const feedQueries = {
  allCount: {
    query: ActivityCount,
    dropPrevious: true,
    args: ({ reads }: SourceReads) =>
      feedArgs(
        walletScope(reads.wallet),
        "all",
        reads.instance.configuration.borrowEnabled,
        reads.instance.configuration.externalProviders
      ),
  },
  categoryCounts: {
    queryMany: ActivityCount,
    args: ({ reads, queries }: SourceReads & CountQueries) =>
      (AsyncResult.isSuccess(queries.allCount) &&
      mayHoldActivity(queries.allCount.value)
        ? activityFilterCategories
        : []
      ).flatMap((filter) => {
        const args = feedArgs(
          walletScope(reads.wallet),
          filter,
          reads.instance.configuration.borrowEnabled,
          reads.instance.configuration.externalProviders
        );
        return args === undefined ? [] : [args];
      }),
  },
};

/** The feed of `filter`: its own, or All's for Other. */
export const feedQuery = <I extends SourceReads>(
  selected: (input: I) => ActivityFilter
) => ({
  query: ActivityHistory,
  // The last page is usable during a refresh, not for a different filter or wallet.
  dropPrevious: true,
  args: (input: I) =>
    feedArgs(
      walletScope(input.reads.wallet),
      getActivityFeedFilter(selected(input)),
      input.reads.instance.configuration.borrowEnabled,
      input.reads.instance.configuration.externalProviders
    ),
});

/** The two reads that list the wallet's actions. */
export type ListedQueries = Readonly<{
  feed: FeedResult;
  external: PendingExternalResult;
}>;

/** Every row a feed holds, as its pages read them. */
const feedRows = (feed: FeedResult) =>
  Option.match(AsyncResult.value(feed), {
    onNone: (): ReadonlyArray<ActivityHistoryEntry> => [],
    onSome: ({ items }) => items,
  });

/**
 * The newest copy of each action discovery holds, in discovery's order. It
 * polls, so it wins a tie with the feed.
 */
const discoveredById = ({
  external,
  feed,
}: ListedQueries): ReadonlyMap<ActionId, YieldAction> => {
  const newest = new Map<ActionId, YieldAction>();
  for (const action of pendingExternalOf(external)?.actions ?? []) {
    newest.set(action.id, action);
  }
  if (newest.size === 0) return newest;
  for (const entry of feedRows(feed)) {
    if (entry._tag !== "yield") continue;
    const discovered = newest.get(entry.action.id);
    if (discovered !== undefined) {
      newest.set(discovered.id, newestYieldAction(discovered, entry.action));
    }
  }
  return newest;
};

/** Feed rows with each Yield Action in its newest copy. */
const newestRows = (
  rows: ReadonlyArray<ActivityHistoryEntry>,
  discovered: ReadonlyMap<ActionId, YieldAction>
): ReadonlyArray<ActivityHistoryEntry> =>
  discovered.size === 0
    ? rows
    : rows.map((row) => {
        if (row._tag === "borrow") return row;
        const action = discovered.get(row.action.id);
        return action === undefined ? row : { _tag: "yield", action };
      });

/** The actions discovery holds. */
export const discoveredActions = (
  queries: ListedQueries
): ReadonlyArray<YieldAction> => [...discoveredById(queries).values()];

/** Every row the feed holds. */
export const feedEntries = (queries: ListedQueries) =>
  newestRows(feedRows(queries.feed), discoveredById(queries));

/** The action as the feed or discovery lists it; null when neither does. */
export const listedEntry = (
  target: ActivityTarget,
  queries: ListedQueries
): ActivityHistoryEntry | null => {
  if (target._tag === "yield") {
    const action = discoveredById(queries).get(target.actionId);
    if (action !== undefined) return { _tag: "yield", action };
  }
  return (
    feedRows(queries.feed).find(
      (row) => row._tag === target._tag && row.action.id === target.actionId
    ) ?? null
  );
};

const yieldIdsOf = (entries: ReadonlyArray<ActivityHistoryEntry>) => [
  ...new Set(
    entries.flatMap((entry) =>
      entry._tag === "yield" ? [entry.action.yieldId] : []
    )
  ),
];

/**
 * One lookup per validator an action names, so each row's fact settles on
 * its own: the one-address batch a Review of that validator reads too.
 */
const validatorArgsOf = (entries: ReadonlyArray<ActivityHistoryEntry>) => {
  const args = new Map<string, Query.Args<typeof ValidatorsAtAddresses>>();
  for (const entry of entries) {
    if (entry._tag !== "yield") continue;
    const { yieldId } = entry.action;
    for (const address of getActionValidatorAddresses(entry.action) ?? []) {
      // A past action can name a validator that is no longer active.
      for (const batch of validatorsAtAddressesArgs({
        addresses: [address],
        status: null,
        yieldId,
      })) {
        args.set(validatorFactKey({ address, yieldId }), batch);
      }
    }
  }
  return [...args.values()];
};

const borrowNetworksOf = (entries: ReadonlyArray<ActivityHistoryEntry>) => [
  ...new Set(
    entries.flatMap((entry) => (entry._tag === "borrow" ? [entry.network] : []))
  ),
];

/**
 * The facts the rows of `entriesOf` are enriched with. Each fact is
 * optional: one that fails leaves the rows without it. `onChange` hears of
 * a Yield's or a validator's fact arriving.
 */
export const enrichmentQueries = <I, M = never>(
  entriesOf: (input: I) => ReadonlyArray<ActivityHistoryEntry>,
  onChange?: () => M
) => ({
  providers: { query: YieldProviders, args: () => ({}) },
  yields: {
    queryMany: YieldOpportunity,
    args: (input: I) =>
      yieldIdsOf(entriesOf(input)).map((yieldId) => ({ yieldId })),
    onChange,
  },
  validators: {
    queryMany: ValidatorsAtAddresses,
    args: (input: I) => validatorArgsOf(entriesOf(input)),
    onChange,
  },
  borrowMarkets: {
    queryMany: BorrowMarkets,
    args: (input: I) =>
      borrowNetworksOf(entriesOf(input)).map((network) => ({
        network,
        scope: "all" as const,
      })),
  },
  borrowIntegrations: {
    query: BorrowIntegrations,
    args: (input: I) =>
      borrowNetworksOf(entriesOf(input)).length > 0 ? {} : undefined,
  },
});

/** What the enrichment queries read. */
export type EnrichmentResults = Readonly<{
  providers: ResultOf<typeof YieldProviders>;
  yields: Many<typeof YieldOpportunity>;
  validators: Many<typeof ValidatorsAtAddresses>;
  borrowMarkets: Many<typeof BorrowMarkets>;
  borrowIntegrations: ResultOf<typeof BorrowIntegrations>;
}>;

/**
 * A fact is known once its read settled: its value, or none when it
 * failed. A fact still loading for the first time is not known yet.
 */
const settled = <A, E>(
  result: AsyncResult.AsyncResult<A, E>
): Option.Option<A | null> => {
  const value = AsyncResult.value(result);
  if (Option.isSome(value)) return value;
  return AsyncResult.isFailure(result) && !result.waiting
    ? Option.some(null)
    : Option.none();
};

/** The known facts, and whether those an entry needs are all known. */
const enrichmentFacts = (results: EnrichmentResults) => {
  const yieldsById = new Map<YieldId, EarnYieldWithProvider | null>();
  for (const { args, result } of results.yields) {
    const known = settled(enrichedYieldOpportunity(result, results.providers));
    if (Option.isSome(known)) yieldsById.set(args.yieldId, known.value);
  }
  const validatorsByKey = new Map<string, EarnValidator>();
  const knownValidators = new Set<string>();
  for (const { args, result } of results.validators) {
    const known = settled(result);
    const [address] = args.addresses;
    if (Option.isNone(known) || address === undefined) continue;
    const key = validatorFactKey({ address, yieldId: args.yieldId });
    knownValidators.add(key);
    // An action names an address; its first listing stands for it.
    const first = known.value?.[0];
    if (first !== undefined) validatorsByKey.set(key, first);
  }
  const borrowMarketsById = new Map<MarketId, Market>();
  const knownNetworks = new Set<string>();
  for (const { args, result } of results.borrowMarkets) {
    const known = settled(result);
    if (Option.isNone(known)) continue;
    knownNetworks.add(args.network);
    for (const market of known.value?.items ?? []) {
      borrowMarketsById.set(market.id, market);
    }
  }
  const integrations = settled(results.borrowIntegrations);
  const borrowIntegrationsById = new Map<IntegrationId, Integration>(
    Option.getOrElse(integrations, () => null)?.items.map(
      (integration) => [integration.id, integration] as const
    ) ?? []
  );
  const facts: ActivityEnrichmentFacts = {
    borrowIntegrationsById,
    borrowMarketsById,
    validatorsByKey,
    yieldsById,
  };
  const known = (entry: ActivityHistoryEntry) =>
    entry._tag === "borrow"
      ? knownNetworks.has(entry.network) && Option.isSome(integrations)
      : yieldsById.has(entry.action.yieldId) &&
        (getActionValidatorAddresses(entry.action) ?? []).every((address) =>
          knownValidators.has(
            validatorFactKey({ address, yieldId: entry.action.yieldId })
          )
        );
  return { facts, known };
};

/** One entry as a row, once the facts it needs are known; null until then. */
export const enrichedEntry = (
  entry: ActivityHistoryEntry,
  scope: WalletScopeKey,
  results: EnrichmentResults
): ActivityActionItem | null => {
  const { facts, known } = enrichmentFacts(results);
  return known(entry) ? projectActivityActionItem(entry, scope, facts) : null;
};

/**
 * The feed's pages as rows, page by page: a page shows once the facts its
 * rows need are known, so a new page never shows rows half-enriched and
 * never hides the pages already shown. A failed load of more rows reads as
 * a failed refresh over the rows shown.
 */
export const enrichedFeed = (
  queries: ListedQueries,
  scope: WalletScopeKey | null,
  results: EnrichmentResults
): ActivityActionsResult<unknown> => {
  if (scope === null) {
    return AsyncResult.success({ done: true, items: [] });
  }
  const { feed } = queries;
  const data = AsyncResult.value(feed);
  if (Option.isNone(data)) {
    return AsyncResult.isFailure(feed) && !feed.waiting
      ? AsyncResult.failure<never, unknown>(feed.cause)
      : AsyncResult.initial(true);
  }
  const { pages, more } = data.value;
  const { facts, known } = enrichmentFacts(results);
  const discovered = discoveredById(queries);
  const batches: Array<ActivityActionsBatch> = [];
  for (const page of pages) {
    const rows = newestRows(page.actions, discovered);
    if (!rows.every(known)) break;
    batches.push({
      actions: rows.map((entry) =>
        projectActivityActionItem(entry, scope, facts)
      ),
      borrowUnavailable: page.borrowUnavailable,
      hasNextPage: page.next !== null,
      total: page.total,
    });
  }
  if (batches.length === 0 && pages.length > 0) {
    return AsyncResult.initial(true);
  }
  const enriching = batches.length < pages.length;
  const value: ActivityActionsValue = {
    done: more._tag === "End" && !enriching,
    items: batches,
  };
  if (more._tag === "Failed" && !enriching) {
    return AsyncResult.failure<ActivityActionsValue, unknown>(
      Cause.fail(more.error),
      {
        previousSuccess: Option.some(AsyncResult.success(value)),
      }
    );
  }
  if (AsyncResult.isFailure(feed)) {
    return AsyncResult.failure<ActivityActionsValue, unknown>(feed.cause, {
      previousSuccess: Option.some(AsyncResult.success(value)),
      waiting: feed.waiting,
    });
  }
  return AsyncResult.success(value, {
    waiting: feed.waiting || more._tag === "Loading" || enriching,
  });
};
