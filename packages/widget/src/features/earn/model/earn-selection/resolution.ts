import type BigNumber from "bignumber.js";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import type { YieldCategory } from "../../../../domain/earn/contract.ts";
import type { EarnValidator } from "../../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../../domain/earn/yield-schema.ts";
import {
  getValidatorPolicyListing,
  isDisplayOnlyYield,
  isYieldValidatorSelectionRequired,
  rankedEligibleValidators,
  type ValidatorPolicyListing,
  type ValidatorsConfig,
} from "../../../../domain/earn/yield.ts";
import { exactZero } from "../../../../domain/finance/exact.ts";
import { isFundedBalance } from "../../../../domain/finance/funded-balance.ts";
import type { Prices } from "../../../../domain/finance/prices.ts";
import type { YieldId } from "../../../../domain/identity/identifiers.ts";
import type { Network } from "../../../../domain/network/network.ts";
import type { PositionsData } from "../../../../domain/portfolio/positions.ts";
import { type Token, tokenString } from "../../../../domain/token/token.ts";
import type {
  ApiRequestError,
  InputValidationError,
  ResponseDecodeError,
} from "../../../../services/api/resource-sources.ts";
import { identityMemo } from "../../../../shared/identity-memo.ts";
import { inPolicyOrder, uniqueValidators } from "../../../yield-entry/index.ts";
import {
  defaultTokenCandidates,
  findInitToken,
  isDefaultTokenChoice,
} from "./token.ts";
import type {
  EarnEntry,
  EarnEntryIntent,
  EarnSelectionView,
  EarnTokenOption,
  SelectionIdentity,
  YieldCatalogRead,
} from "./types.ts";
import { matchesRequestedValidator } from "./validators.ts";
import type {
  CategoryObservation,
  EarnResourceResult,
  EarnViewObservations,
  ValidatorObservation,
} from "./view-inputs.ts";
import { resolveEarnView } from "./view.ts";
import { isReachableDefaultYield } from "./yield.ts";

/** How reading prices fails: their failure only leaves balances unpriced. */
type PricesReadError =
  | ApiRequestError
  | InputValidationError
  | ResponseDecodeError;

/** A token the Earn token catalog lists, with the yields it earns in. */
export type CatalogToken = Readonly<{
  token: Token;
  availableYields: ReadonlyArray<YieldId>;
}>;

/** The validator lists a yield that needs validators reads. */
type ValidatorsRead = Readonly<{
  yieldId: YieldId;
  network: Network;
  /**
   * What the directory adds to the list the Validator Policy names: all its
   * validators, only its preferred ones, or none.
   */
  fromDirectory: ValidatorPolicyListing["fromDirectory"];
  /** The validators the policy names, looked up by address. */
  named: ValidatorPolicyListing["named"];
  /** A requested validator missing from the list, looked up by search. */
  requested: string | null;
}>;

/**
 * What each of Earn's reads returns, as far as it has: the component maps
 * its query results to these, enriched and with the Earn catalog error.
 */
export type EarnObserved = Readonly<{
  positions: EarnResourceResult<PositionsData>;
  categoryCatalogs: ReadonlyArray<
    Readonly<{
      category: YieldCategory;
      result: EarnResourceResult<ReadonlyArray<CatalogToken>>;
    }>
  >;
  /** Enterable tokens before supplemental offers; for directory prefetch only. */
  primaryTokenCatalog?: EarnResourceResult<ReadonlyArray<CatalogToken>>;
  tokenCatalog: EarnResourceResult<ReadonlyArray<CatalogToken>>;
  /** The wallet's balances by token; success null without a wallet. */
  balances: EarnResourceResult<ReadonlyMap<string, BigNumber> | null>;
  /** The prices of the funded balances; success with none needed. */
  balancePrices: AsyncResult.AsyncResult<Prices | null, PricesReadError>;
  tokenYields: EarnResourceResult<ReadonlyArray<EarnYieldWithProvider>>;
  previousDirectory: EarnResourceResult<ReadonlyArray<EarnYieldWithProvider>>;
  reachableYields: EarnResourceResult<ReadonlyArray<EarnYieldWithProvider>>;
  movedTokenYields: EarnResourceResult<ReadonlyArray<EarnYieldWithProvider>>;
  validators: Readonly<{
    preferred: EarnResourceResult<ReadonlyArray<EarnValidator>>;
    /** The directory's first pages and whether it has more. */
    directory: EarnResourceResult<
      Readonly<{ complete: boolean; items: ReadonlyArray<EarnValidator> }>
    >;
    named: EarnResourceResult<
      Readonly<{ complete: boolean; items: ReadonlyArray<EarnValidator> }>
    >;
    requested: EarnResourceResult<ReadonlyArray<EarnValidator>>;
  }>;
  validatorsConfig: ValidatorsConfig;
}>;

