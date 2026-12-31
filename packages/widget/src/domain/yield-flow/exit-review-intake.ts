import { Schema } from "effect";

import { ActionCommand } from "../earn/action-models.ts";
import { TokenAddress, ValidatorAddress } from "../identity/identifiers.ts";
import { Token } from "../token/token.ts";
import { WalletNetwork } from "../wallet/network.ts";

/**
 * The Exit intake a position hands its Review (spec §5): the exit to preview
 * and execute, the token its amount is in (the Exit Unit), the token it is
 * paid out in when the user chose one, the validators it leaves, and the
 * Wallet Scope Owner's network. The yield and its validators are read again
 * by Review.
 */
export const ExitReviewIntake = Schema.Struct({
  request: ActionCommand,
  /** The token `request`'s amount is in. */
  unstakeToken: Token,
  /** What the exit pays out in, named without an amount; null for the default. */
  receiveToken: Schema.NullOr(
    Schema.Struct({ address: TokenAddress, symbol: Schema.String })
  ),
  /**
   * The validators the position is staked with: who runs an exit whose
   * command names none, as a yield that takes only an amount has it.
   */
  validatorAddresses: Schema.Array(ValidatorAddress),
  /** The network of the Wallet Scope Owner, with `request.address`. */
  network: WalletNetwork,
});
export type ExitReviewIntake = typeof ExitReviewIntake.Type;

/** The Exit Review's search field: the intake as a JSON string. */
export const ExitReviewIntakeSearch = Schema.fromJsonString(
  Schema.toCodecJson(ExitReviewIntake)
);
