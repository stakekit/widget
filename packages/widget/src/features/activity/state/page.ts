import { Duration, Effect, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import type { YieldAction } from "../../../domain/earn/action-models";
import { activityCountResourceAtom } from "../../../resources/activity-history/activity-history";
import { widgetConfigAtom } from "../../../runtime/widget-config";
import { toPresentable } from "../../../shared/effect/async-result";
import { presentationClockAtom } from "../../../shared/effect/presentation-clock";
import {
  walletConfigResultAtom,
  walletConnectionStateAtom,
  walletScopeAtom,
} from "../../wallet/index";
import type { ActivityActionItem } from "../model/activity-action";
import { getActivitySettlement } from "../model/activity-action-list-item";
import {
  noActivityEnrichmentFacts,
  projectYieldActivityItem,
} from "../model/activity-enrichment";
import { pendingExternalActions } from "../model/external-requests";
import {
  type ActivityFilter,
  getActivityFeedFilter,
  withPendingFilterOption,
} from "../model/filters";
import {
  type ActivityPageView,
  getVisibleFilterOptions,
  needsNextOtherPage,
  projectActivityPageView,
  resolveActivityPageFilter,
  resolveActivityPageWalletStatus,
} from "../model/page-view";
import {
  ActivityEnrichmentKey,
  activityEnrichmentFactsAtom,
} from "./enrichment";
import {
  externalRequestsAtom,
  tracksExternalRequestsAtom,
} from "./external-requests";
import {
  ActivityActionsKey,
  ActivityFilterOptionsKey,
  activityActionsPullAtom,
  activityFilterAtom,
  activityFilterChoiceAtom,
  activityFilterOptionsAtom,
  getActivityHistoryKey,
  loadMoreActivityActionsAtom,
} from "./page-resources";

// The API records a batch's settlement on the provider's schedule. Only the
// feed the Activity page shows polls, and only while a confidential request in
// it still awaits one; prefetched and other filters' feeds do not. A refresh
// reloads the feed from its first page, so polling stops once the user has
// loaded older pages rather than discarding them every minute.
const settlementRefreshInterval = Duration.minutes(1);

/**
 * Refreshes a feed a minute after it settles on a request still awaiting its
 * settlement. Without an idle lifetime it ends the moment the page stops
 * reading its feed, and each refresh restarts the wait.
 */
const settlementRefreshAtom = Atom.family((key: ActivityActionsKey) =>
  Atom.make((get) => {
    const actions = activityActionsPullAtom(key);
    const actionsResult = get(actions);
    const awaitingSettlement =
      !actionsResult.waiting &&
      Option.exists(
        AsyncResult.value(actionsResult),
        ({ items }) =>
          items.length === 1 &&
          items.some((batch) =>
            batch.actions.some(
              (item) =>
                item._tag === "yield" &&
                getActivitySettlement(item)?._tag === "Awaiting"
            )
          )
      );
    return awaitingSettlement
      ? Effect.sleep(settlementRefreshInterval).pipe(
          Effect.andThen(Effect.sync(() => get.refresh(actions)))
        )
      : Effect.void;
  }).pipe(Atom.withLabel("activitySettlementRefreshAtom"))
);

/**
 * The actions the Pending filter lists, each in its newest copy: the feed's
 * rows already are, for those it holds.
 */
const pendingActionsAtom = Atom.family((allActionsKey: ActivityActionsKey) =>
  Atom.make((get): ReadonlyArray<YieldAction> => {
    const requests = get(externalRequestsAtom);
    const presentationTime = get(presentationClockAtom);
    if (!requests || !presentationTime) return [];
    const listed = new Map<string, YieldAction>();
    const feed = AsyncResult.value(get(activityActionsPullAtom(allActionsKey)));
    for (const batch of Option.isSome(feed) ? feed.value.items : []) {
      for (const item of batch.actions) {
        if (item._tag === "yield") {
          listed.set(item.actionData.id, item.actionData);
        }
      }
    }
    return pendingExternalActions(
      {
        ...requests,
        actions: requests.actions.map(
          (action) => listed.get(action.id) ?? action
        ),
      },
      presentationTime.now
    );
  }).pipe(Atom.withLabel("activityPendingActionsAtom"))
);

/**
 * The Pending filter's rows, each once the facts it needs are known, or have
 * failed: a request the wallet holds never goes missing for lack of them. Null
 * until any row is. Each action has its own facts, so a new one never hides
 * the rows already shown.
 */
const pendingItemsAtom = Atom.family((allActionsKey: ActivityActionsKey) =>
  Atom.make((get): ReadonlyArray<ActivityActionItem> | null => {
    const { scope } = allActionsKey;
    if (!scope) return [];
    const actions = get(pendingActionsAtom(allActionsKey));
    const items = actions.flatMap(
      (action): ReadonlyArray<ActivityActionItem> => {
        const result = get(
          activityEnrichmentFactsAtom(
            new ActivityEnrichmentKey([{ _tag: "yield", action }])
          )
        );
        const facts = Option.getOrElse(AsyncResult.value(result), () =>
          AsyncResult.isFailure(result) ? noActivityEnrichmentFacts : null
        );
        return facts ? [projectYieldActivityItem(action, scope, facts)] : [];
      }
    );
    return actions.length > 0 && items.length === 0 ? null : items;
  }).pipe(Atom.withLabel("activityPendingItemsAtom"))
);

// Other finds its actions in the All feed, which the API cannot filter for
// them, so it loads the feed's next page until it has found them all. The
// load waits a turn: an atom cannot write while it is being read.
const otherPagesLoaderAtom = Atom.make((get) => {
  const resources = resolveActivityPageResources(get);
  return needsNextOtherPage({
    actionsResult: get(resources.actions),
    filterOptionsResult: resources.filterOptionsResult,
    selectedFilter: resources.selectedFilter,
  })
    ? Effect.yieldNow.pipe(
        Effect.andThen(
          Effect.sync(() =>
            get.set(
              loadMoreActivityActionsAtom(resources.actionsKey),
              undefined
            )
          )
        )
      )
    : Effect.void;
}).pipe(Atom.withLabel("activityOtherPagesLoaderAtom"));

export const activityPageViewAtom = Atom.make((context) => {
  const walletStatus = resolveActivityPageWalletStatus({
    configResult: context(walletConfigResultAtom),
    connectionStatus: context(walletConnectionStateAtom).status,
  });

  if (walletStatus !== "connected") {
    return { status: walletStatus } satisfies ActivityPageView;
  }

  const resources = resolveActivityPageResources(context);
  // Reading the upkeep keeps it running while the page shows this feed.
  context(settlementRefreshAtom(resources.actionsKey));
  context(otherPagesLoaderAtom);

  return projectActivityPageView({
    actionsResult: context(resources.actions),
    filterOptionsResult: resources.filterOptionsResult,
    pendingActions:
      resources.selectedFilter === "pending"
        ? context(pendingItemsAtom(resources.allActionsKey))
        : null,
    selectedFilter: resources.selectedFilter,
    walletStatus,
  });
}).pipe(Atom.withLabel("activityPageViewAtom"));

function resolveActivityPageResources(context: Atom.FnContext) {
  const scope = context(walletScopeAtom);
  const { borrowEnabled } = context(widgetConfigAtom);
  const tracksExternalRequests = context(tracksExternalRequestsAtom);
  const actionsKeyFor = (filter: ActivityFilter) =>
    new ActivityActionsKey({
      borrowEnabled,
      filter: getActivityFeedFilter(filter),
      scope,
      tracksExternalRequests,
    });
  const allActionsKey = actionsKeyFor("all");
  const filterOptions = activityFilterOptionsAtom(
    new ActivityFilterOptionsKey({
      borrowEnabled,
      scope,
      tracksExternalRequests,
    })
  );
  const allHistoryKey = getActivityHistoryKey(allActionsKey);
  const pendingCount = context(pendingActionsAtom(allActionsKey)).length;
  const allCount =
    pendingCount > 0 && allHistoryKey
      ? Option.getOrElse(
          AsyncResult.value(
            context(activityCountResourceAtom.local(allHistoryKey))
          ),
          () => 0
        )
      : 0;
  const filterOptionsResult = AsyncResult.map(
    context(filterOptions),
    (options) => withPendingFilterOption({ allCount, options, pendingCount })
  );
  const selectedFilter = resolveActivityPageFilter({
    filterOptionsResult,
    selectedFilter: context(activityFilterAtom),
  });
  const actionsKey = actionsKeyFor(selectedFilter);
  const actions = activityActionsPullAtom(actionsKey);

  for (const option of getVisibleFilterOptions(
    toPresentable(filterOptionsResult)
  )) {
    context(activityActionsPullAtom(actionsKeyFor(option.filter)));
  }

  return {
    actions,
    actionsKey,
    allActionsKey,
    filterOptions,
    filterOptionsResult,
    selectedFilter,
  } as const;
}

/** The filter Activity shows: the chosen one while its chip is offered. */
export const activityShownFilterAtom = Atom.make(
  (get) => resolveActivityPageResources(get).selectedFilter
).pipe(Atom.withLabel("activityShownFilterAtom"));

export const setActivityPageFilterAtom = Atom.fnSync(
  (filter: ActivityFilter, context) => {
    const { requestKey } = context(activityFilterChoiceAtom);
    context.set(activityFilterChoiceAtom, { filter, requestKey });
  },
  { initialValue: undefined }
).pipe(Atom.withLabel("setActivityPageFilterAtom"));

export const loadMoreActivityAtom = Atom.fnSync(
  (_input: undefined, context) => {
    const view = context(activityPageViewAtom);
    if (
      view.status !== "ready" ||
      (view.pagination.status !== "idle" &&
        view.pagination.status !== "load-more-failed")
    ) {
      return;
    }

    const resources = resolveActivityPageResources(context);
    context.set(loadMoreActivityActionsAtom(resources.actionsKey), undefined);
  },
  { initialValue: undefined }
).pipe(Atom.withLabel("loadMoreActivityAtom"));

export const retryActivityPageAtom = Atom.fnSync(
  (_input: undefined, context) => {
    if (context(activityPageViewAtom).status !== "failed") return;

    const resources = resolveActivityPageResources(context);
    context.refresh(resources.actions);
    context.refresh(resources.filterOptions);
  },
  { initialValue: undefined }
).pipe(Atom.withLabel("retryActivityPageAtom"));
