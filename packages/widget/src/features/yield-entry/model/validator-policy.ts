import {
  type EarnValidator,
  validatorAddressIdentity,
} from "../../../domain/earn/validator.ts";
import { groupBy } from "../../../shared/lib/general.ts";

/** Each validator once, where it first appears. */
export const uniqueValidators = (
  validators: ReadonlyArray<EarnValidator>
): Array<EarnValidator> => {
  const seen = new Set<string>();
  return validators.filter((validator) => {
    if (seen.has(validator.key)) return false;
    seen.add(validator.key);
    return true;
  });
};

/**
 * The validators looked up at the policy's addresses, back in the order the
 * policy names them: the lookups answer in batches, in the directory's order.
 */
export const inPolicyOrder = (
  addresses: ReadonlyArray<string>,
  validators: ReadonlyArray<EarnValidator>
) => {
  const atAddress = groupBy(validators, (validator) =>
    validatorAddressIdentity(validator.address)
  );
  return addresses.flatMap(
    (address) => atAddress.get(validatorAddressIdentity(address)) ?? []
  );
};
