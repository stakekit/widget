import type { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";
import { activityHistoryArgs } from "../../../queries/activity-history/activity-history.ts";
import {
  type ActivityFeedFilter,
  feedStatuses,
  getActivityFilterSources,
} from "./filters.ts";

/**
 * A feed's args: the Yield and Borrow actions a filter reads, in the
 * statuses the feed shows; one that reads neither, such as Borrow's with
 * Borrow off, holds nothing. A host wallet that tracks External Requests adds
 * the cancelled ones. None without a wallet.
 */
export const feedArgs = (
  scope: WalletScopeKey | null,
  filter: ActivityFeedFilter,
  borrowEnabled: boolean,
  tracksExternalRequests: boolean
) => {
  const { includeBorrow, includeYield, yieldTypes } = getActivityFilterSources(
    filter,
    borrowEnabled
  );
  return scope === null
    ? undefined
    : activityHistoryArgs({
        includeBorrow,
        includeExternalCancellations: tracksExternalRequests,
        includeYield,
        scope,
        statuses: feedStatuses,
        yieldTypes: yieldTypes ?? [],
      });
};
