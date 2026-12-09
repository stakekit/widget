import { Schema } from "effect";

import {
  sameWalletScopeOwner,
  WalletScopeKey,
} from "#legacy/domain/wallet/wallet-scope.ts";

import { CompactRoute, DashboardRoute } from "./routes.ts";

export const WalletScopeSchema = Schema.declare(
  (value: unknown): value is WalletScopeKey => value instanceof WalletScopeKey
);

/**
 * A route that shows one wallet's data or acts for it, as today's
 * `WalletScopeRoute` guarded it: the routes of one `group` share the wallet
 * they started with, and leave for `fallback` without it.
 */
export type WalletGuardedRoute<R> = Readonly<{ group: string; fallback: R }>;

/**
 * Whether a guarded route stays: it keeps the owner it started with (the
 * first wallet scope seen on its group) and leaves for its fallback once the
 * wallet disconnects or another owner connects. A chain switch passing
 * through connecting, or a refresh of the owner's other addresses, keeps it.
 * Off guarded routes it holds no owner.
 */
export const guardWalletScope = <R>(
  guarded: WalletGuardedRoute<R> | undefined,
  owner: WalletScopeKey | null,
  scope: WalletScopeKey | null
): Readonly<{ owner: WalletScopeKey | null; leaveFor: R | null }> => {
  if (guarded === undefined) return { owner: null, leaveFor: null };
  const kept = owner ?? scope;
  const stays =
    kept !== null && scope !== null && sameWalletScopeOwner(kept, scope);
  return { owner: kept, leaveFor: stays ? null : guarded.fallback };
};

/** Whether two routes are guarded by the same wallet, so share its owner. */
export const sameWalletGuard = <R>(
  left: WalletGuardedRoute<R> | undefined,
  right: WalletGuardedRoute<R> | undefined
) => left !== undefined && left.group === right?.group;

const guards = <R>(
  groups: ReadonlyArray<
    Readonly<{ tags: ReadonlyArray<string>; group: string; fallback: R }>
  >
): Readonly<Record<string, WalletGuardedRoute<R>>> =>
  Object.fromEntries(
    groups.flatMap(({ tags, group, fallback }) =>
      tags.map((tag) => [tag, { group, fallback }] as const)
    )
  );

const earnFlow = ["EarnReview", "EarnSteps", "EarnComplete"] as const;
const positionRoutes = [
  "PositionDetails",
  "PositionSelectValidator",
  "PositionStakeReview",
  "PositionStakeSteps",
  "PositionStakeComplete",
  "PositionExitReview",
  "PositionExitSteps",
  "PositionExitComplete",
  "PositionManageReview",
  "PositionManageSteps",
  "PositionManageComplete",
] as const;
const actionRoutes = [
  "ActivityAction",
  "ActivityActionSteps",
  "ActivityActionComplete",
  "ActivityBorrowAction",
] as const;

/**
 * The Compact Layout's guarded routes: the stake flow and the position
 * pages leave for Earn, an action's details and continuation for Activity.
 */
export const compactWalletGuards: Readonly<
  Partial<Record<CompactRoute["_tag"], WalletGuardedRoute<CompactRoute>>>
> = guards<CompactRoute>([
  {
    tags: [...earnFlow, ...positionRoutes],
    group: "yield",
    fallback: CompactRoute.Earn(),
  },
  { tags: actionRoutes, group: "action", fallback: CompactRoute.Activity() },
]);

/**
 * The Dashboard Layout's guarded routes: the stake flow leaves for Earn, the
 * position pages for Manage, an action's details for Activity and the
 * Borrow flow for Borrow. A market position's page leaves by itself
 * (`BorrowPositionPage`).
 */
export const dashboardWalletGuards: Readonly<
  Partial<Record<DashboardRoute["_tag"], WalletGuardedRoute<DashboardRoute>>>
> = guards<DashboardRoute>([
  { tags: earnFlow, group: "earn", fallback: DashboardRoute.Earn() },
  {
    tags: positionRoutes,
    group: "position",
    fallback: DashboardRoute.Positions(),
  },
  { tags: actionRoutes, group: "action", fallback: DashboardRoute.Activity() },
  {
    tags: ["BorrowReview", "BorrowSteps", "BorrowComplete"],
    group: "borrow",
    fallback: DashboardRoute.Borrow(),
  },
]);
