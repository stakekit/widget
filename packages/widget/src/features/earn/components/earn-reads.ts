import type BigNumber from "bignumber.js";
import { type DateTime, Option } from "effect";
import { memoize } from "effect/Function";
import { AsyncResult } from "effect/reactivity";

import type { ActionSimulation } from "../../../domain/earn/action-models.ts";
import type { YieldCampaign } from "../../../domain/earn/campaign.ts";
import type { YieldCategory } from "../../../domain/earn/contract.ts";
import type { EarnPositionsResponse } from "../../../domain/earn/responses.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { TokenBalance } from "../../../domain/finance/models.ts";
import type { Prices } from "../../../domain/finance/prices.ts";
import { toPositionsData } from "../../../domain/portfolio/positions.ts";
import { tokenString } from "../../../domain/token/token.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwnerKey,
} from "../../../domain/wallet/wallet-scope.ts";
import type {
  ApiInputReadError,
  ApiReadError,
} from "../../../queries/conventions.ts";
import {
  EarnTokenCatalog,
  earnTokenCatalog,
  EarnTokenOffers,
} from "../../../queries/earn-token-catalog/earn-token-catalog.ts";
import {
  earningCampaigns,
  liveCampaignRate,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import { enrichedYieldDirectory } from "../../../queries/yield-directory/yield-directory.ts";
import type { ProvidersById } from "../../../queries/yield-provider/yield-provider.ts";
import type { InitParams } from "../../../services/config/init-params.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import { mapAsyncResultError } from "../../../shared/effect/async-result.ts";
import { identityMemo } from "../../../shared/identity-memo.ts";
import type { WalletShare } from "../../wallet/index.ts";
import type { EarnEntryWallet } from "../model/earn-page.ts";
import type { EarnEntryState } from "../model/earn-selection/entry-state.ts";
import {
  type CatalogToken,
  type EarnObserved,
  type EarnReads,
  type EarnStage,
  noEarnReads,
  resolveEarnSelection,
} from "../model/earn-selection/resolution.ts";
import {
  EarnCatalogError,
  type EarnCatalogOperation,
  type EarnEntry,
  type EarnSelectionView,
} from "../model/earn-selection/types.ts";
import {
  makeEmptyPositionsData,
  makeResolvingWalletView,
} from "../model/earn-selection/view-model.ts";
import { earnEntryWallet, reconcileEarnEntry } from "../model/entry-owner.ts";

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

const categoryCatalogArgs = ({
  reads,
}: {
  readonly reads: {
    readonly instance: { readonly configuration: WidgetConfig };
    readonly wallet: WalletShare;
  };
}) => {
  const { configuration } = reads.instance;
  const network = reads.wallet.connection.network;
  return configuration.earnCategoryGrouping
    ? configuration.yieldCategoryOrder.map((category) => ({
        network,
        category,
      }))
    : [];
};

/** Both the dashboard tabs and Earn resolve the same category catalogs. */
export const categoryCatalogQueries = <Message>(onChange: () => Message) => ({
  categoryCatalogs: {
    queryMany: EarnTokenCatalog,
    args: categoryCatalogArgs,
    onChange,
  },
  categoryOffers: {
    queryMany: EarnTokenOffers,
    args: categoryCatalogArgs,
    onChange,
  },
});

/** What one of the validator directory's lists holds, as the page reads it. */
type ValidatorPages = Readonly<{
  items: ReadonlyArray<EarnValidator>;
  more: Readonly<{ _tag: string }>;
}>;

/** The query results the Earn page resolves its selection from. */
export type EarnQueryResults = Readonly<{
  positions: Result<typeof EarnPositionsResponse.Type>;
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
  reachableYields: Directory;
  movedTokenYields: Directory;
  preferredValidators: Result<ReadonlyArray<EarnValidator>>;
  directoryValidators: Result<ValidatorPages>;
  namedValidators: ReadonlyArray<
    Readonly<{ result: Result<ReadonlyArray<EarnValidator>> }>
  >;
  requestedValidators: Result<ValidatorPages>;
  /** The validator sheet's search matches, page by page. */
  searchedValidators: Result<ValidatorPages>;
  /** The prices of the selected yield's tokens. */
  entryPrices: Result<Prices>;
  /** The estimates of the entry's network fee and of the gas Max leaves. */
  feeSimulation: Result<ActionSimulation>;
  reserveSimulation: Result<ActionSimulation>;
}>;

type Directory = Parameters<typeof enrichedYieldDirectory>[0];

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

const positionsData = memoize((positions: typeof EarnPositionsResponse.Type) =>
  toPositionsData(positions.items)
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
const earnObserved = ({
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
            AsyncResult.map(pending(queries.positions), positionsData)
          )
        : AsyncResult.success(makeEmptyPositionsData());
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
    get reachableYields() {
      return yields(queries.reachableYields);
    },
    get movedTokenYields() {
      return yields(queries.movedTokenYields);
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

/**
 * The validators a Validator Policy names, from their lookups by address
 * in the lookups' order: loading while a lookup loads; a failed lookup
 * leaves its validators out and the list incomplete.
 */
const namedValidators = (
  lookups: ReadonlyArray<
    Readonly<{ result: Result<ReadonlyArray<EarnValidator>> }>
  >
): EarnObserved["validators"]["named"] => {
  if (lookups.some(({ result }) => AsyncResult.isInitial(result))) {
    return AsyncResult.initial(true);
  }
  const found = lookups.flatMap(({ result }) =>
    Option.getOrElse(
      AsyncResult.value(result),
      (): ReadonlyArray<EarnValidator> => []
    )
  );
  return AsyncResult.success({
    complete: lookups.every(({ result }) => AsyncResult.isSuccess(result)),
    items: found,
  });
};

/** A resolved selection kept for the next, for its Wallet Scope Owner. */
export type SettledSelection = Readonly<{
  owner: WalletScopeOwnerKey | null;
  view: EarnSelectionView;
}>;

/** What the page resolves with besides its query results. */
export type EarnResolutionInput = Readonly<{
  configuration: WidgetConfig;
  initParams: InitParams;
  wallet: WalletShare;
  /** The entry owner's state, null until it first followed the wallet. */
  state: EarnEntryState | null;
  /** The selection last resolved, and the Wallet Scope Owner it was for. */
  previous: SettledSelection | null;
  now: DateTime.Utc | null;
}>;

/**
 * Earn's entry state as the page reads it: the owner's, or, before the
 * owner first followed the wallet, the state it starts from.
 */
export const earnEntryStateOf = ({
  configuration,
  initParams,
  state,
  wallet,
}: Pick<
  EarnResolutionInput,
  "configuration" | "initParams" | "wallet" | "state"
>) =>
  state ??
  reconcileEarnEntry(null, wallet, {
    categoryGrouping: configuration.earnCategoryGrouping,
    initParams,
  });

/** Yields listed flat follow no provider ranking. */
const noYieldProviderOrder = {};

/** What Earn's selection takes from the configuration and the wallet. */
const earnEntryOf = (
  configuration: WidgetConfig,
  wallet: WalletShare,
  state: EarnEntryState
): EarnEntry => {
  const categoryGrouping = configuration.earnCategoryGrouping;
  return {
    ...earnEntryWallet(wallet),
    categoryGrouping,
    categoryOrder: configuration.yieldCategoryOrder,
    initParams: state.initParams,
    preferredTokenYieldsPerNetwork:
      configuration.preferredTokenYieldsPerNetwork ?? null,
    yieldProviderOrder: categoryGrouping
      ? configuration.yieldProviderOrder
      : noYieldProviderOrder,
  };
};

/** The wallet as the entry's call to action and estimates read it. */
export const earnEntryWalletOf = ({
  ready,
  connection,
}: WalletShare): EarnEntryWallet => ({
  ready,
  connected: connection.status === "connected",
  connecting: connection.status === "connecting",
  isLedgerLive: connection.isLedgerLive,
  isLedgerLiveAccountPlaceholder: connection.isLedgerLiveAccountPlaceholder,
  address: connection.address,
  additionalAddresses: connection.additionalAddresses,
});

/** Earn's selection resolved from the page's query results. */
export const resolveEarnFromQueries = (
  input: EarnResolutionInput & {
    readonly queries: Partial<EarnQueryResults>;
    readonly through?: EarnStage;
  }
): Readonly<{ view: EarnSelectionView; reads: EarnReads }> => {
  const state = earnEntryStateOf(input);
  const entry = earnEntryOf(input.configuration, input.wallet, state);
  // A selection settled for another Wallet Scope Owner keeps nothing.
  const previous =
    input.previous &&
    (input.previous.owner === null || state.owner === null
      ? input.previous.owner === state.owner
      : sameWalletScopeOwner(input.previous.owner, state.owner))
      ? input.previous.view
      : null;
  if (entry.walletResolution === "pending") {
    return {
      view: makeResolvingWalletView({
        intent: state.intent,
        previous: Option.fromNullishOr(previous),
      }),
      reads: noEarnReads,
    };
  }
  const preferred = entry.walletScope
    ? entry.preferredTokenYieldsPerNetwork?.[entry.walletScope.network]
    : entry.preferredTokenYieldsPerNetwork;
  return resolveEarnSelection({
    entry,
    intent: state.intent,
    observed: earnObserved({
      configuration: input.configuration,
      // A provisional default would become the previous selection and
      // outrank a host preference when the display-only tokens arrive.
      needsOffers: state.intent.seededSelection || !!preferred,
      now: input.now,
      queries: input.queries,
      scoped: entry.walletScope !== null,
    }),
    previous,
    through: input.through ?? "all",
  });
};
