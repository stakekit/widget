import { DateTime, Duration, Option, Schema } from "effect";

import {
  ActionStatus,
  type ActionStatus as ActionStatusValue,
  TransactionStatus,
} from "../action/rules.ts";
import type { ActionTransaction, YieldAction } from "../earn/action-models.ts";
import type { EarnYield } from "../earn/yield-schema.ts";
import {
  type WalletScopeKey,
  walletScopeOwnerKey,
} from "../wallet/wallet-scope.ts";

export type ActivityActionCapabilities = Readonly<{
  readonly visibleInFeed: boolean;
}>;

export const getActivityActionCapabilities = (
  status: ActionStatusValue
): ActivityActionCapabilities => {
  switch (status) {
    case ActionStatus.SUCCESS:
      return { visibleInFeed: true };
    case ActionStatus.WAITING_FOR_NEXT:
      return { visibleInFeed: true };
    case ActionStatus.FAILED:
      return { visibleInFeed: true };
    case ActionStatus.CANCELED:
    case ActionStatus.CREATED:
    case ActionStatus.PROCESSING:
    case ActionStatus.STALE:
      return { visibleInFeed: false };
  }
};

/** An External Request Outcome that ends the request without a broadcast. */
export type UnsuccessfulExternalStatus = Exclude<
  NonNullable<ActionTransaction["externalStatus"]>,
  "PENDING" | "BROADCASTED"
>;

/** The host's terminal outcomes, in the vocabulary Yield persists. */
export const externalOutcomeByHostStatus = {
  cancelled: "CANCELLED",
  expired: "EXPIRED",
  failed: "FAILED",
  rejected: "REJECTED",
} as const satisfies Record<
  Lowercase<UnsuccessfulExternalStatus>,
  UnsuccessfulExternalStatus
>;

/** The unsuccessful outcome the host reported for `transaction`, if any. */
export const unsuccessfulExternalStatus = (
  transaction: Pick<ActionTransaction, "externalStatus">
): UnsuccessfulExternalStatus | null => {
  const status = transaction.externalStatus;
  if (!status || status === "PENDING" || status === "BROADCASTED") return null;
  return status;
};

/**
 * Whether the host still holds `transaction` as an External Request: it
 * reported no outcome and Yield has no hash. Approval alone is still pending.
 */
export const isExternalRequestPending = (
  transaction: ActionTransaction
): boolean =>
  transaction.externalId !== undefined &&
  transaction.hash === null &&
  unsuccessfulExternalStatus(transaction) === null;

/** Whether any of the action's transactions went through an External Request. */
export const isExternallyExecutedYieldAction = (action: YieldAction): boolean =>
  action.transactions.some(
    (transaction) => transaction.externalId !== undefined
  );

/**
 * The action's next step at `now`, as far as signing goes:
 * - `Signable`: an unsent transaction with its payload, never handed to the
 *   host as an External Request, of an action waiting for it or processing,
 *   whose payload carries no expiry that has passed.
 * - `AwaitingExternal`: the host holds it, for an action that has not
 *   ended (a STALE action's request included); nothing may sign it again.
 * - `Expired`: it would be signable, but its payload expired (the deadline
 *   Yield read from it, or a TRON payload's own expiry); only a fresh Review
 *   builds a new one.
 * - `Unavailable`: nothing to sign: the action ended, the step was sent or
 *   failed, or its payload is missing.
 */
export type NextYieldStep =
  | {
      readonly _tag: "Signable";
      readonly transaction: ActionTransaction;
    }
  | {
      readonly _tag: "AwaitingExternal";
      readonly transaction: ActionTransaction;
    }
  | {
      readonly _tag: "Expired";
      readonly transaction: ActionTransaction;
    }
  | { readonly _tag: "Unavailable" };

const unavailable: NextYieldStep = { _tag: "Unavailable" };