/** What Earn reads next, from what it has observed so far. */
export type EarnReads = Readonly<{
  tokenCatalog:
    | Readonly<{ network: Network | null; category: YieldCategory | null }>
    | undefined;
  balancePrices: ReadonlyArray<Token> | undefined;
  tokenYields: YieldCatalogRead | undefined;
  previousDirectory: YieldCatalogRead | undefined;
  reachableYields: YieldCatalogRead | undefined;
  movedTokenYields: YieldCatalogRead | undefined;
  validators: ValidatorsRead | undefined;
}>;

const loading = <A>(): EarnResourceResult<A> => AsyncResult.initial(true);

const toTokenOption = (item: CatalogToken): EarnTokenOption => ({
  ...item,
  amount: null,
  funded: false,
  valueUsd: null,
  source: "default",
});

type RankedTokenOption = {
  readonly index: number;
  readonly option: EarnTokenOption;
};

const rankTokenOption = (
  option: EarnTokenOption,
  index: number,
  prices: Prices | null
): RankedTokenOption => {
  const amount = option.amount;
  const price = amount?.isGreaterThan(0)
    ? (prices?.getByToken(option.token)?.price ?? null)
    : null;
  const priced = price?.isGreaterThan(0) ? price : null;
  return {
    index,
    // The one funded check and USD value Earn ranks, defaults and lists by.
    option: {
      ...option,
      funded: amount !== null && isFundedBalance({ amount, priceUsd: priced }),
      valueUsd: amount && priced ? amount.times(priced) : null,
    },
  };
};

/** Funded and priced first, by value; funded unpriced next; then the rest. */
const tokenRankGroup = ({ option }: RankedTokenOption) => {
  if (!option.funded) return 2;
  return option.valueUsd ? 0 : 1;
};

/**
 * The catalog's tokens with the wallet's balances. Balances the user holds
 * the most of, by USD value, come first; without a price a balance falls back
 * to the unit threshold of the funded-balance rule. The same catalog,
 * balances and prices rank to the same list: typing an amount never ranks
 * the tokens again.
 */
const enrichTokenOptions = identityMemo(
  (
    catalog: ReadonlyArray<CatalogToken>,
    balances: ReadonlyMap<string, BigNumber> | null,
    prices: Prices | null
  ): ReadonlyArray<EarnTokenOption> =>
    catalog
      .map((item, index) => {
        const option = toTokenOption(item);
        return rankTokenOption(
          balances
            ? ({
                ...option,
                amount: balances.get(tokenString(option.token)) ?? exactZero(),
                source: "balance",
              } satisfies EarnTokenOption)
            : option,
          index,
          prices
        );
      })
      .sort((left, right) => {
        const group = tokenRankGroup(left) - tokenRankGroup(right);
        if (group !== 0) return group;
        const leftValue = left.option.valueUsd;
        const rightValue = right.option.valueUsd;
        const value =
          leftValue && rightValue ? (rightValue.comparedTo(leftValue) ?? 0) : 0;
        return value || left.index - right.index;
      })
      .map(({ option }) => option)
);

/** The catalog's tokens the wallet holds some of: the ones to price. */
const positiveBalanceTokens = identityMemo(
  (
    catalog: ReadonlyArray<CatalogToken>,
    balances: ReadonlyMap<string, BigNumber> | null
  ) =>
    balances
      ? catalog
          .filter((option) =>
            balances.get(tokenString(option.token))?.isGreaterThan(0)
          )
          .map((option) => option.token)
      : []
);

