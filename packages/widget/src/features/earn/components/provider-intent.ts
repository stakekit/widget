import { Schema } from "effect";

import { isYieldActionArgRequired } from "../../../domain/earn/yield.ts";
import { YieldId } from "../../../domain/identity/identifiers.ts";
import type { EarnEntryState } from "../model/earn-selection/entry-state.ts";
import {
  selectValidator,
  removeValidator,
} from "../model/earn-selection/transitions.ts";
import type { EarnSelectionView } from "../model/earn-selection/types.ts";
import type { validatorSheetOf } from "./earn-reconciliation.ts";

export const ProviderState = Schema.Struct({
  validatorSearch: Schema.String,
  /** The yield whose matches the validator search last read. */
  validatorSearchYieldId: Schema.NullOr(YieldId),
  validatorsViewMore: Schema.Boolean,
});
export const initialProviders: typeof ProviderState.Type = {
  validatorSearch: "",
  validatorSearchYieldId: null,
  validatorsViewMore: false,
};
export const providerMessages = {
  SearchedValidator: { value: Schema.String },
  PressedViewAllValidators: {},
  ReachedValidatorsEnd: {},
  PressedRetryValidators: {},
  SelectedValidator: { id: Schema.String },
  RemovedValidator: { id: Schema.String },
  SelectedProvider: { id: Schema.String },
};

/** Selection is confined to visible choices. Removing a retained choice also
 * works after a different search or a failed directory refresh. */
export const validatorChange = (
  message: {
    readonly _tag: "SelectedValidator" | "RemovedValidator";
    readonly id: string;
  },
  { selection }: EarnSelectionView,
  choices: () => ReturnType<typeof validatorSheetOf>
) => {
  const remove = message._tag === "RemovedValidator";
  const matches = ({ key }: { readonly key: string }) => key === message.id;
  const validator =
    (remove ? selection.validators.find(matches) : undefined) ??
    choices().items.find(matches);
  if (!validator) return null;
  const details = {
    validatorName: validator.name,
    validatorAddress: validator.address,
  };
  if (remove)
    return {
      close: false,
      details,
      apply: (entry: EarnEntryState) =>
        removeValidator(entry, selection, validator.key),
    };
  const selected = selection.yield;
  if (!selected) return null;
  const multiselect = isYieldActionArgRequired(
    selected,
    "enter",
    "validatorAddresses"
  );
  return {
    close: !multiselect,
    details,
    apply: (entry: EarnEntryState) =>
      selectValidator(entry, selection, {
        validator,
        multiselect,
        network: selected.token.network,
      }),
  };
};
