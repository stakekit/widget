import type { YieldPendingActionType } from "../../../domain/earn/action-models.ts";
import type { EarnBalance } from "../../../domain/earn/balance.ts";
import { validatorAddressIdentity } from "../../../domain/earn/validator.ts";
import type { ValidatorAddress } from "../../../domain/identity/identifiers.ts";
import {
  type BalanceDataKey,
  getBalanceValidators,
  getPositionBalanceDataKey,
} from "../../../domain/portfolio/positions.ts";

/**
 * A deep link with `balanceId` targets only balances under that position key;
 * without it, the first balance offering the pending action wins.
 */
export const findPendingActionDeepLinkTarget = ({
  balanceId,
  balances,
  pendingActionType,
  validator,
}: {
  readonly balanceId: BalanceDataKey | null;
  readonly balances: ReadonlyArray<EarnBalance>;
  readonly pendingActionType: YieldPendingActionType;
  readonly validator: ValidatorAddress | null;
}) => {
  const sought = validator && validatorAddressIdentity(validator);
  for (const balance of balances) {
    if (balanceId && getPositionBalanceDataKey(balance) !== balanceId) continue;
    if (
      sought &&
      !getBalanceValidators(balance).some(
        ({ address }) => validatorAddressIdentity(address) === sought
      )
    ) {
      continue;
    }

    const pendingAction = balance.pendingActions.find(
      (item) => item.type === pendingActionType
    );

    if (pendingAction) return { balance, pendingAction };
  }

  return null;
};
