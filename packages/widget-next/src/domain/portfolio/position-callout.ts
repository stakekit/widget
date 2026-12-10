import { Option, Record } from "effect";

import {
  isOptionalPendingAction,
  isRedelegation,
} from "../action/pending-action.ts";
import type { YieldPendingActionType } from "../earn/action-models.ts";
import type { EarnBalance } from "../earn/balance.ts";
import { isUnfinishedInstantExit } from "../earn/confidential-balance.ts";
import {
  type EarnValidator,
  isNonEarningValidator,
} from "../earn/validator.ts";

/**
 * What a position needs of the user, named when it is known: a finished
 * unstake or withdrawal to collect, a locked balance to unlock, a locked
 * balance with nothing to unlock yet, or a Redelegation away from a
 * Non-earning Validator, which the validator's status names. Any other
 * required pending action is `other`.
 */
type RequiredPositionAction =
  | "withdraw"
  | "unlock"
  | "locked"
  | "other"
  | "redelegate";

/** What a position asks of the user. */
export type PositionAttention = {
  /** A locked balance, or a pending action the position needs. */
  readonly requiredAction: RequiredPositionAction | null;
  /** Work already under way: a cancel request or an Instant Exit to finish. */
  readonly hasPendingRequest: boolean;
  readonly hasPendingClaimRewards: boolean;
};

/**
 * What a pending action's urgency reads of the balance offering it: its
 * type, whether it is encrypted, and the status of the validators it is
 * staked with.
 */
export type PendingActionBalance = Pick<EarnBalance, "isEncrypted" | "type"> & {
  readonly validator?: Pick<EarnValidator, "status"> | undefined;
  readonly validators?:
    | ReadonlyArray<Pick<EarnValidator, "status">>
    | undefined;
};

type PendingActionOfBalance = {
  readonly type: YieldPendingActionType;
  readonly balance: PendingActionBalance;
};

/**
 * The first Non-earning Validator a balance is staked with, if any: what
 * makes a Redelegation away from it required.
 */
export const findNonEarningValidator = <
  Validator extends Pick<EarnValidator, "status">,
>(balance: {
  readonly validator?: Validator | undefined;
  readonly validators?: ReadonlyArray<Validator> | undefined;
}): Validator | undefined =>
  [
    ...(balance.validator ? [balance.validator] : []),
    ...(balance.validators ?? []),
  ].find(isNonEarningValidator);

/**
 * How much a pending action asks of the user: `required`, a Required Pending
 * Action such as a withdrawal that is ready, an unlock or a Redelegation
 * away from a Non-earning Validator; `claim`, rewards to claim; or nothing,
 * for an optional action or an Instant Exit already under way.
 */
export type PendingActionUrgency = "required" | "claim";

export const getPendingActionUrgency = ({
  balance,
  type,
}: PendingActionOfBalance): PendingActionUrgency | null => {
  if (type === "CLAIM_REWARDS") return "claim";
  if (isRedelegation(type, balance.type)) {
    return findNonEarningValidator(balance) ? "required" : null;
  }
  if (isOptionalPendingAction(type) || isUnfinishedInstantExit(balance, type)) {
    return null;
  }
  return "required";
};

/**
 * A pending action that pays the user out: rewards to claim, or a finished
 * unstake or withdrawal to collect.
 */
const isPayoutPendingAction = (type: YieldPendingActionType) =>
  type === "CLAIM_REWARDS" ||
  type === "CLAIM_UNSTAKED" ||
  type === "WITHDRAW" ||
  type === "WITHDRAW_ALL";

/**
 * Reads attention from the types of a position's balances with an amount
 * and the pending actions those balances offer, each with its balance.
 */
