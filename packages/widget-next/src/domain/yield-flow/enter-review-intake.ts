import { Schema } from "effect";

import { ActionCommand } from "#legacy/domain/earn/action-models.ts";
import { ProviderOption } from "#legacy/domain/identity/identifiers.ts";
import { Token } from "#legacy/domain/token/token.ts";
import { WalletNetwork } from "#legacy/domain/wallet/network.ts";

/**
 * What the wallet held toward the yield's Campaign when the entry was
 * submitted (`WalletCampaignStanding`), with the held amount as a decimal
 * string. Review and Complete estimate from it, so a confirmed deposit the
 * live balance comes to include isn't counted twice.
 */
const EnterCampaignStanding = Schema.Union([
  Schema.TaggedStruct("Counted", { held: Schema.String }),
  Schema.TaggedStruct("NotEligible", {}),
  Schema.TaggedStruct("Unknown", {}),
]);

/**
 * The Enter intake Earn hands its Review (spec §5): the action to preview
 * and execute, the token entered, the Wallet Scope Owner it was entered for
 * and the wallet's campaign standing. The yield, its validators (named in
 * the command's arguments) and its providers are read again by Review, so
 * the intake stays small enough for a route's search.
 */
export const EnterReviewIntake = Schema.Struct({
  request: ActionCommand,
  selectedToken: Token,
  /** The network of the Wallet Scope Owner, with `request.address`. */
  network: WalletNetwork,
  selectedProviderOption: Schema.NullOr(ProviderOption),
  campaignStanding: EnterCampaignStanding,
});
export type EnterReviewIntake = typeof EnterReviewIntake.Type;

/** The Enter Review's search field: the intake as a JSON string. */
export const EnterReviewIntakeSearch = Schema.fromJsonString(
  Schema.toCodecJson(EnterReviewIntake)
);
