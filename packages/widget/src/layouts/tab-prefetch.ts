/**
 * Warming the Manage and Activity tabs (the old `tabResourcesPrefetchAtom`):
 * once a wallet is connected and the landing tab has what it shows first,
 * the Layout shell prefetches the Manage positions and the Activity "All"
 * feed, so switching to either tab paints from the cache.
 */
import { Effect, Stream } from "effect";
import { type Query, Subscription } from "effect/ui";

import type { WalletScopeKey } from "../domain/wallet/wallet-scope.ts";
import { feedArgs } from "../features/activity/index.ts";
import { ActivityHistory } from "../queries/activity-history/activity-history.ts";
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

/**
 * The tab of a route's printed path, its search aside; Borrow positions are
 * Manage's.
 */
export const tabPrefetchLanding = (path: string): TabPrefetchLanding => {
  const [pathname = path] = path.split("?", 1);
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

/**
 * Prefetches the Wallet Scope's Manage positions and its Activity "All"
 * feed, as Activity reads it. Filter chips wait until Activity opens.
 */
export const warmTabs = ({
  borrowEnabled,
  scope,
  tracksExternalRequests,
}: {
  readonly borrowEnabled: boolean;
  readonly scope: WalletScopeKey;
  readonly tracksExternalRequests: boolean;
}): Effect.Effect<
  void,
  never,
  ActivityHistory | YieldPositions | Query.Cache
> => {
  const feed = feedArgs(scope, "all", borrowEnabled, tracksExternalRequests);
  return Effect.all(
    [
      YieldPositions.prefetch(walletScopeOwnerArgs(scope)),
      feed === undefined ? Effect.void : ActivityHistory.prefetch(feed),
    ],
    { discard: true }
  );
};

/**
 * The Layout shell's tab warming: runs `warmTabs` once per Wallet Scope while
 * `shouldWarmTabs` holds. The wallet Feature (14) supplies the scope; Earn
 * (17) and Borrow (25) say when their first data is ready.
 */
export const tabWarming = ({
  borrowEnabled,
  scope,
  tracksExternalRequests,
  ...gate
}: Readonly<{
  borrowEnabled: boolean;
  scope: WalletScopeKey | undefined;
  tracksExternalRequests: boolean;
  borrowMarketsReady: boolean;
  earnTokensReady: boolean;
  landing: TabPrefetchLanding;
}>) =>
  scope !== undefined && shouldWarmTabs({ ...gate, hasScope: true })
    ? [
        Subscription.make(
          "warm-tabs",
          [scope.network, scope.address, borrowEnabled, tracksExternalRequests],
          () =>
            Stream.fromEffect(
              warmTabs({ borrowEnabled, scope, tracksExternalRequests })
            ).pipe(Stream.drain)
        ),
      ]
    : [];