export const getPositionAttention = ({
  balanceTypes,
  pendingActions,
}: {
  readonly balanceTypes: ReadonlyArray<EarnBalance["type"]>;
  readonly pendingActions: ReadonlyArray<PendingActionOfBalance>;
}): PositionAttention => {
  // An Instant Exit already began; finalizing it is in progress.
  const hasUnfinishedInstantExit = pendingActions.some(({ balance, type }) =>
    isUnfinishedInstantExit(balance, type)
  );
  const required = pendingActions.filter(
    (action) => getPendingActionUrgency(action) === "required"
  );
  const redelegations = required.filter(({ balance, type }) =>
    isRedelegation(type, balance.type)
  );
  const requiredAction = getRequiredPositionAction({
    hasLockedBalance: balanceTypes.includes("locked"),
    requiredTypes: required
      .filter((action) => !redelegations.includes(action))
      .map(({ type }) => type),
    redelegationRequired: redelegations.length > 0,
  });

  return {
    requiredAction,
    hasPendingRequest:
      requiredAction === null &&
      (pendingActions.some(({ type }) => type === "CANCEL_PENDING") ||
        hasUnfinishedInstantExit),
    hasPendingClaimRewards: pendingActions.some(
      ({ type }) => type === "CLAIM_REWARDS"
    ),
  };
};

/**
 * The most pressing action a position needs, named when it is known. A
 * required Redelegation names itself only when nothing else is required.
 */
const getRequiredPositionAction = ({
  hasLockedBalance,
  redelegationRequired,
  requiredTypes,
}: {
  readonly hasLockedBalance: boolean;
  readonly redelegationRequired: boolean;
  /** The required actions' types, Redelegations left out. */
  readonly requiredTypes: ReadonlyArray<YieldPendingActionType>;
}): RequiredPositionAction | null => {
  if (requiredTypes.some(isPayoutPendingAction)) return "withdraw";
  if (requiredTypes.includes("UNLOCK_LOCKED")) return "unlock";
  if (hasLockedBalance) return "locked";
  if (requiredTypes.length > 0) return "other";
  if (redelegationRequired) return "redelegate";
  return null;
};

/**
 * How a position presents a validator known not to be active: jailed
 * validators get their own callout, every other provider status shares the
 * inactive one. A jailed or inactive validator, which requires a
 * Redelegation, comes first, so a required Redelegation reads as its
 * validator's status; else the first validator not active.
 */
export type InactiveValidatorStatus = "jailed" | "other";

export const toInactiveValidatorStatus = (
  providers: ReadonlyArray<{
    readonly status?: string | null | undefined;
  }> | null
): InactiveValidatorStatus | null => {
  const status = (
    providers?.find(
      (provider) =>
        provider.status === "jailed" || provider.status === "inactive"
    ) ??
    providers?.find(
      (provider) => !!provider.status && provider.status !== "active"
    )
  )?.status;
  if (!status) return null;
  return status === "jailed" ? "jailed" : "other";
};

type PositionCalloutInput = {
  readonly attention: PositionAttention;
  readonly inactiveValidator: InactiveValidatorStatus | null;
};

/**
 * Every status a position can call out, the most pressing first, with when it
 * applies. A required action is named when it is known; only an unknown one
 * calls out `actionRequired`. A required Redelegation reads as its
 * validator's status.
 */
const positionCallouts = {
  readyToWithdraw: ({ attention }) => attention.requiredAction === "withdraw",
  readyToUnlock: ({ attention }) => attention.requiredAction === "unlock",
  lockedBalance: ({ attention }) => attention.requiredAction === "locked",
  actionRequired: ({ attention }) => attention.requiredAction === "other",
  validatorsJailed: ({ inactiveValidator }) => inactiveValidator === "jailed",
  validatorsInactive: ({ inactiveValidator }) => inactiveValidator === "other",
  rewardsToClaim: ({ attention }) => attention.hasPendingClaimRewards,
  inProgress: ({ attention }) => attention.hasPendingRequest,
} as const satisfies Record<string, (input: PositionCalloutInput) => boolean>;

/** The one status a position calls out, the most pressing first. */
export type PositionCallout = keyof typeof positionCallouts;

export const getPositionCallout = (
  input: PositionCalloutInput
): PositionCallout | null =>
  Option.match(
    Record.findFirst(positionCallouts, (applies) => applies(input)),
    { onNone: () => null, onSome: ([callout]) => callout }
  );
