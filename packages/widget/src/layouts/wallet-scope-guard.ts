import {
  sameWalletScopeOwner,
  type WalletScopeKey,
} from "../domain/wallet/wallet-scope.ts";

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
