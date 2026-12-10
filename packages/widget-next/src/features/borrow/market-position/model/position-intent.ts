import { Schema } from "effect";

import { MarketId, TokenAddress } from "../../../../domain/borrow/ids.ts";
import { BorrowNetwork } from "../../../../domain/borrow/network.ts";
import { BorrowPositionActionKey } from "../../../../domain/borrow/position-action-key.ts";
import { WalletAddress } from "../../../../domain/identity/identifiers.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
} from "../../../../domain/wallet/wallet-scope.ts";
import {
  applyBorrowRepayFormAction,
  applyBorrowWithdrawFormAction,
  type BorrowRepayFormAction,
  type BorrowRepayFormIntent,
  type BorrowWithdrawFormAction,
  type BorrowWithdrawFormIntent,
  makeDefaultBorrowRepayFormIntent,
  makeDefaultBorrowWithdrawFormIntent,
} from "./action-form.ts";

/** Which position action's form: the owner's action on one market. */
export const BorrowPositionFormKey = Schema.Struct({
  owner: Schema.Struct({ address: WalletAddress, network: BorrowNetwork }),
  marketId: MarketId,
  actionId: BorrowPositionActionKey,
});
export type BorrowPositionFormKey = typeof BorrowPositionFormKey.Type;

/**
 * What the user entered in a market position's action form. One form at a
 * time: entering another action's form starts that one fresh.
 */
export const BorrowPositionIntent = Schema.Struct({
  key: BorrowPositionFormKey,
  attempt: Schema.Union([
    Schema.TaggedStruct("Repay", {
      amount: Schema.String,
      repayAll: Schema.Boolean,
    }),
    Schema.TaggedStruct("Withdraw", {
      amount: Schema.String,
      selectedTokenAddress: Schema.NullOr(TokenAddress),
    }),
  ]),
});
export type BorrowPositionIntent = typeof BorrowPositionIntent.Type;

/** The entered attempt when `intent` is the form at `key`. */
const attemptOf = (
  intent: BorrowPositionIntent | null,
  key: BorrowPositionFormKey
) =>
  intent !== null &&
  intent.key.actionId === key.actionId &&
  intent.key.marketId === key.marketId &&
  sameWalletScopeOwner(intent.key.owner, key.owner)
    ? intent.attempt
    : null;

/** The repay form's intent for `key`: the entered one, else the default. */
export const repayIntentOf = (
  intent: BorrowPositionIntent | null,
  key: BorrowPositionFormKey
): BorrowRepayFormIntent => {
  const attempt = attemptOf(intent, key);
  return attempt?._tag === "Repay"
    ? { amount: attempt.amount, repayAll: attempt.repayAll }
    : makeDefaultBorrowRepayFormIntent();
};

/** The withdraw form's intent for `key`: the entered one, else the default. */
export const withdrawIntentOf = (
  intent: BorrowPositionIntent | null,
  key: BorrowPositionFormKey
): BorrowWithdrawFormIntent => {
  const attempt = attemptOf(intent, key);
  return attempt?._tag === "Withdraw"
    ? {
        amount: attempt.amount,
        selectedTokenAddress: attempt.selectedTokenAddress,
      }
    : makeDefaultBorrowWithdrawFormIntent();
};

/** The intent once the repay form at `key` took `action`. */
export const changedRepayIntent = (
  intent: BorrowPositionIntent | null,
  key: BorrowPositionFormKey,
  action: BorrowRepayFormAction
): BorrowPositionIntent => ({
  key,
  attempt: {
    _tag: "Repay",
    ...applyBorrowRepayFormAction({
      action,
      intent: repayIntentOf(intent, key),
    }),
  },
});

/** The intent once the withdraw form at `key` took `action`. */
export const changedWithdrawIntent = (
  intent: BorrowPositionIntent | null,
  key: BorrowPositionFormKey,
  action: BorrowWithdrawFormAction
): BorrowPositionIntent => ({
  key,
  attempt: {
    _tag: "Withdraw",
    ...applyBorrowWithdrawFormAction({
      action,
      intent: withdrawIntentOf(intent, key),
    }),
  },
});

/**
 * The intent while `owner` holds the wallet: another owner, or none, drops
 * it; the same owner, even re-read, keeps it.
 */
export const intentKeptFor = (
  intent: BorrowPositionIntent | null,
  owner: WalletScopeOwner | null
): BorrowPositionIntent | null =>
  intent !== null &&
  owner !== null &&
  sameWalletScopeOwner(intent.key.owner, owner)
    ? intent
    : null;

/** The intent once a Transaction Workflow of `started` began. */
export const intentAfterWorkflowStart = (
  intent: BorrowPositionIntent | null,
  started: WalletScopeOwner
): BorrowPositionIntent | null =>
  intent !== null && sameWalletScopeOwner(intent.key.owner, started)
    ? null
    : intent;
