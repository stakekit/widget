import type { EligibleValidator } from "../../../../domain/earn/validator-policy.ts";
import type { EarnValidator } from "../../../../domain/earn/validator.ts";
import { validatorAddressIdentity } from "../../../../domain/earn/validator.ts";

const sameValidator = (first: EarnValidator, second: EarnValidator) =>
  validatorAddressIdentity(first.address) ===
    validatorAddressIdentity(second.address) &&
  first.subnet?.id === second.subnet?.id;

/** Matches an init-param validator against a validator's name or address. */
export const matchesRequestedValidator = (
  validator: EarnValidator,
  requested: string
) =>
  validator.name?.toLowerCase() === requested.toLowerCase() ||
  validatorAddressIdentity(validator.address) ===
    validatorAddressIdentity(requested);

/**
 * A requested validator wins over the default; when neither the catalog nor
 * the directory lookup (`requestedMatch`) has it as an Eligible Validator, the
 * selection stays empty so the user picks one explicitly. A selected validator
 * missing from the options goes only when the list that would hold it is
 * complete.
 */
export const resolveValidators = ({
  complete,
  preferredComplete,
  requestedMatch,
  requestedValidator,
  selectedValidators,
  validatorOptions,
}: {
  readonly complete: boolean;
  readonly preferredComplete: boolean;
  readonly requestedMatch: EligibleValidator | null;
  readonly requestedValidator: string | null;
  readonly selectedValidators: ReadonlyArray<EligibleValidator> | null;
  readonly validatorOptions: ReadonlyArray<EligibleValidator>;
}): ReadonlyArray<EligibleValidator> => {
  if (selectedValidators?.length) {
    return selectedValidators.flatMap((selected) => {
      const current = validatorOptions.find((option) =>
        sameValidator(option, selected)
      );
      if (current) return [current];
      const gone = complete || (preferredComplete && selected.preferred);
      return gone ? [] : [selected];
    });
  }

  if (requestedValidator) {
    const initialValidator =
      validatorOptions.find((validator) =>
        matchesRequestedValidator(validator, requestedValidator)
      ) ?? requestedMatch;
    return initialValidator ? [initialValidator] : [];
  }

  return validatorOptions.slice(0, 1);
};
