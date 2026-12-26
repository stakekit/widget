import { DateTime, Duration, Option, Schema } from "effect";

import {
  ActionStatus,
  type ActionStatus as ActionStatusValue,
  TransactionStatus,
} from "../action/rules";
import type { ActionTransaction, YieldAction } from "../earn/action-models";
import type { EarnYield } from "../earn/yield-schema";
import type { ExternalRequestId } from "../identity/identifiers";
import {
  type WalletScopeKey,
  walletScopeOwnerKey,
} from "../wallet/wallet-scope";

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

/** Whether any of the action's transactions went through an External Request. */
export const isExternallyExecutedYieldAction = (action: YieldAction): boolean =>
  action.transactions.some(({ external }) => external !== null);

/**
 * Whether only the action's own read can tell if it can continue. A Solana
 * step is valid while its recent blockhash is, which Yield checks when it
 * reads one action, never when it lists them: a listed step can look ready
 * after its blockhash expired.
 */
export const needsBlockhashCheck = (action: YieldAction): boolean =>
  action.status === ActionStatus.WAITING_FOR_NEXT &&
  action.transactions.some(({ network }) => network === "solana") &&
  isExternallyExecutedYieldAction(action) &&
  !action.transactions.some(({ external }) => external?._tag === "Pending");

/**
 * The action's next step at `now`, as far as signing goes:
 * - `Signable`: an unsent transaction with its payload, never handed to the
 *   host as an External Request, of an action waiting for it or processing,
 *   whose payload carries no expiry that has passed.
 * - `AwaitingExternal`: the host holds it, for an action that has not
 *   ended (a STALE action's request included); nothing may sign it again.
 * - `Expired`: it would be signable, but its payload expired (the deadline
 *   Yield read from it, a TRON payload's own expiry, or one Yield found
 *   expired and withheld); only a fresh Review builds a new one.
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
      readonly externalId: ExternalRequestId;
      readonly transaction: ActionTransaction;
    }
  | {
      readonly _tag: "Expired";
      readonly transaction: ActionTransaction;
    }
  | { readonly _tag: "Unavailable" };

const unavailable: NextYieldStep = { _tag: "Unavailable" };

/**
 * The order an action's steps run in, as the API does not guarantee array
 * order: by `stepIndex`, one without it last, then by creation.
 */
export const compareTransactionSteps = (
  left: ActionTransaction,
  right: ActionTransaction
) =>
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
 * Yield withholds a payload it found expired and dates the check: that one
 * is expired whatever this device's clock says. Unknown is not expired.
 */
const isPayloadExpired = (
  { expiresAt, unsignedTransaction }: ActionTransaction,
  now: DateTime.Utc
) =>
  (expiresAt !== undefined &&
    (unsignedTransaction == null || !DateTime.isGreaterThan(expiresAt, now))) ||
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
    .toSorted(compareTransactionSteps)[0];
  if (next === undefined) return unavailable;
  if (next.external?._tag === "Pending") {
    return {
      _tag: "AwaitingExternal",
      externalId: next.external.id,
      transaction: next,
    };
  }
  if (
    !signing ||
    next.external !== null ||
    (next.status !== TransactionStatus.CREATED &&
      next.status !== TransactionStatus.WAITING_FOR_SIGNATURE)
  ) {
    return unavailable;
  }
  if (isPayloadExpired(next, now))
    return { _tag: "Expired", transaction: next };
  return next.unsignedTransaction == null
    ? unavailable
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
