import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { ValidatorsConfig } from "../../../domain/earn/yield.ts";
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
  type ValidatorListing,
  validatorListing,
} from "../model/choices.ts";

/** Earn needs all preferred validators before it chooses an initial one. A
 * position can instead page through the whole directory in its given order. */
const pickerQueries = <Current>(
  readOf: (current: Current) => ValidatorListing | undefined,
  searchOf: (current: Current) => string,
  listing: "preferredFirst" | "directoryOrder"
) => ({
  preferred: {
    query: PreferredValidators,
    args: (current: Current) => {
      const read = readOf(current);
      if (!read || read.fromDirectory === "none") return undefined;
      return read.fromDirectory === "preferred" || listing === "preferredFirst"
        ? { yieldId: read.yieldId }
        : undefined;
    },
  },
  directory: {
    query: Validators,
    args: (current: Current) => {
      const read = readOf(current);
      return read?.fromDirectory === "all"
        ? validatorsArgs({
            preferred: listing === "preferredFirst" ? false : null,
            status: "active",
            yieldId: read.yieldId,
          })
        : undefined;
    },
  },
  namedValidators: {
    queryMany: ValidatorsAtAddresses,
    args: (current: Current) => {
      const read = readOf(current);
      return read
        ? validatorsAtAddressesArgs({
            addresses: read.named,
            status: "active",
            yieldId: read.yieldId,
          })
        : [];
    },
  },
  searchedValidators: {
    query: Validators,
    debounce: "300 millis" as const,
    args: (current: Current) => {
      const search = searchOf(current).trim();
      const read = search ? readOf(current) : undefined;
      return read
        ? validatorsArgs({ search, status: "active", yieldId: read.yieldId })
        : undefined;
    },
  },
});

export const earnValidatorQueries = <Current, Message>(
  readOf: (current: Current) => ValidatorListing | undefined,
  searchOf: (current: Current) => string,
  onChange: () => Message
) => {
  const { preferred, directory, namedValidators, searchedValidators } =
    pickerQueries(readOf, searchOf, "preferredFirst");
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
  const readOf = (current: Current) => {
    const data = subject(current);
    return (
      data && {
        ...validatorListing(data.yieldDto, data.validatorsConfig),
        validatorsConfig: data.validatorsConfig,
      }
    );
  };
  const { preferred, directory, ...queries } = pickerQueries(
    (current: Current) => readOf(current) ?? undefined,
    searchOf,
    "directoryOrder"
  );
  return {
    queries: { ...queries, validators: directory, policyPreferred: preferred },
    resolve: (
      current: Current & { readonly queries: PositionValidatorQueries }
    ) => {
      const read = readOf(current);
      return positionValidatorChoices(read, searchOf(current), current.queries);
    },
  };
};
