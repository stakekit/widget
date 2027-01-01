import { DateTime, Duration, Option, Schema } from "effect";

import {
  ActionStatus,
  type ActionStatus as ActionStatusValue,
  TransactionStatus,
} from "../action/rules.ts";
import type { ActionTransaction, YieldAction } from "../earn/action-models.ts";
import type { EarnYield } from "../earn/yield-schema.ts";
import {
  type ExternalRequestId,
  WalletAddress,
} from "../identity/identifiers.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeKey,
  type WalletScopeOwner,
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

/** Whether any of the action's transactions went through an External Request. */
export const isExternallyExecutedYieldAction = (action: YieldAction): boolean =>
  action.transactions.some(({ external }) => external !== null);

/**
 * Whether only the action's own read can tell if it can continue. A Solana
 * step is valid while its recent blockhash is, which Yield checks when it
 * reads one action, never when it lists them: a listed step can look ready
 * after its blockhash expired. Once Yield withheld the step's payload, there
 * is nothing left to check.
 */
export const needsBlockhashCheck = (action: YieldAction): boolean => {
  if (
    action.status !== ActionStatus.WAITING_FOR_NEXT ||
    !action.transactions.some(({ network }) => network === "solana") ||
    !isExternallyExecutedYieldAction(action) ||
    action.transactions.some(({ external }) => external?._tag === "Pending")
  ) {
    return false;
  }
  const next = firstUnfinishedStep(action);
  return next === undefined || !isPayloadWithheld(next);
};

/**
 * The action's next step at `now`, as far as signing goes:
 * - `Signable`: an unsent transaction with its payload, never handed to the
 *   host as an External Request, of an action waiting for it or processing,
 *   whose payload Yield does not say expired.
 * - `AwaitingExternal`: the host holds it, for an action that has not
 *   ended (a STALE action's request included); nothing may sign it again.
 * - `Expired`: it would be signable, but Yield says its payload expired (the
 *   deadline Yield read from it passed, or Yield found it expired and withheld
 *   it); only a fresh Review builds a new one.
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
 * The order an action's steps run in: by `stepIndex`, those without one last
 * and by their creation. The API does not guarantee array order.
 */
export const compareYieldSteps = (
  left: ActionTransaction,
  right: ActionTransaction
) =>
  (left.stepIndex ?? Number.MAX_SAFE_INTEGER) -
    (right.stepIndex ?? Number.MAX_SAFE_INTEGER) ||
  DateTime.toEpochMillis(left.createdAt) -
    DateTime.toEpochMillis(right.createdAt);

/** Whether Yield withholds the step's payload, as it found it expired. */
const isPayloadWithheld = ({
  expiresAt,
  unsignedTransaction,
}: ActionTransaction) => expiresAt !== undefined && unsignedTransaction == null;

/**
 * `now` by the server that dates the step, as this device's clock may be off:
 * once the device previewed the action, at `previewedAt` by its own clock, the
 * time since then is counted from the step's creation instead.
 */
const serverTime = (
  { createdAt }: ActionTransaction,
  previewedAt: DateTime.Utc | null,
  now: DateTime.Utc
): DateTime.Utc =>
  previewedAt === null
    ? now
    : DateTime.addDuration(createdAt, DateTime.distance(previewedAt, now));

/**
 * Whether Yield says the step's payload expired by `now`: `expiresAt`, the
 * deadline its calldata carries, passed.
 * Yield withholds a payload it found expired and dates the check: that one
 * is expired whatever this device's clock says. Unknown is not expired, nor is
 * a payload only its network would refuse by now: a wallet may renew a TRON
 * expiry or a Solana blockhash as it signs.
 */
export const isPayloadExpired = (
  transaction: ActionTransaction,
  previewedAt: DateTime.Utc | null,
  now: DateTime.Utc
): boolean => {
  const { expiresAt } = transaction;
  return (
    isPayloadWithheld(transaction) ||
    (expiresAt !== undefined &&
      !DateTime.isGreaterThan(
        expiresAt,
        serverTime(transaction, previewedAt, now)
      ))
  );
};

