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
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import type { ApiReadError } from "../../../queries/conventions.ts";
import {
  type ValidatorPages,
  type ValidatorsArgs,
  type ValidatorsAtAddressesArgs,
  validatorsOfYield,
} from "../../../queries/validator-directory/validator-directory.ts";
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
type Lookups<E> = ReadonlyArray<
  Readonly<{ args: ValidatorsAtAddressesArgs; result: Result<Validators, E> }>
>;
export type PositionValidatorQueries = Readonly<{
  validators?: Result<ValidatorPages>;
  searchedValidators?: Result<ValidatorPages>;
  namedValidators?: Lookups<ApiReadError>;
  policyPreferred?: Result<Validators>;
}>;

/** Still read for the first time, or again after it failed. */
const isPending = <A, E>(result: Result<A, E>) =>
  Option.isNone(AsyncResult.value(result)) &&
  (AsyncResult.isInitial(result) || result.waiting);

const isFailed = <A, E>(result: Result<A, E>) =>
  Option.isNone(AsyncResult.value(result)) &&
  AsyncResult.isFailure(result) &&
  !result.waiting;

/** The reads beside the pages that failed, to read again. */
const failedReadsOf = <E>(
  lookups: Lookups<E>,
  {
    preferredOf = null,
    requested = null,
  }: Readonly<{
    preferredOf?: YieldId | null;
    requested?: ValidatorsArgs | null;
  }>
) => {
  const failed = lookups.flatMap(({ args, result }) =>
    isFailed(result) ? [args] : []
  );
  return failed.length > 0 || preferredOf !== null || requested !== null
    ? { lookups: failed, preferredOf, requested }
    : null;
};

const matches = <E>(
  lookups: ReadonlyArray<Pick<Lookups<E>[number], "result">>
) =>
  lookups.flatMap(({ result }) =>
    Option.getOrElse(AsyncResult.value(result), () => [])
  );

/** An incomplete lookup may add choices, but cannot disprove a previous selection. */
export const namedValidators = <E>(
  lookups: ReadonlyArray<Pick<Lookups<E>[number], "result">>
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

/** The page a list goes on from, and the validators loaded so far. */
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
    /** The first or the next page couldn't be read. */
    pageFailed: value
      ? value.more._tag === "Failed"
      : result !== undefined && isFailed(result),
    waiting:
      result !== undefined && (AsyncResult.isInitial(result) || result.waiting),
  };
};

/**
 * The choices a picker lists. While the user looks past the first ones (a
 * search, or "View all"), pages without any to offer are read on until one
 * has some: `missingPage` is the query to load the next page of now.
 * `failed` is what couldn't be loaded: the query to load a page of again,
 * and the other reads to run again.
 */
const choicesOf = <Key extends string | null>(
  { waiting, pageFailed, ...page }: ReturnType<typeof pageOf<unknown, Key>>,
  items: ReadonlyArray<EligibleValidator>,
  {
    browsing,
    loading,
    failedReads = null,
  }: Readonly<{
    browsing: boolean;
    loading: boolean;
    failedReads?: ReturnType<typeof failedReadsOf>;
  }>
) => {
  const none = items.length === 0;
  const readsOn = browsing && none;
  return {
    ...page,
    items,
    failed:
      pageFailed || failedReads
        ? { page: pageFailed ? page.nextPage : null, reads: failedReads }
        : null,
    loading: loading || (none && page.loadingMore) || (readsOn && page.hasMore),
    missingPage:
      readsOn && page.hasMore && !waiting && !loading ? page.nextPage : null,
  };
};

/** What a search found of the policy's validators, whatever its lists hold. */
const searchChoices = <E>(
  policy: ValidatorPolicy | undefined,
  searched: Result<ValidatorPages, E> | undefined,
  eligible: (validators: Validators) => ReadonlyArray<EligibleValidator>
) => {
  const page = pageOf(
    policy && searched && validatorsOfYield(policy.yieldId, searched),
    "searchedValidators"
  );
  const found = eligible(page.items);
  return choicesOf(page, found, {
    browsing: true,
    loading: page.waiting && found.length === 0,
  });
};

