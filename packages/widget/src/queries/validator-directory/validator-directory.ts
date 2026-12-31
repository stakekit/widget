import { Array as EArray, Effect, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import {
  EarnValidator,
  validatorAddressIdentities,
  validatorAddressIdentity,
} from "../../domain/earn/validator.ts";
import {
  ValidatorAddress,
  YieldId,
} from "../../domain/identity/identifiers.ts";
import {
  type ValidatorDirectoryRequest,
  YieldResourceSource,
} from "../../services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "../../services/resource-invalidation.ts";
import {
  API_MAX_PAGE_SIZE,
  getNextPageOffset,
  loadAllPages,
} from "../../shared/pagination.ts";
import { ApiReadError } from "../conventions.ts";

const CONCURRENCY = 5;

/** How long a Yield's validators stay fresh. */
const staleTime = "2 minutes";

/** Validators are part of the yields API's catalog. */
const reactivityKeys = () => resourceInvalidationKeys.yieldCatalog();

const Validator = Schema.toType(EarnValidator);
const ValidatorStatus = Schema.NullOr(Schema.Literal("active"));

/** The part of an infinite result a validator picker observes. */
export type ValidatorPages = Readonly<{
  items: ReadonlyArray<EarnValidator>;
  more: Pick<Query.More<ApiReadError>, "_tag">;
  pages: ReadonlyArray<Readonly<{ yieldId: YieldId }>>;
}>;

/**
 * A validator list as far as it is `yieldId`'s. A search shows its last
 * matches while the next one loads; another yield's read as not loaded yet.
 */
export const validatorsOfYield = <E>(
  yieldId: YieldId,
  result: AsyncResult.AsyncResult<ValidatorPages, E>
): AsyncResult.AsyncResult<ValidatorPages, E> =>
  Option.exists(AsyncResult.value(result), ({ pages }) =>
    pages.some((page) => page.yieldId !== yieldId)
  )
    ? AsyncResult.initial(true)
    : result;

export const ValidatorsArgs = Schema.Struct({
  preferred: Schema.NullOr(Schema.Boolean),
  search: Schema.NullOr(Schema.String),
  status: ValidatorStatus,
  yieldId: YieldId,
});
export type ValidatorsArgs = typeof ValidatorsArgs.Type;

/**
 * A validator list's args, normalized so equivalent filters share one
 * entry: absent filters and a blank search are null.
 */
export const validatorsArgs = (input: {
  readonly preferred?: boolean | null;
  readonly search?: string | null;
  readonly status?: "active" | null;
  readonly yieldId: YieldId;
}): ValidatorsArgs => ({
  preferred: input.preferred ?? null,
  search: input.search?.trim() || null,
  status: input.status ?? null,
  yieldId: input.yieldId,
});

/**
 * Where each branch of a validator list goes on: the whole list, or a
 * search's name and address matches, each at its next offset (null once
 * done or not searched).
 */
const ValidatorCursor = Schema.Struct({
  list: Schema.NullOr(Schema.Number),
  name: Schema.NullOr(Schema.Number),
  address: Schema.NullOr(Schema.Number),
});
type ValidatorCursor = typeof ValidatorCursor.Type;
type ValidatorBranch = keyof ValidatorCursor;

const ValidatorPage = Schema.Struct({
  /** The yield the page was read for. */
  yieldId: YieldId,
  items: Schema.Array(Validator),
  /** The cursor of the page after this one, null on the last page. */
  next: Schema.NullOr(ValidatorCursor),
});

const validatorBranches = [
  "list",
  "name",
  "address",
] as const satisfies ReadonlyArray<ValidatorBranch>;

const toRequest = (
  args: ValidatorsArgs,
  branch: ValidatorBranch,
  offset: number
): ValidatorDirectoryRequest => ({
  limit: API_MAX_PAGE_SIZE,
  offset,
  yieldId: args.yieldId,
  ...(branch === "address" && args.search ? { address: args.search } : {}),
  ...(branch === "name" && args.search ? { name: args.search } : {}),
  ...(args.preferred === null ? {} : { preferred: args.preferred }),
  ...(args.status ? { status: args.status } : {}),
});

/**
 * A Yield's validators, a page at a time. A search reads the name and the
 * address matches side by side, each branch to its own end; a validator
 * both list is shown once.
 */
export class Validators extends Query.InfiniteService<Validators>()(
  "@stakekit/widget/queries/Validators",
  {
    args: ValidatorsArgs,
    page: ValidatorPage,
    items: (page) => page.items,
    key: (validator) => validator.key,
    error: ApiReadError,
    cursor: ValidatorCursor,
    next: (lastPage) => Option.fromNullishOr(lastPage.next),
    staleTime,
    reactivityKeys,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return (args, cursor) => {
        const current = Option.getOrElse(cursor, (): ValidatorCursor =>
          args.search
            ? { list: null, name: 0, address: 0 }
            : { list: 0, name: null, address: null }
        );
        const activeBranches = validatorBranches.flatMap(
          (branch): Array<readonly [ValidatorBranch, number]> => {
            const offset = current[branch];
            return offset === null ? [] : [[branch, offset]];
          }
        );
        return Effect.forEach(
          activeBranches,
          ([branch, offset]) =>
            source
              .listValidators(toRequest(args, branch, offset))
              .pipe(Effect.map((page) => [branch, page] as const)),
          { concurrency: 2 }
        ).pipe(
          Effect.map((pages) => {
            const next: Record<ValidatorBranch, number | null> = {
              ...current,
            };
            for (const [branch, page] of pages) {
              next[branch] = Option.getOrNull(getNextPageOffset(page));
            }
            return {
              yieldId: args.yieldId,
              items: pages.flatMap(([, page]) => page.items ?? []),
              next: Object.values(next).some((offset) => offset !== null)
                ? next
                : null,
            };
          })
        );
      };
    })
  );
}

