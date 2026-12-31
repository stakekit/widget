/**
 * How Activity reads the External Requests of the connected wallet
 * (ExternalRequests): which wait in the host and which are ready to
 * continue, with the host's progress where the host shared it.
 */
import { DateTime } from "effect";

import {
  isContinuableYieldAction,
  nextYieldStep,
} from "../../../domain/activity/action-capabilities.ts";
import type { YieldAction } from "../../../domain/earn/action-models.ts";
import type { WalletScopeOwner } from "../../../domain/wallet/wallet-scope.ts";
import type { ExternalRequestsSnapshot } from "../../../services/external-requests/external-requests.ts";

/** The host's progress on its requests, by Yield transaction id. */
export type ExternalProgressById = ExternalRequestsSnapshot["progress"];

/**
 * Where an action stands with its External Request: the host waits for
 * approvals, the host approved it but has not broadcast it, or its next
 * step is ready to continue. Null for anything else.
 */
type ExternalRequestStage =
  | "awaiting_approval"
  | "awaiting_broadcast"
  | "ready_to_continue";

/** No progress shared by the host. */
export const noExternalProgress: ExternalProgressById = new Map();

/** Where the host holds the action's next step; null when it holds none. */
export const awaitingExternalStage = (
  action: YieldAction,
  progress: ExternalProgressById,
  now: DateTime.Utc
): Extract<
  ExternalRequestStage,
  "awaiting_approval" | "awaiting_broadcast"
> | null => {
  const next = nextYieldStep(action, now);
  if (next._tag !== "AwaitingExternal") return null;
  return progress.get(next.transaction.id)?.approved === true
    ? "awaiting_broadcast"
    : "awaiting_approval";
};

const externalRequestStage = (
  action: YieldAction,
  owner: WalletScopeOwner,
  progress: ExternalProgressById,
  now: DateTime.Utc
): ExternalRequestStage | null =>
  awaitingExternalStage(action, progress, now) ??
  (isContinuableYieldAction(action, owner, now) ? "ready_to_continue" : null);

/**
 * The actions the Pending filter lists, newest first: those the host holds
 * and those ready to continue.
 */
export const pendingExternalActions = (
  snapshot: ExternalRequestsSnapshot,
  owner: WalletScopeOwner,
  now: DateTime.Utc
): ReadonlyArray<YieldAction> =>
  snapshot.actions
    .filter(
      (action) =>
        externalRequestStage(action, owner, snapshot.progress, now) !== null
    )
    .toSorted(
      (left, right) =>
        DateTime.toEpochMillis(right.createdAt) -
        DateTime.toEpochMillis(left.createdAt)
    );

/** How many of the wallet's actions wait in the host, and how many can continue. */
export const countExternalRequests = (
  snapshot: ExternalRequestsSnapshot,
  owner: WalletScopeOwner,
  now: DateTime.Utc
) => {
  let pending = 0;
  let ready = 0;
  for (const action of snapshot.actions) {
    switch (externalRequestStage(action, owner, snapshot.progress, now)) {
      case "awaiting_approval":
      case "awaiting_broadcast":
        pending += 1;
        break;
      case "ready_to_continue":
        ready += 1;
        break;
      case null:
        break;
    }
  }
  return { pending, ready, total: pending + ready };
};