/** The balances as Earn reads them: a failed scan with nothing to show reads as none. */
const usableBalances = (observed: EarnObserved) =>
  AsyncResult.isFailure(observed.balances) &&
  Option.isNone(AsyncResult.value(observed.balances))
    ? AsyncResult.success(null)
    : observed.balances;

/** The catalog's tokens the wallet holds some of, to price; none to price. */
const tokenPricing = (observed: EarnObserved) => {
  const loaded = AsyncResult.all({
    balances: usableBalances(observed),
    catalog: observed.tokenCatalog,
  }).pipe(AsyncResult.value, Option.getOrNull);
  const tokenList = loaded
    ? positiveBalanceTokens(loaded.catalog, loaded.balances)
    : [];
  return tokenList.length > 0 ? tokenList : undefined;
};

/**
 * The catalog's tokens with the wallet's balances, ranked. A failed balance
 * scan with nothing to show lists the catalog as without a wallet. The first
 * ranking waits for the balances' prices; a later one keeps the last prices.
 */
const mergeTokenOptions = (
  observed: EarnObserved,
  pricing: ReadonlyArray<Token> | undefined
): EarnResourceResult<ReadonlyArray<EarnTokenOption>> => {
  const merged = AsyncResult.all({
    balances: usableBalances(observed),
    catalog: observed.tokenCatalog,
  });
  if (
    AsyncResult.isSuccess(merged) &&
    pricing !== undefined &&
    AsyncResult.isInitial(observed.balancePrices)
  ) {
    return loading();
  }
  const prices =
    pricing === undefined
      ? null
      : AsyncResult.value(observed.balancePrices).pipe(Option.getOrNull);
  return AsyncResult.map(merged, ({ balances, catalog }) =>
    enrichTokenOptions(catalog, balances, prices)
  );
};

const tokenYieldsRead = (selected: CatalogToken): YieldCatalogRead => ({
  network: selected.token.network,
  token: selected.token.address || selected.token.symbol,
  yieldIds: selected.availableYields,
});

/** Supplemental offers only append display-only IDs. Never retain removals. */
const directoryWhileWidening = (
  previous: SelectionIdentity | null,
  category: YieldCategory | null,
  selected: EarnTokenOption
) => {
  if (
    !previous?.yieldId ||
    !previous.directory ||
    previous.category !== category ||
    previous.tokenKey !== tokenString(selected.token)
  )
    return undefined;
  const before = previous.directory.yieldIds;
  const next = selected.availableYields;
  return next.length > before.length &&
    next.every((id, index) =>
      index < before.length ? id === before[index] : isDisplayOnlyYield(id)
    )
    ? previous.directory
    : undefined;
};

/** Start the directory without settling selection before offers and ranking. */
const initialTokenYieldsRead = (
  entry: EarnEntry,
  intent: EarnEntryIntent,
  observed: EarnObserved
): YieldCatalogRead | undefined => {
  if (
    !entry.walletScope ||
    entry.walletResolution !== "settled" ||
    !entry.initParams?.token ||
    intent.selectedTokenKey !== null ||
    intent.selectedYieldId !== null
  ) {
    return undefined;
  }
  const merged = observed.tokenCatalog;
  const awaitingOffers = AsyncResult.isInitial(merged);
  const catalog = awaitingOffers ? observed.primaryTokenCatalog : merged;
  if (!catalog || !AsyncResult.isSuccess(catalog)) return undefined;
  const initial = findInitToken(entry.initParams, catalog.value, "unranked");
  if (!initial || initial.token.network !== entry.walletScope.network) {
    return undefined;
  }
  // An explicit yield absent from the primary list may still win on another token.
  const { yieldId } = entry.initParams;
  if (awaitingOffers && yieldId && !initial.availableYields.includes(yieldId)) {
    return undefined;
  }
  return tokenYieldsRead(initial);
};

const rankedValidators = (
  read: ValidatorsRead,
  validatorsConfig: ValidatorsConfig,
  validators: ReadonlyArray<EarnValidator>
) =>
  rankedEligibleValidators({
    network: read.network,
    validators: uniqueValidators(validators),
    validatorsConfig,
    yieldId: read.yieldId,
  });

/**
 * The validators a yield lists before a search: when the Validator Policy
 * bounds the list, its named validators (with the API's preferred ones if it
 * keeps them); otherwise the preferred ones, the directory's first pages
 * and the named ones, ranked as one list.
 */