/** Searching never changes the list used for initial selection. */
export const earnValidatorChoices = <E>({
  policy,
  condensed,
  search,
  viewMore,
  directory,
  searched,
  named,
  requested,
  items,
  loading,
}: Readonly<{
  policy: ValidatorPolicy | undefined;
  condensed: boolean;
  search: string;
  viewMore: boolean;
  directory: Result<ValidatorPages, E> | undefined;
  searched: Result<ValidatorPages, E> | undefined;
  named: Lookups<E> | undefined;
  /** The search for the validator a link names, when no list has it. */
  requested:
    | Readonly<{
        args: ValidatorsArgs;
        result: Result<ValidatorPages, E> | undefined;
      }>
    | undefined;
  items: Validators;
  loading: boolean;
}>) => {
  const eligible = (validators: Validators) =>
    policy?.eligible(validators, condensed ? "rewardRate" : "preferredFirst") ??
    [];
  if (search.trim()) return searchChoices(policy, searched, eligible);
  const page =
    policy?.listing.fromDirectory === "all"
      ? pageOf(directory, "directoryValidators")
      : pageOf(undefined, null);
  const listed = eligible(items);
  const lookups = named ?? [];
  return choicesOf(page, listed, {
    browsing: viewMore,
    loading:
      loading ||
      (listed.length === 0 && lookups.some(({ result }) => isPending(result))),
    failedReads: failedReadsOf(lookups, {
      requested:
        requested?.result && isFailed(requested.result) ? requested.args : null,
    }),
  });
};

/** The validators in no other list, each once, marked preferred as the policy
 * says; one it leaves out is not. */
const unlisted = (
  policy: ValidatorPolicy,
  validators: Validators,
  listed: Validators
): Validators => {
  const eligible = new Map(
    policy
      .eligible(validators, "given")
      .map((validator) => [validator.key, validator] as const)
  );
  const taken = new Set(listed.map(({ key }) => key));
  return [
    ...new Map(
      validators
        .filter(({ key }) => !taken.has(key))
        .map(
          (validator) =>
            [
              validator.key,
              eligible.get(validator.key) ?? { ...validator, preferred: false },
            ] as const
        )
    ).values(),
  ];
};

/** A position has no default to settle. Offer each usable batch as it arrives,
 * keeping named validators ahead of a partially loaded directory. `kept` are
 * those the list misses of the ones to keep in it: inactive or blocked, they
 * can still be dropped. A search shows only what it finds. */
export const positionValidatorChoices = ({
  policy,
  kept,
  excluded,
  search,
  viewMore,
  queries,
}: Readonly<{
  policy: ValidatorPolicy | undefined;
  /** The validators to list even where the directory or the policy doesn't. */
  kept: Validators;
  /** The keys of validators the action can't choose, such as the one it leaves. */
  excluded: ReadonlyArray<string>;
  search: string;
  viewMore: boolean;
  queries: PositionValidatorQueries;
}>) => {
  if (!policy) {
    return {
      ...choicesOf(pageOf(undefined, null), [], {
        browsing: false,
        loading: false,
      }),
      kept: [],
    };
  }
  const { listing } = policy;
  const eligible = (validators: Validators) =>
    policy
      .eligible(validators, "preferredFirst")
      .filter(({ key }) => !excluded.includes(key));
  if (search.trim()) {
    return {
      ...searchChoices(policy, queries.searchedValidators, eligible),
      kept: [],
    };
  }
  const lookups = queries.namedValidators ?? [];
  const named = inPolicyOrder(listing.named, matches(lookups));
  const page =
    listing.fromDirectory === "all"
      ? pageOf(queries.validators, "validators")
      : pageOf(undefined, null);
  const preferred =
    listing.fromDirectory === "preferred" ? queries.policyPreferred : undefined;
  const items = eligible([
    ...(valueOf(preferred) ?? []),
    ...named,
    ...page.items,
  ]);
  return {
    ...choicesOf(page, items, {
      browsing: viewMore,
      loading:
        (page.waiting && page.items.length === 0) ||
        (named.length === 0 &&
          lookups.some(({ result }) => isPending(result))) ||
        (items.length === 0 && preferred !== undefined && isPending(preferred)),
      failedReads: failedReadsOf(lookups, {
        preferredOf: preferred && isFailed(preferred) ? policy.yieldId : null,
      }),
    }),
    kept: unlisted(policy, kept, items),
  };
};
