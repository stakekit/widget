import { Array as EArray, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import type { NormalizedWalletState } from "../../../services/wallet/wallet-state.ts";
import {
  type Presentable,
  toPresentable,
} from "../../../shared/effect/async-result.ts";
import type { ActivityActionItem } from "./activity-action.ts";
import {
  type ActivityFilter,
  type ActivityFilterOption,
  isUncategorizedActivityAction,
} from "./filters.ts";

export type ActivityPageWalletStatus =
  | "connect-wallet"
  | "connected"
  | "connecting";

/** One loaded page of the Activity feed, its actions enriched. */
export type ActivityActionsBatch = {
  readonly actions: ReadonlyArray<ActivityActionItem>;
  /** Borrow actions failed to load, on this page or an earlier one. */
  readonly borrowUnavailable: boolean;
  readonly hasNextPage: boolean;
  readonly total: number;
};

type ActivityActionsValue = {
  readonly done: boolean;
  readonly items: ReadonlyArray<ActivityActionsBatch>;
};

/** The feed's pages as its pull resource reports them. */
export type ActivityActionsResult<E> = AsyncResult.AsyncResult<
  ActivityActionsValue,
  E
>;

export type ActivityFilterOptionsResult<E> = AsyncResult.AsyncResult<
  ReadonlyArray<ActivityFilterOption>,
  E
>;

type ActivityPagePagination =
  | { readonly status: "complete" }
  | { readonly status: "idle" }
  | { readonly status: "loading-more" }
  | { readonly status: "load-more-failed" };

type ActivityPageReadyView = {
  readonly actions: Array<ActivityActionItem>;
  /**
   * The filter lists Borrow actions, and they or their count failed to load:
   * never an empty state.
   */
  readonly borrowUnavailable: boolean;
  readonly filterOptions: Array<ActivityFilterOption>;
  readonly pagination: ActivityPagePagination;
  readonly selectedFilter: ActivityFilter;
  readonly showingCount: number;
  readonly status: "ready";
  readonly total: number;
};

export type ActivityPageView =
  | { readonly status: "connect-wallet" }
  | { readonly status: "connecting" }
  | { readonly status: "empty" }
  | { readonly status: "failed" }
  | { readonly status: "loading" }
  | ActivityPageReadyView;

/** Until the wallets have started, a disconnected wallet is still connecting. */
export const resolveActivityPageWalletStatus = ({
  connectionStatus,
  ready,
}: {
  readonly connectionStatus: NormalizedWalletState["status"];
  /** Whether the wallets have started. */
  readonly ready: boolean;
}): ActivityPageWalletStatus => {
  if (!ready || connectionStatus === "connecting") return "connecting";
  return connectionStatus === "connected" ? "connected" : "connect-wallet";
};

/**
 * The filter that shows: the one chosen while it lists anything, else All.
 * Pending goes by the requests themselves, which no count of the API's tells
 * of.
 */
export const resolveActivityPageFilter = <E>({
  filterOptionsResult,
  pendingCount = null,
  selectedFilter,
}: {
  readonly filterOptionsResult: ActivityFilterOptionsResult<E>;
  /** How many actions are pending; null while that isn't known. */
  readonly pendingCount?: number | null;
  readonly selectedFilter: ActivityFilter;
}): ActivityFilter => {
  if (selectedFilter === "pending") {
    return pendingCount === 0 ? "all" : "pending";
  }
  const options = toPresentable(filterOptionsResult);
  if (
    selectedFilter === "all" ||
    options._tag !== "Ready" ||
    options.refreshing ||
    Option.isSome(options.refreshFailure)
  ) {
    return selectedFilter;
  }

  return options.value.some((option) => option.filter === selectedFilter)
    ? selectedFilter
    : "all";
};

const getVisibleFilterOptions = <E>(
  options: Presentable<ReadonlyArray<ActivityFilterOption>, E>
): Array<ActivityFilterOption> =>
  options._tag === "Ready" ? [...options.value] : [];

/**
 * The actions a filter shows from its feed, whether the feed holds them all,
 * and how many there are. Other picks the uncategorized actions out of the
 * All feed and has them all only once the feed has no more pages: a yield
 * that failed to load reads as uncategorized here though the API counts it in
 * a category, so reaching Other's count does not mean none are left.
 */
const selectFilterActions = ({
  feed: { done, items: batches },
  filterOptions,
  selectedFilter,
}: {
  readonly feed: ActivityActionsValue;
  readonly filterOptions: ReadonlyArray<ActivityFilterOption>;
  readonly selectedFilter: ActivityFilter;
}): {
  readonly actions: Array<ActivityActionItem>;
  readonly complete: boolean;
  readonly total: number;
} => {
  const feedActions = EArray.flatMap(batches, (batch) => batch.actions);

  if (selectedFilter !== "other") {
    return {
      actions: feedActions,
      complete: done,
      total: done
        ? feedActions.length
        : (batches.at(-1)?.total ?? feedActions.length),
    };
  }

  const actions = feedActions.filter(isUncategorizedActivityAction);
  const otherCount =
    filterOptions.find((option) => option.filter === "other")?.count ?? 0;

  return {
    actions,
    complete: done,
    total: done ? actions.length : Math.max(otherCount, actions.length),
  };
};

/**
 * Whether the Other filter needs the All feed's next page: it has not found
 * all its actions yet, and no page is loading or failed to load.
 */
export const needsNextOtherPage = <E, F>({
  actionsResult,
  filterOptionsResult,
  selectedFilter,
}: {
  readonly actionsResult: ActivityActionsResult<E>;
  readonly filterOptionsResult: ActivityFilterOptionsResult<F>;
  readonly selectedFilter: ActivityFilter;
}): boolean =>
  selectedFilter === "other" &&
  AsyncResult.isSuccess(actionsResult) &&
  !actionsResult.waiting &&
  !selectFilterActions({
    feed: actionsResult.value,
    filterOptions: getVisibleFilterOptions(toPresentable(filterOptionsResult)),
    selectedFilter,
  }).complete;

const projectPagination = ({
  hasActions,
  hasNextPage,
  refreshFailed,
  refreshing,
}: {
  readonly hasActions: boolean;
  readonly hasNextPage: boolean;
  readonly refreshFailed: boolean;
  readonly refreshing: boolean;
}): ActivityPagePagination => {
  if (refreshing && hasActions) {
    return { status: "loading-more" };
  }

  if (refreshFailed && hasActions && hasNextPage) {
    return { status: "load-more-failed" };
  }

  return hasNextPage ? { status: "idle" } : { status: "complete" };
};

export const projectActivityPageView = <E, F>({
  actionsResult,
  filterOptionsResult,
  pendingActions,
  selectedFilter,
  walletStatus,
}: {
  readonly actionsResult: ActivityActionsResult<E>;
  readonly filterOptionsResult: ActivityFilterOptionsResult<F>;
  /**
   * What the Pending filter shows: the actions ExternalRequests holds whose
   * rows' facts are known; null while none can show yet.
   */
  readonly pendingActions: ReadonlyArray<ActivityActionItem> | null;
  readonly selectedFilter: ActivityFilter;
  readonly walletStatus: ActivityPageWalletStatus;
}): ActivityPageView => {
  if (walletStatus === "connect-wallet") {
    return { status: "connect-wallet" };
  }

  if (walletStatus === "connecting") {
    return { status: "connecting" };
  }

  if (selectedFilter === "pending") {
    if (pendingActions === null) return { status: "loading" };
    return {
      actions: [...pendingActions],
      // Only Yield actions go through External Requests.
      borrowUnavailable: false,
      filterOptions: getVisibleFilterOptions(
        toPresentable(filterOptionsResult)
      ),
      pagination: { status: "complete" },
      selectedFilter,
      showingCount: pendingActions.length,
      status: "ready",
      total: pendingActions.length,
    };
  }

  const history = toPresentable(actionsResult);
  if (history._tag === "Loading") return { status: "loading" };
  if (history._tag === "Failed") return { status: "failed" };

  const filterOptionsView = toPresentable(filterOptionsResult);
  const filterOptions = getVisibleFilterOptions(filterOptionsView);
  const { actions, complete, total } = selectFilterActions({
    feed: history.value,
    filterOptions,
    selectedFilter,
  });
  // Other reads the All feed but lists only Yield actions of it.
  const listsBorrow = selectedFilter === "all" || selectedFilter === "borrow";
  const borrowUnavailable =
    listsBorrow &&
    (history.value.items.some((batch) => batch.borrowUnavailable) ||
      filterOptions.some(({ count }) => count === null));
  const refreshFailed = Option.isSome(history.refreshFailure);
  // Other loads the All feed's pages on its own until it has all its actions.
  const refreshing =
    history.refreshing ||
    (selectedFilter === "other" && !complete && !refreshFailed);

  if (actions.length === 0 && refreshing) {
    return { status: "loading" };
  }

  if (actions.length === 0 && refreshFailed) {
    return { status: "failed" };
  }

  const hasReadyContent =
    actions.length > 0 ||
    borrowUnavailable ||
    filterOptions.length > 0 ||
    selectedFilter !== "all";

  if (!hasReadyContent && filterOptionsView._tag !== "Failed") {
    if (filterOptionsView._tag === "Loading" || filterOptionsView.refreshing) {
      return { status: "loading" };
    }
    if (Option.isNone(filterOptionsView.refreshFailure)) {
      return { status: "empty" };
    }
  }

  return {
    actions,
    borrowUnavailable,
    filterOptions,
    pagination: projectPagination({
      hasActions: actions.length > 0,
      hasNextPage: !complete,
      refreshFailed,
      refreshing,
    }),
    selectedFilter,
    showingCount: actions.length,
    status: "ready",
    total,
  };
};