const listedValidators = (
  read: ValidatorsRead,
  observed: EarnObserved
): EarnResourceResult<
  Readonly<{ complete: boolean; items: ReadonlyArray<EarnValidator> }>
> => {
  const { directory, preferred } = observed.validators;
  const named = AsyncResult.map(
    observed.validators.named,
    ({ complete, items }) => ({
      complete,
      items: inPolicyOrder(read.named, items),
    })
  );
  const listed = (() => {
    switch (read.fromDirectory) {
      case "none":
        return named;
      case "preferred":
        return AsyncResult.all({ named, preferred }).pipe(
          AsyncResult.map(({ named, preferred }) => ({
            complete: named.complete,
            items: [...preferred, ...named.items],
          }))
        );
      case "all":
        return AsyncResult.all({ directory, named, preferred }).pipe(
          AsyncResult.map(({ directory, named, preferred }) => ({
            complete: directory.complete,
            // Looked-up validators join after the directory's, keeping its order.
            items: [...preferred, ...directory.items, ...named.items],
          }))
        );
    }
  })();
  return AsyncResult.map(listed, ({ complete, items }) => ({
    complete,
    items: rankedValidators(read, observed.validatorsConfig, items),
  }));
};

const validatorsReadOf = (
  selectedYield: EarnYieldWithProvider,
  intent: EarnEntryIntent,
  validatorsConfig: ValidatorsConfig
): ValidatorsRead | undefined => {
  if (!isYieldValidatorSelectionRequired(selectedYield)) return undefined;
  const network = selectedYield.token.network;
  const listing = getValidatorPolicyListing({ network, validatorsConfig });
  return {
    yieldId: selectedYield.id,
    network,
    fromDirectory: listing.fromDirectory,
    named: listing.named,
    requested:
      intent.selectedValidators === null ? intent.requestedValidator : null,
  };
};

const validatorObservation = (
  read: ValidatorsRead,
  observed: EarnObserved
): ValidatorObservation => {
  const listed = listedValidators(read, observed);
  const value = AsyncResult.value(listed).pipe(Option.getOrNull);
  const options = value?.items ?? [];
  const requestedValidator = read.requested;
  const requested =
    value &&
    requestedValidator &&
    !options.some((validator) =>
      matchesRequestedValidator(validator, requestedValidator)
    )
      ? AsyncResult.map(
          observed.validators.requested,
          (items) =>
            items.find((validator) =>
              matchesRequestedValidator(validator, requestedValidator)
            ) ?? null
        )
      : null;
  return {
    _tag: "enabled",
    complete: value?.complete ?? false,
    options,
    requested,
    result: AsyncResult.map(listed, ({ items }) => items),
    validatorsConfig: observed.validatorsConfig,
  };
};

/**
 * Whether the requested validator still has to be looked up by search: the
 * list has loaded without it.
 */
const requestedLookup = (
  read: ValidatorsRead,
  observed: EarnObserved
): string | null => {
  const requested = read.requested;
  if (requested === null) return null;
  const value = AsyncResult.value(listedValidators(read, observed)).pipe(
    Option.getOrNull
  );
  return value &&
    !value.items.some((validator) =>
      matchesRequestedValidator(validator, requested)
    )
    ? requested
    : null;
};

/**
 * The yields of every default candidate on the selected token's network, when
 * the token picked for the user has no yield they can reach and another
 * candidate might. A yield catalog read is per network, so a candidate on
 * another network (only listed without a wallet) is not considered. Null
 * when not needed; loading while the positions it waits for load.
 */