// Steps run in `stepIndex` order; the API does not guarantee array order.
const byStep = (left: ActionTransaction, right: ActionTransaction) =>
  (left.stepIndex ?? Number.MAX_SAFE_INTEGER) -
    (right.stepIndex ?? Number.MAX_SAFE_INTEGER) ||
  DateTime.toEpochMillis(left.createdAt) -
    DateTime.toEpochMillis(right.createdAt);

/**
 * The payload expiry the widget reads itself: a TRON transaction's
 * `raw_data.expiration`, in epoch milliseconds, as an object or JSON.
 */
const TronExpiry = Schema.Struct({
  raw_data: Schema.Struct({ expiration: Schema.Finite }),
});
const decodeTronExpiry = Schema.decodeUnknownOption(
  Schema.Union([TronExpiry, Schema.fromJsonString(TronExpiry)])
);

/**
 * Whether the step's payload expired by `now`: Yield's `expiresAt` (the
 * deadline its calldata carries) or a TRON payload's own expiry passed.
 * Unknown is not expired.
 */
const isPayloadExpired = (
  { expiresAt, unsignedTransaction }: ActionTransaction,
  now: DateTime.Utc
) =>
  (expiresAt !== undefined && !DateTime.isGreaterThan(expiresAt, now)) ||
  Option.match(decodeTronExpiry(unsignedTransaction), {
    onNone: () => false,
    onSome: ({ raw_data }) =>
      raw_data.expiration <= DateTime.toEpochMillis(now),
  });

export const nextYieldStep = (
  action: YieldAction,
  now: DateTime.Utc
): NextYieldStep => {
  const signing =
    action.status === ActionStatus.WAITING_FOR_NEXT ||
    action.status === ActionStatus.PROCESSING;
  if (
    !signing &&
    action.status !== ActionStatus.CREATED &&
    action.status !== ActionStatus.STALE
  ) {
    return unavailable;
  }
  const next = action.transactions
    .filter(
      ({ status }) =>
        status !== TransactionStatus.CONFIRMED &&
        status !== TransactionStatus.SKIPPED
    )
    .toSorted(byStep)[0];
  if (next === undefined) return unavailable;
  if (isExternalRequestPending(next)) {
    return { _tag: "AwaitingExternal", transaction: next };
  }
  if (
    !signing ||
    next.externalId !== undefined ||
    next.externalStatus !== undefined ||
    (next.status !== TransactionStatus.CREATED &&
      next.status !== TransactionStatus.WAITING_FOR_SIGNATURE)
  ) {
    return unavailable;
  }
  if (next.unsignedTransaction == null) {
    return next.network === "solana" &&
      next.error === "Recent blockhash expired; create a new action"
      ? { _tag: "Expired", transaction: next }
      : unavailable;
  }
  return isPayloadExpired(next, now)
    ? { _tag: "Expired", transaction: next }
    : { _tag: "Signable", transaction: next };
};

/**
 * Whether Activity offers Continue: the action waits for its next step and
 * no External Request holds that step. An action an External Request ran
 * continues for as long as its next step is valid; any other only within
 * seven days of its creation.
 */
export const isContinuableYieldAction = (
  action: YieldAction,
  now: DateTime.Utc
): boolean => {
  if (action.status !== ActionStatus.WAITING_FOR_NEXT) return false;
  const next = nextYieldStep(action, now);
  if (isExternallyExecutedYieldAction(action)) return next._tag === "Signable";
  return (
    next._tag !== "AwaitingExternal" &&
    Duration.isLessThan(
      DateTime.distance(action.createdAt, now),
      Duration.hours(168)
    )
  );
};

export const isActivityActionOwnedByScope = ({
  action,
  scope,
  yieldData,
}: {
  readonly action: YieldAction;
  readonly scope: Pick<WalletScopeKey, "address" | "network">;
  readonly yieldData: Pick<EarnYield, "network"> | null;
}): boolean => {
  const actionOwner = walletScopeOwnerKey({
    address: action.address,
    network: scope.network,
  });
  const scopeOwner = walletScopeOwnerKey(scope);

  return (
    actionOwner.address === scopeOwner.address &&
    (yieldData === null || yieldData.network === scopeOwner.network)
  );
};
