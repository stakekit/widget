import type BigNumber from "bignumber.js";

import type {
  PendingAction,
  YieldPendingActionType,
} from "../earn/action-models.ts";
import type { YieldBalanceType } from "../earn/balance.ts";

/**
 * Pending actions a position never needs: cancelling a queued request,
 * merging stake accounts, or restaking rewards, which claiming them leaves
 * to the user's choice.
 */
export const isOptionalPendingAction = (type: YieldPendingActionType) =>
  type === "CANCEL_PENDING" || type === "MERGE" || type === "RESTAKE_REWARDS";

/**
 * A Redelegation: RESTAKE on a staked balance moves it to another
 * validator. On a locked balance RESTAKE recovers shares from expired
 * withdrawal requests instead.
 */
export const isRedelegation = (
  type: YieldPendingActionType,
  balanceType: YieldBalanceType
) => type === "RESTAKE" && balanceType === "active";

/**
 * i18n context naming what a pending action acts on when its type alone is
 * ambiguous: CANCEL_PENDING cancels a deposit on an entering balance and a
 * withdrawal on an exiting one. A confidential vault's WITHDRAW on a
 * withdrawable balance completes an instant withdrawal its unwrap began.
 * RESTAKE is a Redelegation on a staked balance and recovers shares on a
 * locked one.
 */
export type PendingActionLabelContext =
  | "deposit"
  | "instant_withdrawal"
  | "redelegation"
  | "share_recovery"
  | "withdrawal";

export const getPendingActionLabelContext = (
  type: YieldPendingActionType,
  balanceType: YieldBalanceType,
  { confidential = false }: { readonly confidential?: boolean } = {}
): PendingActionLabelContext | undefined => {
  if (confidential && type === "WITHDRAW" && balanceType === "withdrawable") {
    return "instant_withdrawal";
  }
  if (isRedelegation(type, balanceType)) return "redelegation";
  if (type === "RESTAKE" && balanceType === "locked") return "share_recovery";
  if (type !== "CANCEL_PENDING") return undefined;
  if (balanceType === "entering") return "deposit";
  if (balanceType === "exiting") return "withdrawal";
  return undefined;
};

type PendingActionArgName =
  | "amount"
  | "validatorAddress"
  | "validatorAddresses";

type PendingActionAmountConfig = {
  required: boolean;
  minimum: BigNumber | null;
  maximum: BigNumber | null;
  forceMax: boolean;
};

export const isPendingActionAmountRequired = (pendingAction: PendingAction) =>
  !!getPendingActionAmountConfig(pendingAction)?.required;

export const isPendingActionValidatorAddressRequired = (
  pendingAction: PendingAction
) => !!getPendingActionArgument(pendingAction, "validatorAddress")?.required;

export const isPendingActionValidatorAddressesRequired = (
  pendingAction: PendingAction
) => !!getPendingActionArgument(pendingAction, "validatorAddresses")?.required;

export const getPendingActionAmountConfig = (
  pendingAction: PendingAction
): PendingActionAmountConfig | null => {
  const amountArg = getPendingActionArgument(pendingAction, "amount");

  if (!amountArg) {
    return null;
  }

  const minimum = amountArg.minimum;
  const maximum = amountArg.maximum;

  return {
    required: amountArg.required,
    minimum,
    maximum,
    forceMax:
      minimum?.isEqualTo(-1) === true && maximum?.isEqualTo(-1) === true,
  };
};

const getPendingActionArgument = (
  pendingAction: PendingAction,
  name: PendingActionArgName
) => {
  const v2Field = pendingAction.arguments?.fields?.find(
    (field) => field.name === name
  );

  if (v2Field) {
    return {
      required: !!v2Field.required,
      minimum: v2Field.minimum ?? null,
      maximum: v2Field.maximum ?? null,
    };
  }

  return null;
};
