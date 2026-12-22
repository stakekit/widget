/**
 * The Activity tab (spec §4): the wallet's actions, newest first under a
 * header per day, a page at a time, filtered by category with the chips the
 * shell keeps the choice of. Opening an action shows its details.
 */
import {
  DateTime,
  Effect,
  Equal,
  Option,
  Schedule,
  Schema,
  Stream,
  Predicate,
} from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";
import {
  Command,
  Component,
  Query,
  Route,
  Router,
  Subscription,
  UiSchema,
} from "effect/ui";
import { Html } from "effect/ui/html";
import type { TFunction } from "i18next";

import { ActionId as BorrowActionId } from "../../../domain/borrow/ids.ts";
import type { YieldAction } from "../../../domain/earn/action-models.ts";
import { getConfidentialSettlement } from "../../../domain/earn/confidential.ts";
import { ActionId } from "../../../domain/identity/identifiers.ts";
import {
  walletScopeOwnerId,
  WalletScopeOwnerKey,
} from "../../../domain/wallet/wallet-scope.ts";
import {
  ActivityHistory,
  ActivityHistoryArgs,
} from "../../../queries/activity-history/activity-history.ts";
import {
  WalletScopeOwnerArgs,
  walletScopeOwnerArgs,
} from "../../../queries/conventions.ts";
import { enrichedYieldOpportunity } from "../../../queries/yield-opportunity/yield-opportunity.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import { yieldRoutes } from "../../../services/navigation/routes.ts";
import { resourceInvalidationKeys } from "../../../services/resource-invalidation.ts";
import { held } from "../../../shared/effect/held-schema.ts";
import {
  Button,
  ChipGroup,
  EmptyState,
  ErrorState,
  ListSkeleton,
  LoadingRegion,
  Notice,
  Stack,
  Text,
  VirtualList,
} from "../../../ui/index.ts";
import { trackPage } from "../../tracking/views.ts";
import type { WalletShare } from "../../wallet/index.ts";
import { ConnectWalletState, WalletKey } from "../../wallet/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  type ActivityActionItem,
  ActivityTarget,
  activityTargetOf,
} from "../model/activity-action.ts";
import {
  type ActivityDayLabel,
  groupActivityActionsByDay,
} from "../model/activity-days.ts";
import {
  type ExternalProgressById,
  noExternalProgress,
  pendingExternalActions,
} from "../model/external-requests.ts";
import {
  type ActivityFilter,
  type ActivityFilterOption,
  getActivityFeedFilter,
  totalActivity,
  withPendingFilterOption,
} from "../model/filters.ts";
import {
  needsNextOtherPage,
  type ActivityActionsResult,
  type ActivityFilterOptionsResult,
  type ActivityPageView,
  projectActivityPageView,
  resolveActivityPageFilter,
  resolveActivityPageWalletStatus,
} from "../model/page-view.ts";
import {
  resolveActivityHighlight,
  resolveDefaultSelection,
} from "../model/selection.ts";
import { ActionRow } from "./action-row.ts";
import {
  ActivityFilterKey,
  ActivityFilterShare,
  SelectedActivityFilter,
} from "./activity-filter-key.ts";
import {
  discoveredActions,
  enrichedEntry,
  enrichedFeed,
  type EnrichmentResults,
  enrichmentQueries,
  type FeedQueryResults,
  feedArgs,
  feedEntries,
  feedQueries,
  feedQuery,
  filterOptionsOf,
  type ListedQueries,
  type SourceReads,
  walletScope,
} from "./activity-source.ts";
import {
  pendingExternalOf,
  pendingExternalQuery,
  type PendingExternalResult,
} from "./external-requests-source.ts";

/** The routes the Activity list leads to. */
const ActivityRoute = Route.union({
  Earn: yieldRoutes.Earn,
  ActivityAction: yieldRoutes.ActivityAction,
  ActivityBorrowAction: yieldRoutes.ActivityBorrowAction,
});
const navigation = Router.navigable(ActivityRoute);

/**
 * Loads the wallet's Activity again: its feeds, their counts and its
 * actions, from their first pages.
 */
export class ReloadActivity extends Command.Service<ReloadActivity>()(
  "@stakekit/widget/features/activity/ReloadActivity",
  { args: { owner: WalletScopeOwnerArgs } }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      Reactivity.Reactivity,
      (reactivity) =>
        ({ owner }) =>
          reactivity.invalidate(
            resourceInvalidationKeys.activity(new WalletScopeOwnerKey(owner))
          )
    )
  );
}

