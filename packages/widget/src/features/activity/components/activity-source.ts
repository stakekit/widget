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
import { feedArgs } from "../model/feed-args.ts";
import {
  type ActivityFeedFilter,
  type ActivityFilter,
  activityFilterCategories,
  type ActivityFilterOption,
  getActivityFeedFilter,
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

/** The args of a filter's feed for the connected wallet; none without one. */
export const walletFeedArgs = (
  { instance: { configuration }, wallet }: SourceReads["reads"],
  filter: ActivityFeedFilter
) =>
  feedArgs(
    walletScope(wallet),
    filter,
    configuration.borrowEnabled,
    canTrackExternalRequests(configuration.externalProviders)
  );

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

/**
 * The chips the counts last loaded give; none until each has loaded. Other is
 * what the categories leave of All: a category that failed to refresh may
 * leave actions it holds, so Other then shows only while it is selected.
 */
const loadedFilterOptions = (
  {
    allCount,
    categoryCounts,
  }: Pick<FeedQueryResults, "allCount" | "categoryCounts">,
  selectedFilter: ActivityFilter
): Option.Option<ReadonlyArray<ActivityFilterOption>> =>
  Option.flatMap(AsyncResult.value(allCount), (allCounts) => {
    if (!mayHoldActivity(allCounts)) return Option.some([]);
    const loaded = activityFilterCategories.flatMap((filter, index) => {
      const count = categoryCounts[index];
      const counts =
        count === undefined
          ? null
          : Option.getOrNull(AsyncResult.value(count.result));
      return counts === null ? [] : [{ filter, counts }];
    });
    if (loaded.length < activityFilterCategories.length) return Option.none();
    const options = projectActivityFilterOptions({
      allCounts,
      categoryCounts: loaded,
    });
    const showsOther =
      selectedFilter === "other" ||
      !categoryCounts.some(({ result }) => AsyncResult.isFailure(result));
    return Option.some(
      showsOther ? options : options.filter(({ filter }) => filter !== "other")
    );
  });

/**
 * The filter chips with their counts. A count that fails to refresh fails
 * them over the chips last loaded.
 */
export const filterOptionsOf = (
  queries: Pick<FeedQueryResults, "allCount" | "categoryCounts">,
  selectedFilter: ActivityFilter
): ActivityFilterOptionsResult<unknown> => {
  const options = loadedFilterOptions(queries, selectedFilter);
  const counts = [
    queries.allCount,
    ...queries.categoryCounts.map(({ result }) => result),
  ];
  const waiting = counts.some((count) => count.waiting);
  const failed = counts.find(AsyncResult.isFailure);
  if (failed !== undefined) {
    return AsyncResult.failure<ReadonlyArray<ActivityFilterOption>, unknown>(
      failed.cause,
      {
        previousSuccess: Option.map(options, (value) =>
          AsyncResult.success(value)
        ),
        waiting,
      }
    );
  }
  return Option.match(options, {
    onNone: () => AsyncResult.initial(true),
    onSome: (value) => AsyncResult.success(value, { waiting }),
  });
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
    args: ({ reads }: SourceReads) => walletFeedArgs(reads, "all"),
  },
  categoryCounts: {
    queryMany: ActivityCount,
    args: ({ reads, queries }: SourceReads & CountQueries) =>
      (Option.exists(AsyncResult.value(queries.allCount), mayHoldActivity)
        ? activityFilterCategories
        : []
      ).flatMap((filter) => {
        const args = walletFeedArgs(reads, filter);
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
    walletFeedArgs(input.reads, getActivityFeedFilter(selected(input))),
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
 * every fact, as any of them can be the last a row waits for.
 */
export const enrichmentQueries = <I, M = never>(
  entriesOf: (input: I) => ReadonlyArray<ActivityHistoryEntry>,
  onChange?: () => M
) => ({
  providers: { query: YieldProviders, args: () => ({}), onChange },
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
    onChange,
  },
  borrowIntegrations: {
    query: BorrowIntegrations,
    args: (input: I) =>
      borrowNetworksOf(entriesOf(input)).length > 0 ? {} : undefined,
    onChange,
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
 * failed, also while it is read again. A fact still loading for the first
 * time is not known yet.
 */
const settled = <A, E>(
  result: AsyncResult.AsyncResult<A, E>
): Option.Option<A | null> => {
  const value = AsyncResult.value(result);
  if (Option.isSome(value)) return value;
  return AsyncResult.isFailure(result) ? Option.some(null) : Option.none();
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
 * never hides the pages already shown. An action newer than the first page
 * shifts the feed, so a later page can repeat a row: it shows once. A failed
 * load of more rows reads as a failed refresh over the rows shown. Whether
 * more follow is the last page's to say: a failed refresh reports no more.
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
  const listed = new Set<string>();
  for (const page of pages) {
    const rows = newestRows(page.actions, discovered).filter((entry) => {
      const key = `${entry._tag}:${entry.action.id}`;
      if (listed.has(key)) return false;
      listed.add(key);
      return true;
    });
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
    done: pages.at(-1)?.next === null && !enriching,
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
