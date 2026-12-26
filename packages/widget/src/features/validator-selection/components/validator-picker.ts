import { Effect, Schema } from "effect";
import { Command } from "effect/ui";

import {
  policyFor,
  type ValidatorPolicy,
  type ValidatorsConfig,
} from "../../../domain/earn/validator-policy.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { YieldId } from "../../../domain/identity/identifiers.ts";
import {
  PreferredValidators,
  Validators,
  ValidatorsArgs,
  ValidatorsAtAddresses,
  ValidatorsAtAddressesArgs,
  validatorsArgs,
  validatorsAtAddressesArgs,
} from "../../../queries/validator-directory/validator-directory.ts";
import {
  positionValidatorChoices,
  type PositionValidatorQueries,
} from "../model/choices.ts";

/**
 * Reads again the validators the host names, a yield's preferred ones or the
 * search for the one a link names.
 */
export class RetryValidatorReads extends Command.Service<RetryValidatorReads>()(
  "@stakekit/widget/features/validator-selection/RetryValidatorReads",
  {
    args: {
      lookups: Schema.Array(ValidatorsAtAddressesArgs),
      preferredOf: Schema.NullOr(YieldId),
      requested: Schema.NullOr(ValidatorsArgs),
    },
    invalidates: ({ lookups, preferredOf, requested }) => [
      ...lookups.map((args) => ValidatorsAtAddresses.entry(args)),
      ...(preferredOf === null
        ? []
        : [PreferredValidators.entry({ yieldId: preferredOf })]),
      ...(requested === null ? [] : [Validators.entry(requested)]),
    ],
  }
) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

/** Earn needs all preferred validators before it chooses an initial one. A
 * position can instead page through the whole directory in its given order.
 * Neither list outlives its yield: another yield's validator may not stake
 * there. A search keeps its last matches while the next one runs. */
const pickerQueries = <Current>(
  policyOf: (current: Current) => ValidatorPolicy | undefined,
  searchOf: (current: Current) => string,
  listing: "preferredFirst" | "directoryOrder"
) => ({
  preferred: {
    query: PreferredValidators,
    dropPrevious: true,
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
    dropPrevious: true,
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
    searchedValidators: { ...searchedValidators, onChange },
  };
};

export const positionValidatorPicker = <Current, Message>(
  subject: (current: Current) => Readonly<{
    yieldDto: EarnYieldWithProvider;
    validatorsConfig: ValidatorsConfig;
    excluded: ReadonlyArray<string>;
    /** Listed even where the directory or the policy leaves them out. */
    kept: ReadonlyArray<EarnValidator>;
  }> | null,
  browsed: (
    current: Current
  ) => Readonly<{ search: string; viewMore: boolean }>,
  onChange: () => Message
) => {
  const policyOf = (current: Current) => {
    const data = subject(current);
    return data ? policyFor(data.validatorsConfig, data.yieldDto) : undefined;
  };
  const { preferred, directory, namedValidators, searchedValidators } =
    pickerQueries(
      policyOf,
      (current) => browsed(current).search,
      "directoryOrder"
    );
  return {
    queries: {
      validators: { ...directory, onChange },
      policyPreferred: preferred,
      namedValidators: { ...namedValidators, onChange },
      searchedValidators: { ...searchedValidators, onChange },
    },
    resolve: (
      current: Current & { readonly queries: PositionValidatorQueries }
    ) => {
      const data = subject(current);
      return positionValidatorChoices({
        policy: policyOf(current),
        excluded: data?.excluded ?? [],
        kept: data?.kept ?? [],
        ...browsed(current),
        queries: current.queries,
      });
    },
  };
};