const FeedArgs = held(
  "ActivityHistoryArgs",
  (value: unknown): value is Query.Args<typeof ActivityHistory> =>
    Predicate.isObjectOrArray(value) && "owner" in value,
  ActivityHistoryArgs
);

/**
 * Reads the feeds of the filter chips ahead, so choosing one paints from
 * the cache.
 */
export class PrefetchFeeds extends Command.Service<PrefetchFeeds>()(
  "@stakekit/widget/features/activity/PrefetchFeeds",
  { args: { feeds: Schema.Array(FeedArgs) } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      // The Widget Instance's query cache, where the feeds are read into.
      const cache = yield* Effect.context<Query.Cache | ActivityHistory>();
      return ({ feeds }) =>
        Effect.forEach(feeds, (args) => ActivityHistory.prefetch(args), {
          discard: true,
        }).pipe(Effect.provide(cache));
    })
  );
}

export const ActivityPageMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  SelectedFilter: { filter: ActivityFilterShare },
  ChangedFeed: {},
  ChangedListHold: { key: Schema.String, holding: Schema.Boolean },
  ChangedCounts: {},
  PressedYieldAction: { actionId: ActionId },
  PressedBorrowAction: { actionId: BorrowActionId },
  PressedLoadMore: {},
  PressedRetry: {},
  PressedStartEarning: {},
  AwaitedSettlement: {},
});
const Msg = ActivityPageMessage;

export const ActivityPageEvents = UiSchema.TaggedEnum({
  /**
   * The feed on screen changed, where the list selects its newest action:
   * that action, or null while it shows none, as it loads or holds none.
   */
  Listed: { newest: Schema.NullOr(ActivityTarget) },
});

/** The feed's newest action on screen; null while it shows none. */
const newestOf = (view: ActivityPageView) => {
  const newest = resolveDefaultSelection(view);
  return newest === "loading" ? null : newest;
};

/** How often the presentation clock ticks: rows age, waits expire. */
const clockInterval = "1 minute";

/**
 * The API records a batch's settlement on the provider's schedule. The feed
 * the page shows polls while a confidential request on its first page still
 * awaits one; a refresh reloads from the first page, so polling stops once
 * the user has loaded older pages.
 */
const settlementInterval = "1 minute";

const changedFeed = () => Msg.ChangedFeed();

