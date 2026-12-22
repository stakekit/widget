import {
  policyFor,
  type ValidatorPolicy,
  type ValidatorsConfig,
} from "../../../domain/earn/validator-policy.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  PreferredValidators,
  Validators,
  ValidatorsAtAddresses,
  validatorsArgs,
  validatorsAtAddressesArgs,
} from "../../../queries/validator-directory/validator-directory.ts";
import {
  positionValidatorChoices,
  type PositionValidatorQueries,
} from "../model/choices.ts";

/** Earn needs all preferred validators before it chooses an initial one. A
 * position can instead page through the whole directory in its given order. */
const pickerQueries = <Current>(
  policyOf: (current: Current) => ValidatorPolicy | undefined,
  searchOf: (current: Current) => string,
  listing: "preferredFirst" | "directoryOrder"
) => ({
  preferred: {
    query: PreferredValidators,
    args: (current: Current) => {
      const policy = policyOf(current);
      if (!policy || policy.listing.fromDirectory === "none") return undefined;
      return policy.listing.fromDirectory === "preferred" ||
        listing === "preferredFirst"
        ? { yieldId: policy.yieldId }
        : undefined;
    },
  },
  directory: {
    query: Validators,
    args: (current: Current) => {
      const policy = policyOf(current);
      return policy?.listing.fromDirectory === "all"
        ? validatorsArgs({
            preferred: listing === "preferredFirst" ? false : null,
            status: "active",
            yieldId: policy.yieldId,
          })
        : undefined;
    },
  },
  namedValidators: {
    queryMany: ValidatorsAtAddresses,
    args: (current: Current) => {
      const policy = policyOf(current);
      return policy
        ? validatorsAtAddressesArgs({
            addresses: policy.listing.named,
            status: "active",
            yieldId: policy.yieldId,
          })
        : [];
    },
  },
  searchedValidators: {
    query: Validators,
    debounce: "300 millis" as const,
    args: (current: Current) => {
      const search = searchOf(current).trim();
      const policy = search ? policyOf(current) : undefined;
      return policy
        ? validatorsArgs({ search, status: "active", yieldId: policy.yieldId })
        : undefined;
    },
  },
});

export const earnValidatorQueries = <Current, Message>(
  policyOf: (current: Current) => ValidatorPolicy | undefined,
  searchOf: (current: Current) => string,
  onChange: () => Message
) => {
  const { preferred, directory, namedValidators, searchedValidators } =
    pickerQueries(policyOf, searchOf, "preferredFirst");
  return {
    preferredValidators: { ...preferred, onChange },
    directoryValidators: { ...directory, onChange },
    namedValidators: { ...namedValidators, onChange },
    searchedValidators,
  };
};

export const positionValidatorPicker = <Current>(
  subject: (current: Current) => Readonly<{
    yieldDto: EarnYieldWithProvider;
    validatorsConfig: ValidatorsConfig;
  }> | null,
  searchOf: (current: Current) => string
) => {
  const policyOf = (current: Current) => {
    const data = subject(current);
    return data ? policyFor(data.validatorsConfig, data.yieldDto) : undefined;
  };
  const { preferred, directory, ...queries } = pickerQueries(
    policyOf,
    searchOf,
    "directoryOrder"
  );
  return {
    queries: { ...queries, validators: directory, policyPreferred: preferred },
    resolve: (
      current: Current & { readonly queries: PositionValidatorQueries }
    ) =>
      positionValidatorChoices(
        policyOf(current),
        searchOf(current),
        current.queries
      ),
  };
};
