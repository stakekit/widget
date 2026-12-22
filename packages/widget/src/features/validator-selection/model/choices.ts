import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import type {
  EligibleValidator,
  ValidatorPolicy,
} from "../../../domain/earn/validator-policy.ts";
import {
  type EarnValidator,
  validatorAddressIdentity,
} from "../../../domain/earn/validator.ts";
import type { ApiReadError } from "../../../queries/conventions.ts";
import type { ValidatorPages } from "../../../queries/validator-directory/validator-directory.ts";
import { groupBy } from "../../../shared/lib/general.ts";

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

type Validators = ReadonlyArray<EarnValidator>;
type List<V = EarnValidator> = Readonly<{
  items: ReadonlyArray<V>;
  complete: boolean;
}>;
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

/** Earn waits for the required lists before choosing a default. The directory
 * is authoritative for completeness when the policy leaves it unbounded. */
export const listedValidators = <E>(
  { eligible, listing }: ValidatorPolicy,
  results: Readonly<{
    named: Result<List, E>;
    directory: Result<List, E>;
    preferred: Result<Validators, E>;
  }>
): Result<List<EligibleValidator>, E> => {
  const named = AsyncResult.map(results.named, ({ complete, items }) => ({
    complete,
    items: inPolicyOrder(listing.named, items),
  }));
  const listed = () => {
    switch (listing.fromDirectory) {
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
    items: eligible(items, "preferredFirst"),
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
  policy,
  condensed,
  search,
  directory,
  searched,
  items,
  loading,
}: Readonly<{
  policy: ValidatorPolicy | undefined;
  condensed: boolean;
  search: string;
  directory: Result<ValidatorPages, E> | undefined;
  searched: Result<ValidatorPages, E> | undefined;
  items: Validators;
  loading: boolean;
}>) => {
  const eligible = (validators: Validators) =>
    policy?.eligible(validators, condensed ? "rewardRate" : "preferredFirst") ??
    [];
  if (search.trim()) {
    const page = pageOf(searched, "searchedValidators");
    return { ...page, items: eligible(page.items) };
  }
  const page =
    policy?.listing.fromDirectory === "all"
      ? pageOf(directory, "directoryValidators")
      : pageOf(undefined, null);
  return { ...page, items: eligible(items), loading };
};

/** A position has no default to settle. Offer each usable batch as it arrives,
 * keeping named validators ahead of a partially loaded directory. */
export const positionValidatorChoices = (
  policy: ValidatorPolicy | undefined,
  search: string,
  queries: PositionValidatorQueries
) => {
  if (!policy) return { ...pageOf(undefined, null), items: [] };
  const { eligible, listing } = policy;
  if (search.trim()) {
    const page = pageOf(queries.searchedValidators, "searchedValidators");
    return { ...page, items: eligible(page.items, "preferredFirst") };
  }
  const lookups = queries.namedValidators ?? [];
  const named = inPolicyOrder(listing.named, matches(lookups));
  const page =
    listing.fromDirectory === "all"
      ? pageOf(queries.validators, "validators")
      : pageOf(undefined, null);
  const items =
    listing.fromDirectory === "preferred"
      ? [...(valueOf(queries.policyPreferred) ?? []), ...named]
      : [...named, ...page.items];
  return {
    ...page,
    items: eligible(items, "preferredFirst"),
    loading:
      page.loading ||
      (named.length === 0 &&
        lookups.some(({ result }) => AsyncResult.isInitial(result))),
  };
};
