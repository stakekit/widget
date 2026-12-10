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
  maxSelected,
  multiselect,
  validator,
}: {
  readonly fallbackSelection: ReadonlyArray<EarnValidator>;
  readonly intent: EarnEntryIntent;
  readonly maxSelected: number | null;
  readonly multiselect: boolean;
  readonly validator: EarnValidator;
}): EarnEntryIntent => {
  if (!multiselect) return { ...intent, selectedValidators: [validator] };

  const selected = intent.selectedValidators ?? fallbackSelection;
  const alreadySelected = selected.some(
    (candidate) => candidate.key === validator.key
  );
  if (
    !alreadySelected &&
    maxSelected !== null &&
    selected.length >= maxSelected
  ) {
    return intent;
  }
  const next = alreadySelected
    ? selected.filter((candidate) => candidate.key !== validator.key)
    : [...selected, validator];
  return next.length === 0 ? intent : { ...intent, selectedValidators: next };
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
  if (selected.length === 1 && selected[0]?.key === validatorKey) return intent;
  return {
    ...intent,
    selectedValidators: selected.filter(
      (validator) => validator.key !== validatorKey
    ),
  };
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
  stakeAmount: string
): EarnEntryIntent => ({
  ...intent,
  amountTouched: true,
  stakeAmount,
  useMaxAmount: false,
});

export const setMaxAmount = (
  intent: EarnEntryIntent,
  stakeAmount: string
): EarnEntryIntent => ({
  ...intent,
  amountTouched: true,
  stakeAmount,
  useMaxAmount: true,
});
