import { ActionStatus } from "../../../domain/action/rules.ts";
import { getActivityActionCapabilities } from "../../../domain/activity/action-capabilities.ts";
import type { ActivityActionsQuery } from "../../../domain/activity/query.ts";
import type { YieldCategory } from "../../../domain/earn/contract.ts";
import {
  getApiYieldTypesForYieldCategory,
  getYieldCategory,
} from "../../../domain/earn/yield.ts";
import type { ActivityCounts } from "../../../queries/activity-history/activity-history.ts";
import type { ActivityActionItem } from "./activity-action.ts";

/** The statuses the Activity feed shows. */
export const feedStatuses = Object.values(ActionStatus).filter(
  (status) => getActivityActionCapabilities(status).visibleInFeed
);

export type ActivityFilterCategory = YieldCategory | "borrow";

/** A filter the API reads as a feed of its own. */
export type ActivityFeedFilter = "all" | ActivityFilterCategory;

/**
 * `other` holds what no category counts: Yield actions whose yield is gone or
 * has no category. The API cannot query them, so it reads the All feed.
 * `pending` holds the wallet's External Requests: those the host still holds
 * and those ready to continue, as ExternalRequests tracks them.
 */
export type ActivityFilter = ActivityFeedFilter | "other" | "pending";

export type ActivityFilterOption = {
  /** Null when Borrow's part of the count failed to load. */
  readonly count: number | null;
  readonly filter: ActivityFilter;
};

export const activityFilterCategories = [
  "stake",
  "defi",
  "rwa",
  "borrow",
] as const satisfies ReadonlyArray<ActivityFilterCategory>;

/** Whether a feed holds actions, or may: Borrow's count failed to load. */
export const mayHoldActivity = ({ yield: ofYield, borrow }: ActivityCounts) =>
  ofYield > 0 || borrow !== 0;

/** A feed's whole count; null when Borrow's part failed to load. */
export const totalActivity = ({ yield: ofYield, borrow }: ActivityCounts) =>
  borrow === null ? null : ofYield + borrow;

/** The feed a filter shows its actions from. */
export const getActivityFeedFilter = (
  filter: ActivityFilter
): ActivityFeedFilter =>
  filter === "other" || filter === "pending" ? "all" : filter;

/**
 * The chips with Pending first after All while External Requests are
 * pending or ready, All included even when no category tells actions apart.
 */
export const withPendingFilterOption = ({
  allCount,
  options,
  pendingCount,
}: {
  readonly allCount: number | null;
  readonly options: ReadonlyArray<ActivityFilterOption>;
  readonly pendingCount: number;
}): ReadonlyArray<ActivityFilterOption> => {
  if (pendingCount <= 0) return options;
  const [all, ...categories] =
    options.length > 0
      ? options
      : [{ count: allCount, filter: "all" as const }];
  return [
    ...(all === undefined ? [] : [all]),
    { count: pendingCount, filter: "pending" },
    ...categories,
  ];
};

/** Whether no category counts an action, so the Other filter shows it. */
export const isUncategorizedActivityAction = (
  item: ActivityActionItem
): boolean =>
  item._tag === "yield" &&
  (item.yieldData === null || getYieldCategory(item.yieldData) === null);

/**
 * The chips: All, then each category with actions, then Other with the Yield
 * actions the categories leave of All, so the counts add up. A count Borrow's
 * failure leaves unknown keeps its chip, without a number. With no category
 * to tell apart, there is nothing to filter and no chip shows.
 */
export const projectActivityFilterOptions = ({
  allCounts,
  categoryCounts,
}: {
  readonly allCounts: ActivityCounts;
  readonly categoryCounts: ReadonlyArray<{
    readonly counts: ActivityCounts;
    readonly filter: ActivityFilterCategory;
  }>;
}): ReadonlyArray<ActivityFilterOption> => {
  const visible = categoryCounts.filter(({ counts }) =>
    mayHoldActivity(counts)
  );
  if (!mayHoldActivity(allCounts) || visible.length === 0) return [];

  const otherCount =
    allCounts.yield -
    visible.reduce((sum, { counts }) => sum + counts.yield, 0);

  return [
    { count: totalActivity(allCounts), filter: "all" },
    ...visible.map(({ counts, filter }) => ({
      count: totalActivity(counts),
      filter,
    })),
    ...(otherCount > 0
      ? [{ count: otherCount, filter: "other" as const }]
      : []),
  ];
};

/** Which Activity sources a feed reads; Borrow is read only when enabled. */
export type ActivityFilterSources = {
  readonly includeBorrow: boolean;
  readonly includeYield: boolean;
  readonly yieldTypes: ActivityActionsQuery["yieldTypes"];
};

export const getActivityFilterSources = (
  filter: ActivityFeedFilter,
  borrowEnabled: boolean
): ActivityFilterSources => {
  switch (filter) {
    case "all":
      return {
        includeBorrow: borrowEnabled,
        includeYield: true,
        yieldTypes: undefined,
      };
    case "borrow":
      return {
        includeBorrow: borrowEnabled,
        includeYield: false,
        yieldTypes: undefined,
      };
    default:
      return {
        includeBorrow: false,
        includeYield: true,
        yieldTypes: getApiYieldTypesForYieldCategory(filter),
      };
  }
};
