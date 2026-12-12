import type { YieldCategory } from "../../../../domain/earn/contract.ts";
import type { TronResource } from "../../../../domain/earn/tron-resource.ts";
import type {
  EarnValidator,
  EarnValidatorKey,
} from "../../../../domain/earn/validator.ts";
import type {
  ProviderOption,
  YieldId,
} from "../../../../domain/identity/identifiers.ts";
import type { Network } from "../../../../domain/network/network.ts";
import {
  chooseValidator,
  withoutValidator,
} from "../../../validator-selection/index.ts";
import type {
  CatalogYieldTarget,
  EarnEntryIntent,
  EarnTokenKey,
} from "./types.ts";

const resetYieldIntent = (
  intent: EarnEntryIntent,
  selectedYieldId: YieldId | null
): EarnEntryIntent => ({
  ...intent,
  amountTouched: false,
  requestedValidator: null,
  // The user chose; the selection is theirs, no longer the init params'.
  seededSelection: false,
  selectedProviderOption: null,
  selectedValidators: null,
  selectedYieldId,
  stakeAmount: "",
  tronResource: null,
  useMaxAmount: false,
});

export const selectCategory = (
  intent: EarnEntryIntent,
  category: YieldCategory
): EarnEntryIntent =>
  intent.selectedCategory === category
    ? intent
    : resetYieldIntent(
        { ...intent, selectedCategory: category, selectedTokenKey: null },
        null
      );

export const selectToken = (
  intent: EarnEntryIntent,
  tokenKey: EarnTokenKey
): EarnEntryIntent =>
  intent.selectedTokenKey === tokenKey
    ? intent
    : resetYieldIntent({ ...intent, selectedTokenKey: tokenKey }, null);

export const selectYield = (
  intent: EarnEntryIntent,
  yieldId: YieldId
): EarnEntryIntent =>
  intent.selectedYieldId === yieldId
    ? intent
    : resetYieldIntent(intent, yieldId);

/**
 * Selects a yield from anywhere in Earn's catalog: its category, when Earn
 * groups by one, and its token along with it, as a deep link would.
 */
export const selectCatalogYield = (
  intent: EarnEntryIntent,
  { category, tokenKey, yieldId }: CatalogYieldTarget
): EarnEntryIntent =>
  resetYieldIntent(
    {
      ...intent,
      selectedCategory: category ?? intent.selectedCategory,
      selectedTokenKey: tokenKey,
    },
    yieldId
  );

export const selectValidator = ({
  fallbackSelection,
  intent,
  network,
  multiselect,
  validator,
}: {
  readonly fallbackSelection: ReadonlyArray<EarnValidator>;
  readonly intent: EarnEntryIntent;
  readonly network: Network;
  readonly multiselect: boolean;
  readonly validator: EarnValidator;
}): EarnEntryIntent => {
  const selected = intent.selectedValidators ?? fallbackSelection;
  const next = chooseValidator(selected, validator, multiselect, network);
  return next === selected ? intent : { ...intent, selectedValidators: next };
};

export const removeValidator = ({
  fallbackSelection,
  intent,
  validatorKey,
}: {
  readonly fallbackSelection: ReadonlyArray<EarnValidator>;
  readonly intent: EarnEntryIntent;
  readonly validatorKey: EarnValidatorKey;
}): EarnEntryIntent => {
  const selected = intent.selectedValidators ?? fallbackSelection;
  const next = withoutValidator(selected, validatorKey);
  return next === selected ? intent : { ...intent, selectedValidators: next };
};

export const selectProviderOption = (
  intent: EarnEntryIntent,
  selectedProviderOption: ProviderOption
): EarnEntryIntent => ({ ...intent, selectedProviderOption });

export const selectTronResource = (
  intent: EarnEntryIntent,
  tronResource: TronResource
): EarnEntryIntent => ({ ...intent, tronResource });

export const setAmount = (
  intent: EarnEntryIntent,
  stakeAmount: string,
  useMaxAmount = false
): EarnEntryIntent => ({
  ...intent,
  amountTouched: true,
  stakeAmount,
  useMaxAmount,
});