const reachableDefaultRead = ({
  entry,
  intent,
  observed,
  view,
}: {
  readonly entry: EarnEntry;
  readonly intent: EarnEntryIntent;
  readonly observed: EarnObserved;
  readonly view: EarnSelectionView;
}):
  | Readonly<{ _tag: "none" }>
  | Readonly<{ _tag: "waiting" }>
  | Readonly<{ _tag: "read"; read: YieldCatalogRead }> => {
  const none = { _tag: "none" } as const;
  const token = view.selection.token;
  if (
    !token ||
    !isDefaultTokenChoice(entry, intent) ||
    Option.isNone(AsyncResult.value(observed.tokenYields))
  ) {
    return none;
  }
  const selectedYield = view.selection.yield;
  if (
    selectedYield &&
    isReachableDefaultYield({
      availableAmount: token.amount,
      positions: view.resources.positions.data,
      yieldOption: selectedYield,
    })
  ) {
    return none;
  }
  const network = token.token.network;
  const candidates = defaultTokenCandidates(
    entry,
    view.resources.tokenOptions.items
  ).filter((option) => option.token.network === network);
  const selectedKey = tokenString(token.token);
  if (!candidates.some((option) => tokenString(option.token) !== selectedKey)) {
    return none;
  }
  // A holder's minimum can differ, so the move waits for the positions.
  if (
    Option.isNone(AsyncResult.value(observed.positions)) &&
    !AsyncResult.isFailure(observed.positions)
  ) {
    return { _tag: "waiting" };
  }
  return {
    _tag: "read",
    read: {
      network,
      token: null,
      yieldIds: candidates.flatMap((option) => option.availableYields),
    },
  };
};

/** Nothing to read, such as while the wallet is resolved. */
export const noEarnReads: EarnReads = {
  tokenCatalog: undefined,
  balancePrices: undefined,
  tokenYields: undefined,
  previousDirectory: undefined,
  reachableYields: undefined,
  movedTokenYields: undefined,
  validators: undefined,
};

const bindValidatorsKey = (
  view: EarnSelectionView,
  read: ValidatorsRead | undefined
): EarnSelectionView =>
  view.resources.validators.enabled && read
    ? view
    : {
        ...view,
        resources: {
          ...view.resources,
          validators: { ...view.resources.validators, key: null },
        },
      };

/**
 * How far a resolution goes: a read's args come from the stages before the
 * read, and a resolution that stops there never touches the read itself.
 */
export type EarnStage =
  | "category"
  | "tokens"
  | "token"
  | "catalog"
  | "moved"
  | "yield"
  | "listed"
  | "all";

const stageOrder: Readonly<Record<EarnStage, number>> = {
  category: 0,
  tokens: 1,
  token: 2,
  catalog: 3,
  moved: 4,
  yield: 5,
  listed: 6,
  all: 7,
};

/**
 * Earn's selection from what it has read, stage by stage as the old
 * resource observations did: the category, then the tokens, then the
 * token's yields (moving to a reachable default on another token when the
 * one picked for the user has none), then the yield's validators. Returns
 * what to read next with it, so each read's args come from the stages
 * before it. `through` stops after a stage, for the args of the read after
 * it: what a stage observes is read only once it is reached.
 */
