import { Schema } from "effect";

import { ActionCommand } from "#legacy/domain/earn/action-models.ts";
import { TokenAddress } from "#legacy/domain/identity/identifiers.ts";
import { Token } from "#legacy/domain/token/token.ts";
import { WalletNetwork } from "#legacy/domain/wallet/network.ts";

/**
 * The Exit intake a position hands its Review (spec §5): the exit to preview
 * and execute, the token its amount is in (the Exit Unit), the token it is
 * paid out in when the user chose one, and the Wallet Scope Owner's network.
 * The yield and its validators (named in the command's arguments) are read
 * again by Review.
 */
export const ExitReviewIntake = Schema.Struct({
  request: ActionCommand,
  /** The token `request`'s amount is in. */
  unstakeToken: Token,
  /** What the exit pays out in, named without an amount; null for the default. */
  receiveToken: Schema.NullOr(
    Schema.Struct({ address: TokenAddress, symbol: Schema.String })
  ),
  /** The network of the Wallet Scope Owner, with `request.address`. */
  network: WalletNetwork,
});
export type ExitReviewIntake = typeof ExitReviewIntake.Type;

/** The Exit Review's search field: the intake as a JSON string. */
export const ExitReviewIntakeSearch = Schema.fromJsonString(
  Schema.toCodecJson(ExitReviewIntake)
);
