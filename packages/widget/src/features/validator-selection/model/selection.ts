import { getMaxSelectedValidators } from "../../../domain/earn/validator.ts";
import type { Network } from "../../../domain/network/network.ts";

/** Earn retains full validators; pending actions retain only the chosen key and address.
 * Keep the original selection on a limit or last-choice refusal. */
export const chooseValidator = <V extends { readonly key: string }>(
  chosen: ReadonlyArray<V>,
  choice: V,
  multiple: boolean,
  network: Network
): ReadonlyArray<V> => {
  if (!multiple) return [choice];
  if (chosen.some(({ key }) => key === choice.key))
    return withoutValidator(chosen, choice.key);
  const limit = getMaxSelectedValidators(network);
  return limit !== null && chosen.length >= limit
    ? chosen
    : [...chosen, choice];
};

export const withoutValidator = <V extends { readonly key: string }>(
  chosen: ReadonlyArray<V>,
  key: string
): ReadonlyArray<V> =>
  chosen.length === 1 && chosen[0]?.key === key
    ? chosen
    : chosen.filter((item) => item.key !== key);