export const resolveEarnSelection = ({
  entry,
  intent,
  observed,
  previous,
  through = "all",
}: {
  readonly entry: EarnEntry;
  readonly intent: EarnEntryIntent;
  readonly observed: EarnObserved;
  readonly previous: SelectionIdentity | null;
  readonly through?: EarnStage;
}): Readonly<{ view: EarnSelectionView; reads: EarnReads }> => {
  const stops = (stage: EarnStage) => stageOrder[through] <= stageOrder[stage];
  const network = entry.walletScope?.network ?? null;
  const category: CategoryObservation = entry.categoryGrouping
    ? {
        _tag: "enabled",
        catalogs: observed.categoryCatalogs.map(({ category, result }) => ({
          category,
          result: AsyncResult.map(result, (items) => items.map(toTokenOption)),
        })),
      }
    : { _tag: "disabled" };
  const observations = (
    values: Partial<EarnViewObservations>
  ): EarnViewObservations => ({
    category,
    initial: { network, positions: observed.positions },
    reachableDefaultYields: null,
    tokenOptions: loading(),
    validators: { _tag: "disabled" },
    yieldCatalog: loading(),
    ...values,
  });
  const resolve = (values: Partial<EarnViewObservations>) =>
    resolveEarnView({
      entry,
      intent,
      observations: observations(values),
      previous,
    });
  const categoryView = resolve({});
  if (
    categoryView.blockingFailure ||
    categoryView.loading.categories ||
    (entry.categoryGrouping && !categoryView.selection.category)
  ) {
    return {
      view: bindValidatorsKey(categoryView, undefined),
      reads: noEarnReads,
    };
  }

  const categoryReads: EarnReads = {
    ...noEarnReads,
    tokenCatalog: { network, category: categoryView.selection.category },
  };
  if (stops("category")) return { view: categoryView, reads: categoryReads };

  const tokenReads: EarnReads = {
    ...categoryReads,
    balancePrices: tokenPricing(observed),
  };
  if (stops("tokens")) return { view: categoryView, reads: tokenReads };

  const tokenOptions = mergeTokenOptions(observed, tokenReads.balancePrices);
  const tokenView = resolve({ tokenOptions });
  if (!tokenView.selection.token) {
    const tokenYields = tokenView.loading.tokens
      ? initialTokenYieldsRead(entry, intent, observed)
      : undefined;
    return {
      view: bindValidatorsKey(tokenView, undefined),
      reads: tokenYields ? { ...tokenReads, tokenYields } : tokenReads,
    };
  }
  const tokenYields = tokenYieldsRead(tokenView.selection.token);
  const previousDirectory = directoryWhileWidening(
    previous,
    tokenView.selection.category,
    tokenView.selection.token
  );
  const selectedTokenReads: EarnReads = {
    ...tokenReads,
    tokenYields,
    previousDirectory,
  };
  if (stops("token")) return { view: tokenView, reads: selectedTokenReads };

  const directory = observed.tokenYields;
  const catalog =
    previousDirectory && Option.isNone(AsyncResult.value(directory))
      ? observed.previousDirectory
      : directory;
  const catalogView = resolve({ tokenOptions, yieldCatalog: catalog });
  const reachable = reachableDefaultRead({
    entry,
    intent,
    observed,
    view: catalogView,
  });
  const catalogReads: EarnReads = {
    ...selectedTokenReads,
    reachableYields: reachable._tag === "read" ? reachable.read : undefined,
  };
  if (stops("catalog")) return { view: catalogView, reads: catalogReads };

  const reachableDefaultYields = (() => {
    switch (reachable._tag) {
      case "none":
        return null;
      case "waiting":
        return loading<ReadonlyArray<EarnYieldWithProvider>>();
      case "read":
        return observed.reachableYields;
    }
  })();
  // A reachable default on another token moves the selection there, so its
  // catalog is read again for the token it lands on; none without a token.
  const movedView =
    reachableDefaultYields === null
      ? null
      : resolve({ reachableDefaultYields, tokenOptions });
  const movedRead =
    movedView?.selection.token && tokenYieldsRead(movedView.selection.token);
  const sameToken =
    movedRead !== null &&
    movedRead !== undefined &&
    movedRead.token === tokenYields.token &&
    movedRead.network === tokenYields.network;
  const movedReads: EarnReads = {
    ...catalogReads,
    movedTokenYields: movedRead && !sameToken ? movedRead : undefined,
  };
  if (stops("moved")) {
    return { view: movedView ?? catalogView, reads: movedReads };
  }

  const yieldCatalog = (() => {
    if (movedView === null) return catalog;
    if (!movedRead) return null;
    return sameToken ? catalog : observed.movedTokenYields;
  })();
  const yieldView = (() => {
    if (movedView === null) return catalogView;
    if (!yieldCatalog) return movedView;
    return resolve({ reachableDefaultYields, tokenOptions, yieldCatalog });
  })();
  if (!yieldCatalog || !yieldView.selection.yield) {
    return { view: bindValidatorsKey(yieldView, undefined), reads: movedReads };
  }
  const read = validatorsReadOf(
    yieldView.selection.yield,
    intent,
    observed.validatorsConfig
  );
  const yieldReads: EarnReads = { ...movedReads, validators: read };
  if (stops("yield")) return { view: yieldView, reads: yieldReads };

  const listedReads: EarnReads = {
    ...yieldReads,
    validators: read && { ...read, requested: requestedLookup(read, observed) },
  };
  if (stops("listed")) return { view: yieldView, reads: listedReads };

  const view = resolve({
    reachableDefaultYields,
    tokenOptions,
    validators: read
      ? validatorObservation(read, observed)
      : { _tag: "disabled" },
    yieldCatalog,
  });
  return { view: bindValidatorsKey(view, read), reads: listedReads };
};
