import type BigNumber from "bignumber.js";
import { type DateTime, Option } from "effect";
import { memoize } from "effect/Function";
import { AsyncResult } from "effect/reactivity";
import type { Query } from "effect/ui";

import type { YieldCampaign } from "../../../domain/earn/campaign.ts";
import type { YieldCategory } from "../../../domain/earn/contract.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { TokenBalance } from "../../../domain/finance/models.ts";
import type { Prices } from "../../../domain/finance/prices.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import { toPositionsData } from "../../../domain/portfolio/positions.ts";
import { tokenString } from "../../../domain/token/token.ts";
import type {
  ApiInputReadError,
  ApiReadError,
} from "../../../queries/conventions.ts";
import {
  heldIn,
  unseenYieldIds,
} from "../../../queries/earn-positions/earn-positions.ts";
import { earnTokenCatalog } from "../../../queries/earn-token-catalog/earn-token-catalog.ts";
import {
  earningCampaigns,
  liveCampaignRate,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import type {
  ValidatorPages,
  ValidatorsAtAddressesArgs,
} from "../../../queries/validator-directory/validator-directory.ts";
import { enrichedYieldDirectory } from "../../../queries/yield-directory/yield-directory.ts";
import type { YieldPositions } from "../../../queries/yield-positions/yield-positions.ts";
import type { ProvidersById } from "../../../queries/yield-provider/yield-provider.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import { mapAsyncResultError } from "../../../shared/effect/async-result.ts";
import { identityMemo } from "../../../shared/identity-memo.ts";
import { namedValidators } from "../../validator-selection/index.ts";
import type {
  CatalogToken,
  EarnObserved,
} from "../model/earn-selection/resolution.ts";
import {
  EarnCatalogError,
  type EarnCatalogOperation,
  type WalletHoldings,
} from "../model/earn-selection/types.ts";
import { makeEmptyHoldings } from "../model/earn-selection/view-model.ts";

type Result<A> = AsyncResult.AsyncResult<A, ApiInputReadError>;

type Offers = AsyncResult.AsyncResult<
  ReadonlyArray<CatalogToken>,
  ApiReadError
>;

type CategoryResults<A> = ReadonlyArray<
  Readonly<{
    args: Readonly<{ category: YieldCategory | null }>;
    result: A;
  }>
>;

/** The query results the Earn page resolves its selection from. */
export type EarnQueryResults = Readonly<{
  positions: Result<Query.Success<typeof YieldPositions>>;
  categoryCatalogs: CategoryResults<Result<ReadonlyArray<CatalogToken>>>;
  categoryOffers: CategoryResults<Offers>;
  tokenOffers: Offers;
  tokenCatalog: Result<ReadonlyArray<CatalogToken>>;
  balances: Result<ReadonlyArray<TokenBalance>>;
  balancePrices: Result<Prices>;
  providers: AsyncResult.AsyncResult<ProvidersById, ApiReadError>;
  campaigns: AsyncResult.AsyncResult<
    ReadonlyArray<YieldCampaign>,
    ApiReadError
  >;
  tokenYields: Directory;
  previousDirectory: Directory;
  reachableYields: Directory;
  movedTokenYields: Directory;
  preferredValidators: Result<ReadonlyArray<EarnValidator>>;
  directoryValidators: Result<ValidatorPages>;
  namedValidators: ReadonlyArray<
    Readonly<{
      args: ValidatorsAtAddressesArgs;
      result: Result<ReadonlyArray<EarnValidator>>;
    }>
  >;
  requestedValidators: Result<ValidatorPages>;
  /** The validator sheet's search matches, page by page. */
  searchedValidators: Result<ValidatorPages>;
}>;

type Directory = Parameters<typeof enrichedYieldDirectory>[0];

/**
 * The yields a directory's last answer leaves open: neither listed nor
 * reported missing, as after an answer to another token. Null before any
 * answer.
 */
export const unansweredYieldIds = (
  directory: Directory | undefined,
  yieldIds: ReadonlyArray<YieldId>
) => {
  const answer =
    directory && AsyncResult.value(directory).pipe(Option.getOrNull);
  if (!answer) return null;
  const { items, missingYieldIds } = answer;
  return yieldIds.filter(
    (id) =>
      !missingYieldIds.includes(id) && !items.some((item) => item.id === id)
  );
};

/** Every Earn read as Earn's own error, which the page presents itself. */
const asCatalog =
  (operation: EarnCatalogOperation) =>
  <A>(result: Result<A>) =>
    mapAsyncResultError(
      result,
      (cause) => new EarnCatalogError({ operation, cause })
    );

/** A read the page has not watched yet reads as loading. */
const pending = <A, E>(
  result: AsyncResult.AsyncResult<A, E> | undefined
): AsyncResult.AsyncResult<A, E> => result ?? AsyncResult.initial(true);

/**
 * A directory's yields enriched with their providers and the live campaign
 * rates at `now`; the same reads enrich to the same list.
 */
const enrichedYields = identityMemo(
  (
    directory: Directory,
    providers: EarnQueryResults["providers"] | undefined,
    campaigns: EarnQueryResults["campaigns"] | undefined,
    now: DateTime.Utc | null
  ) =>
    asCatalog("earn-yield-catalog")(
      AsyncResult.map(
        enrichedYieldDirectory(
          directory,
          // A failed provider list enriches with no provider; a pending one
          // waits for it.
          pending(providers),
          liveCampaignRate(
            now === null ? new Map() : earningCampaigns(pending(campaigns), now)
          )
        ),
        (enriched) => enriched.items
      )
    )
);

/** The wallet's balances by token; the same balances map to the same Map. */
const balancesByToken = memoize(
  (balances: ReadonlyArray<TokenBalance>): ReadonlyMap<string, BigNumber> =>
    new Map(
      balances.map((balance) => [tokenString(balance.token), balance.amount])
    )
);

const walletHoldings = memoize(
  (read: Query.Success<typeof YieldPositions>): WalletHoldings => ({
    positions: toPositionsData(heldIn(read)),
    unseenYieldIds: unseenYieldIds(read),
  })
);

// A funded token offered only for display could outrank the enterable ones.
// Compare only while offers are pending, not on every edit of the amount.
const hasUnlistedFundedToken = identityMemo(
  (
    tokens: ReadonlyArray<CatalogToken>,
    balances: ReadonlyArray<TokenBalance>
  ) => {
    const listed = new Set(tokens.map(({ token }) => tokenString(token)));
    return balances.some(
      ({ token, amount }) =>
        amount.isGreaterThan(0) && !listed.has(tokenString(token))
    );
  }
);

/**
 * The page's query results as Earn's selection observes them: positions and
 * balances as data, yields enriched with their providers and the live
 * campaign rates at `now`, and validator lists with whether they are whole.
 * A read the caller leaves out (the query asking for its own args) loads.
 */
export const earnObserved = ({
  configuration,
  needsOffers,
  now,
  queries,
  scoped,
}: {
  readonly configuration: Pick<WidgetConfig, "validatorsConfig">;
  readonly needsOffers: boolean;
  readonly now: DateTime.Utc | null;
  readonly queries: Partial<EarnQueryResults>;
  /** Whether a wallet scope is connected: without one there is nothing to read. */
  readonly scoped: boolean;
}): EarnObserved => {
  const yields = (directory: Directory | undefined) =>
    enrichedYields(
      pending(directory),
      queries.providers,
      queries.campaigns,
      now
    );
  // Getters: a resolution that stops before a read never touches its
  // query, so the query's own args never read it.
  return {
    get positions() {
      return scoped
        ? asCatalog("positions-data")(
            AsyncResult.map(pending(queries.positions), walletHoldings)
          )
        : AsyncResult.success(makeEmptyHoldings());
    },
    get categoryCatalogs() {
      return (queries.categoryCatalogs ?? []).flatMap(({ args, result }) => {
        const { category } = args;
        if (category === null) return [];
        const offers = queries.categoryOffers?.find(
          (entry) => entry.args.category === category
        );
        return [
          {
            category,
            result: asCatalog("earn-token-catalog")(
              earnTokenCatalog(result, pending(offers?.result), needsOffers)
            ),
            offers: asCatalog("earn-token-catalog")(pending(offers?.result)),
          },
        ];
      });
    },
    get primaryTokenCatalog() {
      return asCatalog("earn-token-catalog")(pending(queries.tokenCatalog));
    },
    get tokenCatalog() {
      const tokens = pending(queries.tokenCatalog);
      const offers = pending(queries.tokenOffers);
      const waitForRanking =
        scoped &&
        AsyncResult.isInitial(offers) &&
        AsyncResult.isSuccess(tokens) &&
        queries.balances !== undefined &&
        AsyncResult.isSuccess(queries.balances) &&
        hasUnlistedFundedToken(tokens.value, queries.balances.value);
      return asCatalog("earn-token-catalog")(
        earnTokenCatalog(tokens, offers, needsOffers || waitForRanking)
      );
    },
    get tokenOffers() {
      return asCatalog("earn-token-catalog")(pending(queries.tokenOffers));
    },
    get balances() {
      return scoped
        ? asCatalog("token-balances-scan")(
            AsyncResult.map(pending(queries.balances), balancesByToken)
          )
        : AsyncResult.success(null);
    },
    get balancePrices() {
      return pending(queries.balancePrices);
    },
    get tokenYields() {
      return yields(queries.tokenYields);
    },
    get previousDirectory() {
      return yields(queries.previousDirectory);
    },
    get reachableYields() {
      return yields(queries.reachableYields);
    },
    get movedTokenYields() {
      return yields(queries.movedTokenYields);
    },
    awaitedYieldIds: (read, yieldIds) => {
      const directory = queries[read];
      return directory?.waiting
        ? (unansweredYieldIds(directory, yieldIds) ?? [])
        : [];
    },
    validators: {
      get preferred() {
        return asCatalog("preferred-validators")(
          pending(queries.preferredValidators)
        );
      },
      get directory() {
        return asCatalog("validators")(
          AsyncResult.map(
            pending(queries.directoryValidators),
            ({ items, more }) => ({ complete: more._tag === "End", items })
          )
        );
      },
      get named() {
        return namedValidators(queries.namedValidators ?? []);
      },
      get requested() {
        return asCatalog("validators")(
          AsyncResult.map(
            pending(queries.requestedValidators),
            ({ items }) => items
          )
        );
      },
    },
    validatorsConfig: configuration.validatorsConfig,
  };
};
