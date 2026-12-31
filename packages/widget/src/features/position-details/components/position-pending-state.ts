import { Schema } from "effect";

import { PendingActionStateKey } from "../../../domain/action/action-command.ts";
import { yieldActionSupport } from "../../../services/wallet/yield-action-support.ts";
import type { WalletShare } from "../../wallet/index.ts";
import {
  positionPendingActions,
  type PositionPendingAction,
  ValidatorSelection,
} from "../model/pending-actions.ts";
import type { PositionForms } from "../model/position-draft.ts";
import type { PositionActionFacts } from "./position-details-source.ts";

export const pendingMessages = {
  ToggledPendingAmount: { offerId: Schema.String },
  ChangedPendingAmount: { key: PendingActionStateKey, value: Schema.String },
  PressedPendingAction: { offerId: Schema.String },
  ChoseValidator: { key: Schema.String },
  SubmittedValidators: {},
  ClosedValidators: {},
  SearchedValidators: { value: Schema.String },
  PressedViewAllValidators: {},
  ReachedValidatorsEnd: {},
  PressedRetryValidators: {},
  SettledValidators: {},
};

export const PendingControls = Schema.Struct({
  /**
   * The validator selection the user opened or changed; while `explicit` is
   * false, a deep-linked selection (`selectValidator`) shows instead.
   */
  selection: Schema.NullOr(ValidatorSelection),
  explicit: Schema.Boolean,
  validatorSearch: Schema.String,
  validatorsViewMore: Schema.Boolean,
  /**
   * A choice started a flow: its Review replaces the page next, so the
   * selection stays open and ignores further choices meanwhile.
   */
  starting: Schema.Boolean,
});

export const initialPending = {
  pendingAmounts: [],
  validators: [],
  openedOffer: null,
  selection: null,
  validatorSearch: "",
  validatorsViewMore: false,
  starting: false,
} as const;

/** The Pending Actions the position offers and the wallet can sign. */
export const offersFor = (
  position: Pick<
    PositionActionFacts,
    "integration" | "balancesByType" | "prices" | "pricesStatus"
  >,
  amounts: typeof PositionForms.Type.pendingAmounts,
  { connection }: WalletShare
): ReadonlyArray<PositionPendingAction> => {
  const { integration, balancesByType, prices, pricesStatus } = position;
  if (integration === null || balancesByType === null) return [];
  const support = yieldActionSupport(connection);
  return positionPendingActions({
    amounts,
    balancesByType,
    integration,
    prices,
    pricesStatus,
  }).filter(({ pendingAction }) =>
    support.pendingAction(integration, pendingAction.type)
  );
};

/** A reopened offer restores only validators its current rules still allow. */
export const restoreSelection = (
  opened: ValidatorSelection,
  saved: typeof PositionForms.Type.validators
) => {
  const chosen = saved
    .find((entry) => entry.offerId === opened.offerId)
    ?.chosen.filter((item) => !opened.excluded.includes(item.key));
  return chosen?.length
    ? { ...opened, chosen: opened.multiSelect ? chosen : chosen.slice(0, 1) }
    : opened;
};