export const ActivityPageNoDeps = Html.component({
  name: "ActivityPage",
  props: Schema.Struct({
    /** The action a route names, shown selected. */
    selected: Schema.optional(Schema.NullOr(ActivityTarget)),
    /**
     * Whether the list selects its newest action while no route names one,
     * as beside the details of the Dashboard's Activity.
     */
    selectsNewest: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({
    /** The default receipt must not open before its list becomes visible. */
    heldList: Schema.NullOr(Schema.String),
    /** The presentation clock; null until it first ticked. */
    now: Schema.NullOr(Schema.DateTimeUtc),
  }),
  message: ActivityPageMessage,
  events: ActivityPageEvents,
  reads: {
    wallet: WalletKey,
    instance: WidgetInstanceKey,
    filter: { provider: ActivityFilterKey, onChange: changedFeed },
  },
  queries: {
    ...feedQueries,
    external: {
      ...pendingExternalQuery(({ reads }: SourceReads) =>
        walletScope(reads.wallet)
      ),
      onChange: changedFeed,
    },
    categoryCounts: {
      ...feedQueries.categoryCounts,
      onChange: () => Msg.ChangedCounts(),
    },
    feed: {
      ...feedQuery(
        ({
          reads,
          queries,
        }: SourceReads &
          Readonly<{
            reads: Readonly<{ filter: ActivityFilter }>;
            queries: Pick<FeedQueryResults, "allCount" | "categoryCounts">;
          }>) =>
          resolveActivityPageFilter({
            filterOptionsResult: filterOptionsOf(queries),
            selectedFilter: reads.filter,
          })
      ),
      onChange: changedFeed,
    },
    ...enrichmentQueries(
      ({
        model,
        queries,
        reads,
      }: SourceReads &
        Readonly<{
          model: PageState;
          queries: ListedQueries;
        }>) => [
        ...feedEntries(queries),
        ...pendingOf({ queries, reads }, model).map((action) => ({
          _tag: "yield" as const,
          action,
        })),
      ],
      changedFeed
    ),
  },
}).make({
  init: () => ({ now: null, heldList: null }),
  update: {
    // A pending request's payload can expire with the clock alone.
    Ticked: ($, { now }) => {
      const next = $.evolve({ now });
      if (!$.props.selectsNewest) return next;
      const newestAt = (state: ListState) =>
        selectable($, state, pageProjection($, state)).newest;
      const newest = newestAt({ ...$.model, now });
      return Equal.equals(newest, newestAt($.model))
        ? next
        : next.emit(ActivityPageEvents.Listed({ newest }));
    },
    SelectedFilter: ($, { filter }) =>
      $.send(ActivityFilterKey, SelectedActivityFilter.make({ filter })),
    ChangedListHold: ($, { key, holding }) => {
      const page = pageProjection($, $.model);
      if (key !== page.listKey) return $.model;
      const next = $.evolve({ heldList: holding ? key : null });
      return holding
        ? next
        : next.emit(
            ActivityPageEvents.Listed({
              newest: newestOf(pageView($, page)),
            })
          );
    },
    // Other finds its actions in the All feed, which the API can't filter
    // for them, so it reads the feed's next page until it found them all.
    ChangedFeed: ($) => {
      const page = pageProjection($, $.model);
      // Where it selects its newest action, its parent shows its details.
      const listed = (() => {
        if (!$.props.selectsNewest) return $;
        const { held, newest } = selectable($, $.model, page);
        const next =
          held || $.model.heldList === null ? $ : $.evolve({ heldList: null });
        return next.emit(ActivityPageEvents.Listed({ newest }));
      })();
      return needsNextOtherPage(page) ? listed.loadMore("feed") : listed;
    },
    ChangedCounts: ($) => {
      const scope = walletScope($.reads.wallet);
      const { borrowEnabled, externalProviders } =
        $.reads.instance.configuration;
      const options = AsyncResult.getOrElse(
        filterOptionsOf($.queries),
        () => []
      );
      const feeds = options.flatMap(({ filter }) => {
        const args = feedArgs(
          scope,
          getActivityFeedFilter(filter),
          borrowEnabled,
          externalProviders
        );
        return args === undefined ? [] : [args];
      });
      // Counts can end the chosen filter, which then lists All.
      const next = $.props.selectsNewest
        ? $.emit(
            ActivityPageEvents.Listed({
              newest: selectable($, $.model, pageProjection($, $.model)).newest,
            })
          )
        : $;
      return feeds.length === 0
        ? next
        : next.run(PrefetchFeeds.make({ feeds }).pipe(Command.asNoop));
    },
    PressedYieldAction: ($, { actionId }) =>
      $.run(
        navigation.ActivityAction.push({ params: { actionId } }).pipe(
          Command.asNoop
        )
      ),
    PressedBorrowAction: ($, { actionId }) =>
      $.run(
        navigation.ActivityBorrowAction.push({ params: { actionId } }).pipe(
          Command.asNoop
        )
      ),
    PressedLoadMore: ($) => {
      const view = pageView($, pageProjection($, $.model));
      return view.status === "ready" &&
        (view.pagination.status === "idle" ||
          view.pagination.status === "load-more-failed")
        ? $.loadMore("feed")
        : $.model;
    },
    PressedRetry: ($) => {
      const reload = reloadOf($.reads.wallet);
      return reload === null ? $.model : $.run(reload);
    },
    AwaitedSettlement: ($) => {
      const reload = reloadOf($.reads.wallet);
      return reload === null ? $.model : $.run(reload);
    },
    PressedStartEarning: ($) =>
      $.run(navigation.Earn.push().pipe(Command.asNoop)),
  },
  subscriptions: ({ queries }) => [
    trackPage("Activity"),
    Subscription.make("clock", clockInterval, (interval) =>
      Stream.fromEffectSchedule(DateTime.now, Schedule.spaced(interval)).pipe(
        Stream.map((now) => Msg.Ticked({ now }))
      )
    ),
    awaitsSettlement(queries) &&
      Subscription.make("settlement", settlementInterval, (interval) =>
        Stream.fromSchedule(Schedule.spaced(interval)).pipe(
          Stream.map(() => Msg.AwaitedSettlement())
        )
      ),
  ],
  view: (h, model) => {
    const { configuration, translator } = h.reads.instance;
    const { t, language: locale } = translator;
    const page = pageProjection(h, model);
    const view = pageView(h, page);
    // The wallet to connect and a feed that failed show at once, past the
    // loading region and its pacing.
    if (view.status === "connect-wallet") {
      return Stack(h, { grow: true }).children(
        ConnectWalletState(h, {
          key: "connect-wallet",
          props: {
            title: t("activity.connect_wallet"),
            testId: "activity-connect-wallet",
          },
        })
      );
    }
    if (view.status === "failed") {
      return Stack(h, { grow: true }).children(
        Stack(h, { align: "stretch", justify: "center", grow: true })
          .attr("data-testid", "activity-page-error")
          .children(
            ErrorState(h, {
              fill: true,
              title: t("activity.load_failed_title"),
              body: t("shared.load_failed_description"),
              action: {
                label: t("shared.retry"),
                onPress: Msg.PressedRetry(),
              },
            })
          )
      );
    }
    const { selectedFilter, filterOptionsResult } = page;
    // The chips the counts read so far stay while a filter's feed loads
    // under them.
    const filterOptions: ReadonlyArray<ActivityFilterOption> =
      view.status === "loading"
        ? Option.getOrElse(AsyncResult.value(filterOptionsResult), () => [])
        : [];
    const content = () => {
      switch (view.status) {
        case "connecting":
        case "loading":
          return null;
        case "empty":
          // No activity at all: it leads to Earn, where activity starts.
          return EmptyState(h, {
            fill: true,
            testId: "activity-empty",
            icon: "HistoryIcon",
            title: t("activity.empty_title"),
            body: t("activity.empty_description"),
            action: {
              label: t("shared.start_earning"),
              onPress: Msg.PressedStartEarning(),
            },
          });
        case "ready":
          return readyList(h, view, {
            configuration,
            externalProgress:
              pendingExternalOf(h.queries.external)?.progress ??
              noExternalProgress,
            locale,
            now: model.now,
            t,
            highlight: resolveActivityHighlight({
              selected: h.props.selected ?? null,
              selectsNewest: h.props.selectsNewest ?? false,
              view,
            }),
          });
      }
    };
    const chips = view.status === "ready" ? view.filterOptions : filterOptions;
    return Stack(h, { grow: true, gap: 12 }).children(
      chips.length > 0 && FilterChips(h, { options: chips, selectedFilter, t }),
      LoadingRegion(h, {
        // One region per wallet and filter: another wallet's or filter's
        // feed loads afresh rather than in place of the one shown.
        key: page.listKey,
        ...(h.props.selectsNewest ? { onHoldChange: Msg.ChangedListHold } : {}),
        loading: view.status === "connecting" || view.status === "loading",
        fill: true,
        placeholder: () =>
          ListSkeleton(h, {
            testId: "activity-page-skeleton",
            label: t("activity.loading"),
          }),
        content,
      })
    );
  },
});

type PageInput = SourceReads &
  Readonly<{
    reads: Readonly<{ filter: ActivityFilter }>;
    queries: FeedQueryResults &
      EnrichmentResults &
      Readonly<{ external: PendingExternalResult }>;
  }>;

/** The presentation clock the page holds. */
type PageState = Readonly<{ now: DateTime.Utc | null }>;

/** The actions the Pending filter lists. */
const pendingOf = (
  { queries, reads }: SourceReads & Readonly<{ queries: ListedQueries }>,
  { now }: PageState
) => {
  const external = pendingExternalOf(queries.external);
  const owner = walletScope(reads.wallet);
  return external === null || owner === null || now === null
    ? []
    : pendingExternalActions(
        { ...external, actions: discoveredActions(queries) },
        owner,
        now
      );
};

type PageProjection = Readonly<{
  actionsResult: ActivityActionsResult<unknown>;
  filterOptionsResult: ActivityFilterOptionsResult<unknown>;
  listKey: string;
  pending: ReadonlyArray<YieldAction>;
  selectedFilter: ActivityFilter;
}>;

/** The key, chips and rows share the same pending actions and resolved filter. */
const pageProjection = (input: PageInput, state: PageState): PageProjection => {
  const { queries, reads } = input;
  const scope = walletScope(reads.wallet);
  const pending = pendingOf(input, state);
  const filterOptionsResult = AsyncResult.map(
    filterOptionsOf(queries),
    (options) =>
      withPendingFilterOption({
        allCount: Option.match(AsyncResult.value(queries.allCount), {
          onNone: () => 0,
          onSome: totalActivity,
        }),
        options,
        pendingCount: pending.length,
      })
  );
  const selectedFilter = resolveActivityPageFilter({
    filterOptionsResult,
    selectedFilter: reads.filter,
  });
  return {
    actionsResult: enrichedFeed(queries, scope, queries),
    filterOptionsResult,
    listKey: `activity-list:${walletScopeOwnerId(scope)}:${selectedFilter}`,
    pending,
    selectedFilter,
  };
};

/**
 * The Pending filter's rows, once the facts they need are known; null
 * until then.
 */
const pendingRows = (
  input: PageInput,
  pending: ReadonlyArray<YieldAction>
): ReadonlyArray<ActivityActionItem> | null => {
  const scope = walletScope(input.reads.wallet);
  if (scope === null) return [];
  const rows: Array<ActivityActionItem> = [];
  for (const action of pending) {
    const row = enrichedEntry({ _tag: "yield", action }, scope, input.queries);
    if (row === null) return null;
    rows.push(row);
  }
  return rows;
};

/** What the page shows, from its reads and queries. */
const pageView = (
  input: PageInput,
  {
    actionsResult,
    filterOptionsResult,
    pending,
    selectedFilter,
  }: PageProjection
): ActivityPageView => {
  const { wallet } = input.reads;
  return projectActivityPageView({
    actionsResult,
    filterOptionsResult,
    pendingActions:
      selectedFilter === "pending" ? pendingRows(input, pending) : null,
    selectedFilter,
    walletStatus: resolveActivityPageWalletStatus({
      connectionStatus: wallet.connection.status,
      ready: wallet.ready,
    }),
  });
};

type ListState = PageState & Readonly<{ heldList: string | null }>;

/**
 * The newest action the list lets its parent select: null while it shows
 * none, or while the list is held back and its receipt must wait for it.
 */
const selectable = (
  input: PageInput,
  state: ListState,
  page: PageProjection
) => {
  const view = pageView(input, page);
  const held =
    state.heldList === page.listKey &&
    view.status !== "failed" &&
    view.status !== "connect-wallet";
  return { held, newest: held ? null : newestOf(view) };
};

/** Reloads the wallet's Activity; null without a wallet. */
const reloadOf = (wallet: WalletShare) => {
  const scope = walletScope(wallet);
  return scope === null
    ? null
    : ReloadActivity.make({ owner: walletScopeOwnerArgs(scope) }).pipe(
        Command.asNoop
      );
};

/**
 * Whether the feed's first and only page holds a confidential request
 * still awaiting its batch.
 */
const awaitsSettlement = (queries: ListedQueries & EnrichmentResults) => {
  const data = AsyncResult.value(queries.feed);
  if (Option.isNone(data) || queries.feed.waiting) return false;
  if (data.value.pages.length !== 1) return false;
  return feedEntries(queries).some((entry) => {
    if (entry._tag !== "yield") return false;
    const yieldDto = Option.getOrNull(
      Option.flatMap(
        Option.fromUndefinedOr(
          queries.yields.find(
            ({ args }) => args.yieldId === entry.action.yieldId
          )
        ),
        ({ result }) =>
          AsyncResult.value(enrichedYieldOpportunity(result, queries.providers))
      )
    );
    return (
      yieldDto !== null &&
      getConfidentialSettlement(yieldDto, entry.action)?._tag === "Awaiting"
    );
  });
};

type Presentation = Readonly<{
  /** The action shown selected. */
  highlight: ActivityTarget | null;
  configuration: WidgetConfig;
  externalProgress: ExternalProgressById;
  locale: string;
  now: DateTime.Utc | null;
  t: TFunction;
}>;

/** The filter chips: one filter is always on. */
const FilterChips = (
  h: Html.H<typeof Msg.Type>,
  {
    options,
    selectedFilter,
    t,
  }: Readonly<{
    options: ReadonlyArray<ActivityFilterOption>;
    selectedFilter: ActivityFilter;
    t: TFunction;
  }>
) =>
  ChipGroup(h, {
    label: t("activity.filters.label"),
    options: options.map(({ filter, count }) => ({
      value: filter,
      label: t(`activity.filters.${filter}`),
      count: count === null ? undefined : String(count),
    })),
    value: [selectedFilter],
    // Choosing a chip switches to it.
    onChange: (next) =>
      Msg.SelectedFilter({
        filter:
          next.find((filter) => filter !== selectedFilter) ?? selectedFilter,
      }),
  });

/** Borrow's actions failed to load; what loaded stays listed under it. */
const borrowUnavailableNotice = (h: Html.H<typeof Msg.Type>, t: TFunction) =>
  Notice(h, {
    tone: "warning",
    testId: "activity-borrow-unavailable",
    body: t("activity.borrow_unavailable"),
    actions: [
      Button(h, {
        size: "sm",
        label: t("shared.retry"),
        onPress: Msg.PressedRetry(),
      }),
    ],
  });

/**
 * The count of rows shown while more remain, and the list under a sticky
 * header per day. Each filter's list starts at its top: it is a new list,
 * not a scrolled one.
 */
const readyList = (
  h: Html.H<typeof Msg.Type>,
  view: Extract<ActivityPageView, { status: "ready" }>,
  { configuration, externalProgress, locale, now, t, highlight }: Presentation
) => {
  // Once every action is on screen the count says nothing the list does not.
  const showsCount =
    view.pagination.status !== "complete" && view.showingCount < view.total;
  const presentationTime =
    now === null ? null : { now, timeZone: DateTime.zoneMakeLocal() };
  const row = (item: ActivityActionItem) => {
    const target = activityTargetOf(item);
    return ActionRow(h, {
      action: item,
      configuration,
      externalProgress,
      locale,
      presentationTime,
      selected:
        highlight !== null &&
        highlight._tag === target._tag &&
        highlight.actionId === target.actionId,
      t,
      onPress:
        target._tag === "yield"
          ? Msg.PressedYieldAction({ actionId: target.actionId })
          : Msg.PressedBorrowAction({ actionId: target.actionId }),
    });
  };
  const list = {
    key: view.selectedFilter,
    label: t("activity.list_label"),
    getKey: (item: ActivityActionItem) => `${item._tag}:${item.actionData.id}`,
    hasMore:
      view.pagination.status === "idle" ||
      view.pagination.status === "loading-more",
    loadingMore: view.pagination.status === "loading-more",
    loadingMoreLabel: t("activity.loading_more"),
    onEndReached: Msg.PressedLoadMore(),
    estimateSize: 72,
    maxHeight: "lg",
    grow: true,
    renderItem: row,
  } as const;
  const dayLabel = (day: ActivityDayLabel) => {
    switch (day._tag) {
      case "today":
        return t("activity.groups.today");
      case "yesterday":
        return t("activity.groups.yesterday");
      case "date":
        return day.label;
    }
  };
  // Days need the presentation zone; until it is known the feed is one run.
  const rows =
    presentationTime === null
      ? VirtualList(h, { ...list, items: view.actions })
      : VirtualList(h, {
          ...list,
          groups: groupActivityActionsByDay({
            actions: view.actions,
            locale,
            presentationTime,
          }).map(({ day, items, key }) => ({
            items,
            key,
            label: dayLabel(day),
          })),
          stickyHeaders: true,
        });
  const notice = view.borrowUnavailable && borrowUnavailableNotice(h, t);
  if (view.actions.length === 0 && notice) return notice;
  return view.actions.length > 0
    ? Stack(h, { grow: true, gap: 8 }).children(
        notice,
        showsCount &&
          Stack(h, { direction: "row", justify: "end" }).children(
            Text(h, { variant: "caption", tone: "muted" }).children(
              t("activity.showing_count", {
                showing: view.showingCount,
                total: view.total,
              })
            )
          ),
        rows,
        view.pagination.status === "load-more-failed" &&
          Stack(h, { align: "stretch", justify: "center" })
            .attr("data-testid", "activity-load-more-error")
            .children(
              ErrorState(h, {
                title: t("activity.load_failed_title"),
                body: t("shared.load_failed_description"),
                action: {
                  label: t("shared.retry"),
                  onPress: Msg.PressedLoadMore(),
                },
              })
            )
      )
    : EmptyState(h, {
        testId: "activity-filter-empty",
        icon: "HistoryIcon",
        title: t("activity.filter_empty_title"),
      });
};

/** The Activity tab, with the Commands it runs. */
export const ActivityPage = Component.provide(ActivityPageNoDeps, [
  ReloadActivity.layer,
  PrefetchFeeds.layer,
]);
