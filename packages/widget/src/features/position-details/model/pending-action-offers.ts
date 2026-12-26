import type BigNumber from "bignumber.js";

import {
  getPendingActionStateKey,
  type PendingActionAmountValidation,
  type PendingActionStateKey,
  resolvePendingActionAmount,
} from "../../../domain/action/action-command.ts";
import type { PendingAction } from "../../../domain/earn/action-models.ts";
import type { EarnBalance } from "../../../domain/earn/balance.ts";

type PendingActionOfferBalance = Pick<
  EarnBalance,
  "amount" | "pendingActions" | "token" | "type"
>;

/**
 * A Pending Action the position offers, once, with everything its row shows
 * and its command needs, all taken from the one balance it comes from.
 */
export type PendingActionOffer<Balance extends PendingActionOfferBalance> =
  Readonly<{
    /** What the position shows once: the action's type and passthrough. */
    id: string;
    /** Where its entered amount lives. */
    key: PendingActionStateKey;
    /** The first balance offering it, as the API lists them. */
    yieldBalance: Balance;
    pendingAction: PendingAction;
    /** The amount it acts on; null when its arguments take none. */
    amount: BigNumber | null;
    validation: PendingActionAmountValidation;
  }>;

/**
 * A position's Pending Actions, each once, in the order the API lists them.
 * An action is one transaction, named by its type and passthrough, and the
 * API can offer the same one on several balances, such as a claim on both
 * the staked balance and the rewards it claims, or a withdrawal on two
 * Campaigns' locked balances. Each takes the first balance offering it,
 * except that claiming or restaking rewards takes the rewards it acts on,
 * so its card is theirs.
 */
export const getPendingActionOffers = <
  Balance extends PendingActionOfferBalance,
>({
  balances,
  enteredAmounts,
}: {
  readonly balances: ReadonlyArray<Balance>;
  /** Amounts the user entered, by state key. */
  readonly enteredAmounts: ReadonlyMap<PendingActionStateKey, BigNumber>;
}): ReadonlyArray<PendingActionOffer<Balance>> => {
  const offers = new Map<string, PendingActionOffer<Balance>>();
  for (const balance of balances) {
    for (const pendingAction of balance.pendingActions) {
      const id = `${pendingAction.type}-${pendingAction.passthrough}`;
      const actsOnRewards =
        pendingAction.type === "CLAIM_REWARDS" ||
        pendingAction.type === "RESTAKE_REWARDS";
      const offered = offers.get(id);
      if (
        offered &&
        !(
          actsOnRewards &&
          balance.type === "claimable" &&
          offered.yieldBalance.type !== "claimable"
        )
      ) {
        continue;
      }
      const key = getPendingActionStateKey({
        actionType: pendingAction.type,
        balanceType: balance.type,
        passthrough: pendingAction.passthrough,
        token: balance.token,
      });
      offers.set(id, {
        id,
        key,
        pendingAction,
        yieldBalance: balance,
        ...resolvePendingActionAmount({
          balance,
          entered: enteredAmounts.get(key),
          pendingAction,
        }),
      });
    }
  }
  return [...offers.values()];
};
