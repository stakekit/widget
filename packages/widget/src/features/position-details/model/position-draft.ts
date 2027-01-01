import { Schema } from "effect";

import { TronResource } from "../../../domain/earn/tron-resource.ts";
import {
  TokenAddress,
  type YieldId,
} from "../../../domain/identity/identifiers.ts";
import type { BalanceDataKey } from "../../../domain/portfolio/positions.ts";
import { Token } from "../../../domain/token/token.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
} from "../../../domain/wallet/wallet-scope.ts";
import { PendingActionAmount, ValidatorSelection } from "./pending-actions.ts";

/** Only user input follows navigation, never a quote, revealed balance or an open dialog. */
export const PositionForms = Schema.Struct({
  chosen: Schema.NullOr(Schema.Literals(["enter", "exit"])),
  exit: Schema.Struct({
    amount: Schema.String,
    useMax: Schema.Boolean,
    exitSource: Schema.NullOr(TokenAddress),
    receiveToken: Schema.NullOr(TokenAddress),
    submitted: Schema.Boolean,
  }),
  enter: Schema.Struct({
    amount: Schema.NullOr(Schema.String),
    useMax: Schema.Boolean,
    token: Schema.NullOr(Token),
    tronResource: Schema.NullOr(TronResource),
    submitted: Schema.Boolean,
  }),
  pendingAmounts: Schema.Array(PendingActionAmount),
  validators: Schema.Array(
    Schema.Struct({
      offerId: Schema.String,
      chosen: ValidatorSelection.fields.chosen,
    })
  ),
  openedOffer: Schema.NullOr(Schema.String),
});

export type PositionDraft = Readonly<{
  owner: WalletScopeOwner;
  integrationId: YieldId;
  balanceId: BalanceDataKey;
  forms: typeof PositionForms.Type;
}>;

/** A position opened for a different balance or a different wallet starts fresh. */
export const formsForPosition = (
  draft: PositionDraft | null,
  position: Pick<PositionDraft, "integrationId" | "balanceId">,
  owner: WalletScopeOwner | null
) =>
  draft !== null &&
  owner !== null &&
  sameWalletScopeOwner(draft.owner, owner) &&
  draft.integrationId === position.integrationId &&
  draft.balanceId === position.balanceId
    ? draft.forms
    : undefined;
