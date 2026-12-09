import { Schema } from "effect";

import { ManageActionCommand } from "#legacy/domain/earn/action-models.ts";
import { ConfidentialHandle } from "#legacy/domain/earn/balance.ts";
import { ValidatorAddress } from "#legacy/domain/identity/identifiers.ts";
import { Token } from "#legacy/domain/token/token.ts";
import { WalletNetwork } from "#legacy/domain/wallet/network.ts";
import { BalanceType } from "#legacy/generated/api/yield-schema.ts";

/**
 * The Manage intake a position hands the Review of a pending action (spec
 * §5): the action to preview and execute (its type is `request.action`), the
 * balance it acts on, what it shows, and the Wallet Scope Owner's network.
 * The yield and the validators (the balance's, and those a Redelegation
 * moves to) are read again by Review.
 */
export const ManageReviewIntake = Schema.Struct({
  request: ManageActionCommand,
  /** The type of the balance the action acts on; names e.g. which request a cancel ends. */
  balanceType: BalanceType,
  /**
   * What the action shows, with the amount as a decimal string; null when
   * it names no amount, never its balance's.
   */
  amount: Schema.NullOr(Schema.Struct({ amount: Schema.String, token: Token })),
  /** The balance is still encrypted, so its amount is unknown here. */
  balanceHidden: Schema.Boolean,
  /** The token a cancel returns, named as what the user receives. */
  cancelReturnToken: Schema.NullOr(Token),
  /** The handle an unfinished instant exit's Decrypt step reveals. */
  confidentialHandle: Schema.NullOr(ConfidentialHandle),
  /** The balance's token. */
  interactedToken: Token,
  /** The validators of the balance: who runs the action. */
  validatorAddresses: Schema.Array(ValidatorAddress),
  /** The validators a Redelegation moves the balance to. */
  redelegatesTo: Schema.Array(ValidatorAddress),
  /** The network of the Wallet Scope Owner, with `request.address`. */
  network: WalletNetwork,
});
export type ManageReviewIntake = typeof ManageReviewIntake.Type;

/** The pending action Review's search field: the intake as a JSON string. */
export const ManageReviewIntakeSearch = Schema.fromJsonString(
  Schema.toCodecJson(ManageReviewIntake)
);
