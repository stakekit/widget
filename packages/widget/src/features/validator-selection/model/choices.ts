import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  type EarnValidator,
  validatorAddressIdentity,
} from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getValidatorPolicyListing,
  rankedByRewardRate,
  rankedEligibleValidators,
  type ValidatorsConfig,
} from "../../../domain/earn/yield.ts";
import type { ApiReadError } from "../../../queries/conventions.ts";
import type { ValidatorPages } from "../../../queries/validator-directory/validator-directory.ts";
import { groupBy } from "../../../shared/lib/general.ts";

/** Each validator once, where it first appears. */
const uniqueValidators = (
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
const inPolicyOrder = (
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

export const validatorListing = (
  yieldDto: EarnYieldWithProvider,
  validatorsConfig: ValidatorsConfig
) => {
  const network = yieldDto.token.network;
  return {
    network,
    yieldId: yieldDto.id,
    ...getValidatorPolicyListing({ network, validatorsConfig }),
  };
};
export type ValidatorListing = ReturnType<typeof validatorListing>;

type Validators = ReadonlyArray<EarnValidator>;
type List = Readonly<{ items: Validators; complete: boolean }>;
type Result<A, E = ApiReadError> = AsyncResult.AsyncResult<A, E>;
type Lookups<E> = ReadonlyArray<Readonly<{ result: Result<Validators, E> }>>;
export type PositionValidatorQueries = Readonly<{
  validators?: Result<ValidatorPages>;
  searchedValidators?: Result<ValidatorPages>;
  namedValidators?: Lookups<ApiReadError>;
  policyPreferred?: Result<Validators>;
}>;

const matches = <E>(lookups: Lookups<E>) =>
  lookups.flatMap(({ result }) =>
    Option.getOrElse(AsyncResult.value(result), () => [])
  );

/** An incomplete lookup may add choices, but cannot disprove a previous selection. */
export const namedValidators = <E>(
  lookups: Lookups<E>
): Result<List, never> => {
  if (lookups.some(({ result }) => AsyncResult.isInitial(result)))
    return AsyncResult.initial(true);
  return AsyncResult.success({
    items: matches(lookups),
    complete: lookups.every(({ result }) => AsyncResult.isSuccess(result)),
  });
};

const eligible = (
  read: ValidatorListing,
  validatorsConfig: ValidatorsConfig,
  validators: Validators
) =>
  rankedEligibleValidators({
    network: read.network,
    yieldId: read.yieldId,
    validatorsConfig,
    validators: uniqueValidators(validators),
  });

/** Earn waits for the required lists before choosing a default. The directory
 * is authoritative for completeness when the policy leaves it unbounded. */
export const listedValidators = <E>(
  read: ValidatorListing,
  validatorsConfig: ValidatorsConfig,
  results: Readonly<{
    named: Result<List, E>;
    directory: Result<List, E>;
    preferred: Result<Validators, E>;
  }>
): Result<List, E> => {
  const named = AsyncResult.map(results.named, ({ complete, items }) => ({
    complete,
    items: inPolicyOrder(read.named, items),
  }));
  const listed = () => {
    switch (read.fromDirectory) {
      case "none":
        return named;
      case "preferred":
        return AsyncResult.map(
          AsyncResult.all({ named, preferred: results.preferred }),
          ({ named, preferred }) => ({
            complete: named.complete,
            items: [...preferred, ...named.items],
          })
        );
      case "all":
        return AsyncResult.map(
          AsyncResult.all({
            directory: results.directory,
            named,
            preferred: results.preferred,
          }),
          ({ named, preferred, directory }) => ({
            complete: directory.complete,
            items: [...preferred, ...directory.items, ...named.items],
          })
        );
    }
  };
  return AsyncResult.map(listed(), ({ complete, items }) => ({
    complete,
    items: eligible(read, validatorsConfig, items),
  }));
};

const valueOf = <A, E>(result: Result<A, E> | undefined) =>
  result && Option.getOrUndefined(AsyncResult.value(result));

const pageOf = <E, const Key extends string | null>(
  result: Result<ValidatorPages, E> | undefined,
  nextPage: Key
) => {
  const value = valueOf(result);
  return {
    nextPage,
    items: value?.items ?? [],
    hasMore: value?.more._tag === "Available",
    loadingMore: value?.more._tag === "Loading",
    loading:
      result !== undefined &&
      (AsyncResult.isInitial(result) || result.waiting) &&
      !value?.items.length,
  };
};

/** Searching never changes the list used for initial selection. */
export const earnValidatorChoices = <E>({
  read,
  validatorsConfig,
  condensed,
  search,
  directory,
  searched,
  items,
  loading,
}: Readonly<{
  read: ValidatorListing | undefined;
  validatorsConfig: ValidatorsConfig;
  condensed: boolean;
  search: string;
  directory: Result<ValidatorPages, E> | undefined;
  searched: Result<ValidatorPages, E> | undefined;
  items: Validators;
  loading: boolean;
}>) => {
  const ranking = (validators: Validators) => {
    if (!read) return validators;
    const input = { network: read.network, validatorsConfig, validators };
    return condensed
      ? rankedByRewardRate(input)
      : rankedEligibleValidators({ ...input, yieldId: read.yieldId });
  };
  if (search.trim()) {
    const page = pageOf(searched, "searchedValidators");
    return { ...page, items: ranking(page.items) };
  }
  const page =
    read?.fromDirectory === "all"
      ? pageOf(directory, "directoryValidators")
      : pageOf(undefined, null);
  return { ...page, items: ranking(items), loading };
};

/** A position has no default to settle. Offer each usable batch as it arrives,
 * keeping named validators ahead of a partially loaded directory. */
export const positionValidatorChoices = (
  read:
    | (ValidatorListing & { readonly validatorsConfig: ValidatorsConfig })
    | null,
  search: string,
  queries: PositionValidatorQueries
) => {
  if (!read) return pageOf(undefined, null);
  const { validatorsConfig } = read;
  if (search.trim()) {
    const page = pageOf(queries.searchedValidators, "searchedValidators");
    return { ...page, items: eligible(read, validatorsConfig, page.items) };
  }
  const lookups = queries.namedValidators ?? [];
  const named = inPolicyOrder(read.named, matches(lookups));
  const page =
    read.fromDirectory === "all"
      ? pageOf(queries.validators, "validators")
      : pageOf(undefined, null);
  const items =
    read.fromDirectory === "preferred"
      ? [...(valueOf(queries.policyPreferred) ?? []), ...named]
      : [...named, ...page.items];
  return {
    ...page,
    items: eligible(read, validatorsConfig, items),
    loading:
      page.loading ||
      (named.length === 0 &&
        lookups.some(({ result }) => AsyncResult.isInitial(result))),
  };
};
