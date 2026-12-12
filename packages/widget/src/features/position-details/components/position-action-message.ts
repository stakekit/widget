import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import type { Html } from "effect/ui/html";

import { PendingActionStateKey } from "../../../domain/action/action-command.ts";
import { TronResource } from "../../../domain/earn/tron-resource.ts";
import { TokenAddress } from "../../../domain/identity/identifiers.ts";
import { PageIntent } from "../../widget-shell/index.ts";
import { EntryBalanceReveal } from "../../yield-entry/index.ts";

export const PositionActionsMessage = UiSchema.TaggedEnum({
  SelectedAction: { action: Schema.Literals(["enter", "exit"]) },
  ApproachedPage: PageIntent,
  // Exit
  ChangedExitAmount: { value: Schema.String },
  PressedExitMax: {},
  PressedExit: {},
  OpenedReceiveTokens: {},
  ClosedReceiveTokens: {},
  SearchedReceiveTokens: { value: Schema.String },
  SelectedReceiveToken: { address: TokenAddress },
  PressedReveal: {},
  // Enter
  ChangedEnterAmount: { value: Schema.String },
  PressedEnterMax: {},
  PressedEnterMin: {},
  OpenedEnterTokens: {},
  ClosedEnterTokens: {},
  SelectedEnterToken: { id: Schema.String },
  ChangedTronOpen: { open: Schema.Boolean },
  SelectedTronResource: { value: TronResource },
  PressedEnter: {},
  PressedRevealTokenBalance: {},
  PressedHideTokenBalance: {},
  EndedTokenReveal: { reveal: EntryBalanceReveal },
  ToggledBalancePrecision: {},
  // Pending actions
  ToggledPendingAmount: { offerId: Schema.String },
  ChangedPendingAmount: { key: PendingActionStateKey, value: Schema.String },
  PressedPendingAction: { offerId: Schema.String },
  ChoseValidator: { key: Schema.String },
  SubmittedValidators: {},
  ClosedValidators: {},
  SearchedValidators: { value: Schema.String },
  PressedViewAllValidators: {},
  ReachedValidatorsEnd: {},
});
export type PositionActionsMessage = typeof PositionActionsMessage.Type;
export const reviewIntent = PositionActionsMessage.ApproachedPage({
  page: "YieldFlow",
});
export type H = Html.H<PositionActionsMessage>;
