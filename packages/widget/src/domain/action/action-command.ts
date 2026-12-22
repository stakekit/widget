import BigNumber from "bignumber.js";
import { Array as EArray, Option, Result, Schema } from "effect";

import type {
  ManageActionCommand,
  PendingAction,
  YieldPendingActionType,
} from "../earn/action-models.ts";
import type {
  BalanceShares,
  EarnBalance,
  YieldBalanceType,
} from "../earn/balance.ts";
import {
  getPendingActionAmount,
  type TokenAmount,
} from "../earn/denomination.ts";
import type { ValidatorInput as ValidatorDto } from "../earn/validator.ts";
import type { EarnYieldWithProvider } from "../earn/yield-schema.ts";
import { exactZero, truncateToTokenDecimals } from "../finance/exact.ts";
import type { WalletAddress } from "../identity/identifiers.ts";
import { type Token, tokenString } from "../token/token.ts";
import type { AdditionalAddresses } from "../wallet/address.ts";
import {
  getPendingActionAmountConfig,
  isPendingActionValidatorAddressesRequired,
  isPendingActionValidatorAddressRequired,
} from "./pending-action.ts";

export const PendingActionStateKey = Schema.NonEmptyString.pipe(
  Schema.brand("PendingActionStateKey")
);
export type PendingActionStateKey = typeof PendingActionStateKey.Type;

const makePendingActionStateKey = Schema.decodeSync(PendingActionStateKey);

type PendingActionBalance = BalanceShares & {
  amount: BigNumber;
  shareToken?: Token;
  token: Token;
  type: EarnBalance["type"];
};

type PreparedPendingAction = {
  /** What the action shows: see `getPendingActionAmount`. */
  amount: TokenAmount | null;
  command: ManageActionCommand;
  integrationData: EarnYieldWithProvider;
  gasFeeToken: EarnYieldWithProvider["token"];
};

export const getPendingActionStateKey = ({
  actionType,
  balanceType,
  passthrough,
  token,
}: {
  balanceType: YieldBalanceType;
  token: Token;
  actionType: YieldPendingActionType;
  passthrough: string;
}): PendingActionStateKey =>
  makePendingActionStateKey(
    `${balanceType}-${tokenString(token)}-${actionType}-${passthrough}`
  );

export type PendingActionAmountValidation =
  | "AboveMaximum"
  | "BelowMinimum"
  | "Required"
  | null;

/**
 * The amount a pending action acts on, which its form shows and its command
 * sends: the one entered, else the most it takes. Null for an action whose
 * arguments take none: it carries its own in its passthrough, and the balance
 * it sits on, such as several stake accounts' withdrawals summed, would
 * contradict it.
 */
export const resolvePendingActionAmount = ({
  balance,
  entered,
  pendingAction,
}: {
  readonly balance: Pick<EarnBalance, "amount" | "token">;
  readonly entered: BigNumber | undefined;
  readonly pendingAction: PendingAction;
}): Readonly<{
  amount: BigNumber | null;
  validation: PendingActionAmountValidation;
}> => {
  const config = getPendingActionAmountConfig(pendingAction);
  if (!config?.required) return { amount: null, validation: null };

  const maximum =
    config.maximum === null || config.maximum.isEqualTo(-1)
      ? balance.amount
      : BigNumber.min(balance.amount, config.maximum);
  const minimum =
    config.minimum === null || config.minimum.isEqualTo(-1)
      ? exactZero()
      : config.minimum;
  const selected = config.forceMax
    ? balance.amount
    : (entered ?? BigNumber.max(minimum, maximum));
  const amount = truncateToTokenDecimals(selected, balance.token.decimals);
  const validation = (() => {
    if (!amount.isGreaterThan(0)) return "Required" as const;
    if (amount.isLessThan(minimum)) return "BelowMinimum" as const;
    if (amount.isGreaterThan(maximum)) return "AboveMaximum" as const;
    return null;
  })();

  return { amount, validation };
};

export const preparePendingActionCommand = ({
  amount,
  additionalAddresses,
  address,
  pendingAction,
  integration,
  yieldBalance,
  selectedValidators,
}: {
  /** What `resolvePendingActionAmount` gives the action. */
  amount: BigNumber | null;
  address: WalletAddress | null;
  additionalAddresses: AdditionalAddresses | null;
  pendingAction: PendingAction;
  yieldBalance: PendingActionBalance;
  integration: EarnYieldWithProvider;
  selectedValidators: ReadonlyArray<ValidatorDto["address"]>;
}): Result.Result<PreparedPendingAction, Error> => {
  if (!address) return Result.fail(new Error("missing address"));

  const selectedValidator = EArray.head(selectedValidators).pipe(
    Option.getOrUndefined
  );
  const validatorAddressesRequired =
    isPendingActionValidatorAddressesRequired(pendingAction);
  const validatorAddressRequired =
    isPendingActionValidatorAddressRequired(pendingAction);
  if (validatorAddressesRequired && selectedValidators.length === 0) {
    return Result.fail(new Error("missing required validator addresses"));
  }
  if (validatorAddressRequired && !selectedValidator) {
    return Result.fail(new Error("missing required validator address"));
  }

  const resolveValidatorArgs = () => {
    if (validatorAddressesRequired) {
      return { validatorAddresses: selectedValidators };
    }
    if (validatorAddressRequired && selectedValidator) {
      return { validatorAddress: selectedValidator };
    }
    return {};
  };
  const validatorArgs = resolveValidatorArgs();
  if (amount && !amount.isGreaterThan(0)) {
    return Result.fail(new Error("amount below one base unit"));
  }
  const args = {
    ...(amount ? { amount: amount.toFixed() } : {}),
    ...validatorArgs,
  } satisfies NonNullable<ManageActionCommand["arguments"]>;

  return Result.succeed({
    // An amount the action takes is the one it acts on, entered or defaulted.
    amount: getPendingActionAmount({
      balance: yieldBalance,
      enteredAmount: amount,
      pendingAction,
    }),
    command: {
      action: pendingAction.type,
      address,
      arguments: { ...args, ...additionalAddresses },
      passthrough: pendingAction.passthrough,
      yieldId: integration.id,
    },
    gasFeeToken: integration.mechanics.gasFeeToken,
    integrationData: integration,
  });
};