const uniqueByKey = (validators: ReadonlyArray<EarnValidator>) => {
  const seen = new Set<string>();
  return validators.filter((validator) => {
    if (seen.has(validator.key)) return false;
    seen.add(validator.key);
    return true;
  });
};

/** Every preferred active validator of a Yield, read to the last page. */
export class PreferredValidators extends Query.Service<PreferredValidators>()(
  "@stakekit/widget/queries/PreferredValidators",
  {
    args: { yieldId: YieldId },
    success: Schema.Array(Validator),
    error: ApiReadError,
    staleTime,
    reactivityKeys,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return ({ yieldId }) =>
        loadAllPages({
          concurrency: CONCURRENCY,
          fetchPage: (offset) =>
            source.listValidators({
              limit: API_MAX_PAGE_SIZE,
              offset,
              preferred: true,
              status: "active",
              yieldId,
            }),
          pageSize: API_MAX_PAGE_SIZE,
        }).pipe(Effect.map(uniqueByKey));
    })
  );
}

/** The most addresses one validator lookup takes. */
const API_MAX_VALIDATOR_ADDRESSES = 100;

/** The validators listed at exactly one of these addresses. */
const listedAt = (
  addresses: ReadonlyArray<ValidatorAddress>,
  validators: ReadonlyArray<EarnValidator>
) => {
  // The API matches addresses in any case; only hex ones ignore it.
  const sought = new Set(validatorAddressIdentities(addresses));
  return validators.filter((validator) =>
    sought.has(validatorAddressIdentity(validator.address))
  );
};

export const ValidatorsAtAddressesArgs = Schema.Struct({
  addresses: Schema.Array(ValidatorAddress),
  status: ValidatorStatus,
  yieldId: YieldId,
});
export type ValidatorsAtAddressesArgs = typeof ValidatorsAtAddressesArgs.Type;

/**
 * The batches that look these addresses up, each as many as one request
 * takes. Sorted before batching, so reordering the addresses keeps the
 * batches and their cached results.
 */
export const validatorsAtAddressesArgs = ({
  addresses,
  status,
  yieldId,
}: ValidatorsAtAddressesArgs): ReadonlyArray<ValidatorsAtAddressesArgs> =>
  EArray.chunksOf(addresses.toSorted(), API_MAX_VALIDATOR_ADDRESSES).map(
    (batch) => ({ addresses: batch, status, yieldId })
  );

/**
 * Every page of the validators at exactly a batch's addresses, one per
 * subnet where the network has subnets, in the directory's order. Make the
 * batches with `validatorsAtAddressesArgs`: one address alone (an Activity
 * row's validator) is a batch of one, the same entry any batch of it is.
 */
export class ValidatorsAtAddresses extends Query.Service<ValidatorsAtAddresses>()(
  "@stakekit/widget/queries/ValidatorsAtAddresses",
  {
    args: ValidatorsAtAddressesArgs,
    success: Schema.Array(Validator),
    error: ApiReadError,
    staleTime,
    reactivityKeys,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* YieldResourceSource;
      return ({ addresses, status, yieldId }) =>
        loadAllPages({
          concurrency: CONCURRENCY,
          fetchPage: (offset) =>
            source.listValidators({
              addresses,
              limit: API_MAX_PAGE_SIZE,
              offset,
              yieldId,
              ...(status ? { status } : {}),
            }),
          pageSize: API_MAX_PAGE_SIZE,
        }).pipe(Effect.map((validators) => listedAt(addresses, validators)));
    })
  );
}