/** Whether a step still has something to sign, send or confirm. */
const isUnfinished = ({ status }: ActionTransaction) =>
  status !== TransactionStatus.CONFIRMED &&
  status !== TransactionStatus.SKIPPED;

const firstUnfinishedStep = (
  action: YieldAction
): ActionTransaction | undefined =>
  action.transactions.filter(isUnfinished).toSorted(compareYieldSteps)[0];

/** A TRON transaction's own expiry, in epoch milliseconds, as an object or JSON. */
const TronExpiry = Schema.Struct({
  raw_data: Schema.Struct({ expiration: Schema.Finite }),
});
const decodeTronExpiry = Schema.decodeUnknownOption(
  Schema.Union([TronExpiry, Schema.fromJsonString(TronExpiry)])
);

/** How long a Solana step's recent blockhash, which nothing dates, is counted on. */
const blockhashLifetime = Duration.seconds(60);

/** Whether the step's network may refuse its payload by `now`, for its age. */
const isOutdatedForNetwork = (
  step: ActionTransaction,
  previewedAt: DateTime.Utc,
  now: DateTime.Utc
): boolean =>
  (step.network === "solana" &&
    Duration.isGreaterThan(
      DateTime.distance(previewedAt, now),
      blockhashLifetime
    )) ||
  Option.match(decodeTronExpiry(step.unsignedTransaction), {
    onNone: () => false,
    onSome: ({ raw_data }) =>
      raw_data.expiration <=
      DateTime.toEpochMillis(serverTime(step, previewedAt, now)),
  });

/**
 * Whether a step of an action previewed at `previewedAt` expired by `now`, or
 * is too old for its network. Only Review asks for the latter: it can prepare
 * every step again, while a later step has nothing to replace it.
 */
export const isPreviewExpired = (
  action: Pick<YieldAction, "transactions">,
  previewedAt: DateTime.Utc,
  now: DateTime.Utc
): boolean =>
  action.transactions
    .filter(isUnfinished)
    .some(
      (step) =>
        isPayloadExpired(step, previewedAt, now) ||
        isOutdatedForNetwork(step, previewedAt, now)
    );

/** `previewedAt` is when this device previewed the action, if it did. */
export const nextYieldStep = (
  action: YieldAction,
  now: DateTime.Utc,
  previewedAt: DateTime.Utc | null = null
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
  const next = firstUnfinishedStep(action);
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
  if (isPayloadExpired(next, previewedAt, now))
    return { _tag: "Expired", transaction: next };
  return next.unsignedTransaction == null
    ? unavailable
    : { _tag: "Signable", transaction: next };
};

/**
 * The address an action pays when that is not its owner's; null when it pays
 * its owner, as an action that names no receiver does.
 */
export const otherReceiver = (
  action: YieldAction,
  owner: WalletScopeOwner
): string | null => {
  const receiver = action.rawArguments?.receiverAddress;
  return !receiver ||
    sameWalletScopeOwner(
      { address: WalletAddress.make(receiver), network: owner.network },
      owner
    )
    ? null
    : receiver;
};

/**
 * Whether the action still waits for its next step, with no External Request
 * holding that step and its payload not expired. An action an External
 * Request ran waits for as long as its next step is valid; any other only
 * within seven days of its creation.
 */
export const awaitsNextStep = (
  action: YieldAction,
  now: DateTime.Utc
): boolean => {
  if (action.status !== ActionStatus.WAITING_FOR_NEXT) return false;
  const next = nextYieldStep(action, now);
  if (isExternallyExecutedYieldAction(action)) return next._tag === "Signable";
  return (
    next._tag !== "AwaitingExternal" &&
    next._tag !== "Expired" &&
    Duration.isLessThan(
      DateTime.distance(action.createdAt, now),
      Duration.hours(168)
    )
  );
};

/**
 * Whether Activity offers Continue: the action is of a type the widget knows,
 * still waits for its next step and pays its owner.
 */
export const isContinuableYieldAction = (
  action: YieldAction,
  owner: WalletScopeOwner,
  now: DateTime.Utc
): boolean =>
  action.type !== "unknown" &&
  otherReceiver(action, owner) === null &&
  awaitsNextStep(action, now);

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
