/**
 * Warming the Manage and Activity tabs (the old `tabResourcesPrefetchAtom`):
 * once a wallet is connected and the landing tab has what it shows first,
 * the Layout shell prefetches the Manage positions and the Activity "All"
 * feed, so switching to either tab paints from the cache.
 */
import { Effect, Stream } from "effect";
import { type Query, Subscription } from "effect/ui";

import { ActionStatus } from "#legacy/domain/action/rules.ts";
import { getActivityActionCapabilities } from "#legacy/domain/activity/action-capabilities.ts";
import type { WalletScopeKey } from "#legacy/domain/wallet/wallet-scope.ts";

import {
  ActivityHistory,
  activityHistoryArgs,
} from "../queries/activity-history/activity-history.ts";
import { walletScopeOwnerArgs } from "../queries/conventions.ts";
import { YieldPositions } from "../queries/yield-positions/yield-positions.ts";
import { borrowRoutes, yieldRoutes } from "../services/navigation/routes.ts";

/** The tab a route belongs to, as far as warming goes. */
export type TabPrefetchLanding =
  | "activity"
  | "borrow"
  | "earn"
  | "manage"
  | "other";

const isUnder = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

/** The tab of a route's path; Borrow positions are Manage's. */
export const tabPrefetchLanding = (pathname: string): TabPrefetchLanding => {
  if (isUnder(pathname, yieldRoutes.Activity.path)) return "activity";
  if (isUnder(pathname, borrowRoutes.Borrow.path)) return "borrow";
  if (isUnder(pathname, yieldRoutes.Positions.path)) return "manage";
  if (pathname === yieldRoutes.Earn.path) return "earn";
  return "other";
};

/**
 * Whether to warm the tabs: with a wallet, on Manage or Activity at once,
 * on Earn once its token catalog is ready, on Borrow once its markets are,
 * and never elsewhere.
 */
export const shouldWarmTabs = ({
  borrowMarketsReady,
  earnTokensReady,
  hasScope,
  landing,
}: {
  readonly borrowMarketsReady: boolean;
  readonly earnTokensReady: boolean;
  readonly hasScope: boolean;
  readonly landing: TabPrefetchLanding;
}): boolean => {
  if (!hasScope) return false;
  switch (landing) {
    case "earn":
      return earnTokensReady;
    case "borrow":
      return borrowMarketsReady;
    case "manage":
    case "activity":
      return true;
    case "other":
      return false;
  }
};

/** The statuses the Activity feed shows. */
const feedStatuses = Object.values(ActionStatus).filter(
  (status) => getActivityActionCapabilities(status).visibleInFeed
);

/**
 * Prefetches the Wallet Scope's Manage positions and its Activity "All"
 * feed (Borrow actions too when Borrow is on). Filter chips wait until
 * Activity opens.
 */
export const warmTabs = ({
  borrowEnabled,
  scope,
}: {
  readonly borrowEnabled: boolean;
  readonly scope: WalletScopeKey;
}): Effect.Effect<
  void,
  never,
  ActivityHistory | YieldPositions | Query.Cache
> =>
  Effect.all(
    [
      YieldPositions.prefetch(walletScopeOwnerArgs(scope)),
      ActivityHistory.prefetch(
        activityHistoryArgs({
          includeBorrow: borrowEnabled,
          includeYield: true,
          scope,
          statuses: feedStatuses,
        })
      ),
    ],
    { discard: true }
  );

/**
 * The Layout shell's tab warming: runs `warmTabs` once per Wallet Scope while
 * `shouldWarmTabs` holds. The wallet Feature (14) supplies the scope; Earn
 * (17) and Borrow (25) say when their first data is ready.
 */
export const tabWarming = ({
  borrowEnabled,
  scope,
  ...gate
}: Readonly<{
  borrowEnabled: boolean;
  scope: WalletScopeKey | undefined;
  borrowMarketsReady: boolean;
  earnTokensReady: boolean;
  landing: TabPrefetchLanding;
}>) =>
  scope !== undefined && shouldWarmTabs({ ...gate, hasScope: true })
    ? [
        Subscription.make(
          "warm-tabs",
          [scope.network, scope.address, borrowEnabled],
          () =>
            Stream.fromEffect(warmTabs({ borrowEnabled, scope })).pipe(
              Stream.drain
            )
        ),
      ]
    : [];
