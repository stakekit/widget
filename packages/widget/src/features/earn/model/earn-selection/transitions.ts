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
import { tokenString } from "../../../../domain/token/token.ts";
import {
  chooseValidator,
  withoutValidator,
} from "../../../validator-selection/index.ts";
import type { EarnEntryState } from "./entry-state.ts";
import {
  type CatalogYieldTarget,
  type EarnChoice,
  type EarnEntered,
  type EarnSelection,
  type EarnTokenKey,
  nothingEntered,
} from "./types.ts";

/**
 * The user's changes to Earn's entry. Each takes the selection `shown` as the
 * user made it, and spends the seed that selection came from.
 */
const choose = (state: EarnEntryState, chosen: EarnChoice): EarnEntryState => ({
  ...state,
  initialized: true,
  seed: null,
  awaitedSeed: null,
  chosen,
  entered: nothingEntered,
});

const shownToken = ({ token }: EarnSelection) =>
  token ? tokenString(token.token) : null;

/**
 * What an action on the token alone makes the user's own: a provisional yield
 * is none of it, nor are its validators.
 */
const withoutProvisionalYield = (shown: EarnSelection): EarnSelection =>
  shown.provisional ? { ...shown, yield: null, validators: [] } : shown;

/**
 * The selection shown becomes the user's own, with `entered` added for it.
 * That holds its default validators too: the API orders equal ones anew on
 * every read. Until its yield's validators load, `shown` has none to hold.
 */
const enterFor = (
  state: EarnEntryState,
  shown: EarnSelection,
  entered: Partial<EarnEntered>
): EarnEntryState => {
  const tokenKey = shownToken(shown);
  if (tokenKey === null) return state;
  const { chosen } = state;
  return {
    ...state,
    initialized: true,
    seed: null,
    awaitedSeed: null,
    chosen:
      // A chosen yield that is loading again is still the one shown.
      chosen?.tokenKey === tokenKey && !shown.yield
        ? chosen
        : {
            category: shown.category,
            tokenKey,
            yieldId: shown.yield?.id ?? null,
          },
    entered: {
      ...state.entered,
      selectedValidators:
        state.entered.selectedValidators ??
        (shown.validators.length > 0 ? shown.validators : null),
      ...entered,
    },
  };
};

export const selectCategory = (
  state: EarnEntryState,
  shown: EarnSelection,
  category: YieldCategory
): EarnEntryState =>
  (state.chosen?.category ?? shown.category) === category
    ? state
    : choose(state, { category, tokenKey: null, yieldId: null });

export const selectToken = (
  state: EarnEntryState,
  shown: EarnSelection,
  tokenKey: EarnTokenKey
): EarnEntryState => {
  if (state.chosen?.tokenKey === tokenKey) return state;
  return shownToken(shown) === tokenKey
    ? enterFor(state, withoutProvisionalYield(shown), {})
    : choose(state, { category: shown.category, tokenKey, yieldId: null });
};

export const selectYield = (
  state: EarnEntryState,
  shown: EarnSelection,
  yieldId: YieldId
): EarnEntryState => {
  if (state.chosen?.yieldId === yieldId) return state;
  return shown.yield?.id === yieldId
    ? enterFor(state, shown, {})
    : choose(state, {
        category: shown.category,
        tokenKey: shownToken(shown),
        yieldId,
      });
};

/**
 * Selects a yield from anywhere in Earn's catalog: its category, when Earn
 * groups by one, and its token along with it, as a deep link would.
 */
export const selectCatalogYield = (
  state: EarnEntryState,
  shown: EarnSelection,
  { category, tokenKey, yieldId }: CatalogYieldTarget
): EarnEntryState =>
  choose(state, { category: category ?? shown.category, tokenKey, yieldId });

export const selectValidator = (
  state: EarnEntryState,
  shown: EarnSelection,
  {
    network,
    multiselect,
    validator,
  }: Readonly<{
    network: Network;
    multiselect: boolean;
    validator: EarnValidator;
  }>
): EarnEntryState => {
  const selected = state.entered.selectedValidators ?? shown.validators;
  const next = chooseValidator(selected, validator, multiselect, network);
  return next === selected
    ? state
    : enterFor(state, shown, { selectedValidators: next });
};

export const removeValidator = (
  state: EarnEntryState,
  shown: EarnSelection,
  validatorKey: EarnValidatorKey
): EarnEntryState => {
  const selected = state.entered.selectedValidators ?? shown.validators;
  const next = withoutValidator(selected, validatorKey);
  return next === selected
    ? state
    : enterFor(state, shown, { selectedValidators: next });
};

export const selectProviderOption = (
  state: EarnEntryState,
  shown: EarnSelection,
  selectedProviderOption: ProviderOption
): EarnEntryState => enterFor(state, shown, { selectedProviderOption });

export const selectTronResource = (
  state: EarnEntryState,
  shown: EarnSelection,
  tronResource: TronResource
): EarnEntryState => enterFor(state, shown, { tronResource });

export const setAmount = (
  state: EarnEntryState,
  shown: EarnSelection,
  stakeAmount: string,
  useMaxAmount = false
): EarnEntryState =>
  enterFor(state, withoutProvisionalYield(shown), {
    amountTouched: true,
    stakeAmount,
    useMaxAmount,
  });

/**
 * An amount typed while a chosen token's yields or its yield's validators
 * load belongs to the ones shown once they have.
 */
export const pinShownSelection = (
  state: EarnEntryState,
  shown: EarnSelection
): EarnEntryState => {
  if (shown.provisional) return state;
  const { chosen, entered } = state;
  const yieldLoaded = chosen?.yieldId === null && shown.yield !== null;
  const validatorsLoaded =
    entered.selectedValidators === null && shown.validators.length > 0;
  return entered.amountTouched && (yieldLoaded || validatorsLoaded)
    ? enterFor(state, shown, {})
    : state;
};
