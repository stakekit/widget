import type BigNumber from "bignumber.js";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import type { YieldCategory } from "../../../../domain/earn/contract.ts";
import type { EarnValidator } from "../../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../../domain/earn/yield-schema.ts";
import {
  filterValidators,
  isDisplayOnlyYield,
  isYieldValidatorSelectionRequired,
  type ValidatorsConfig,
} from "../../../../domain/earn/yield.ts";
import { exactZero } from "../../../../domain/finance/exact.ts";
import { isFundedBalance } from "../../../../domain/finance/funded-balance.ts";
import type { Prices } from "../../../../domain/finance/prices.ts";
import type { YieldId } from "../../../../domain/identity/identifiers.ts";
import type { PositionsData } from "../../../../domain/portfolio/positions.ts";
import { type Token, tokenString } from "../../../../domain/token/token.ts";
import type {
  ApiRequestError,
  InputValidationError,
  ResponseDecodeError,
} from "../../../../services/api/resource-sources.ts";
import { identityMemo } from "../../../../shared/identity-memo.ts";
import {
  listedValidators,
  validatorListing,
  type ValidatorListing,
} from "../../../validator-selection/index.ts";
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
const tokenPricing = (observed: EarnObserved) => {
  const { balances } = observed;
  const merged = AsyncResult.all({
    balances:
      AsyncResult.isFailure(balances) &&
      Option.isNone(AsyncResult.value(balances))
        ? AsyncResult.success(null)
        : balances,
    catalog: observed.tokenCatalog,
  });
  const loaded = AsyncResult.value(merged).pipe(Option.getOrNull);
  const tokens =
    loaded && positiveBalanceTokens(loaded.catalog, loaded.balances);
  const tokenList = tokens?.length ? tokens : undefined;
  return {
    tokenList,
    // Wait for the first ranking's prices; later rankings keep the last prices.
    get options(): EarnResourceResult<ReadonlyArray<EarnTokenOption>> {
      if (
        AsyncResult.isSuccess(merged) &&
        tokenList !== undefined &&
        AsyncResult.isInitial(observed.balancePrices)
      ) {
        return loading();
      }
      const prices =
        tokenList === undefined
          ? null
          : AsyncResult.value(observed.balancePrices).pipe(Option.getOrNull);
      return AsyncResult.map(merged, ({ balances, catalog }) =>
        enrichTokenOptions(catalog, balances, prices)
      );
    },
  };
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

/** List once, before deciding whether the requested validator needs its own query. */
const validatorList = (
  read: ValidatorListing,
  observed: EarnObserved,
  intent: EarnEntryIntent
) => {
  const listed = listedValidators(
    read,
    observed.validatorsConfig,
    observed.validators
  );
  const value = AsyncResult.value(listed).pipe(Option.getOrNull);
  const options = value?.items ?? [];
  const requested =
    intent.selectedValidators === null ? intent.requestedValidator : null;
  const lookup =
    value &&
    requested !== null &&
    !options.some((validator) =>
      matchesRequestedValidator(validator, requested)
    )
      ? requested
      : null;
  return {
    lookup,
    get observation(): ValidatorObservation {
      return {
        _tag: "enabled",
        complete: value?.complete ?? false,
        options,
        requested: lookup
          ? AsyncResult.map(
              observed.validators.requested,
              (items) =>
                filterValidators({
                  network: read.network,
                  validators: items,
                  validatorsConfig: observed.validatorsConfig,
                  yieldId: read.yieldId,
                }).find((validator) =>
                  matchesRequestedValidator(validator, lookup)
                ) ?? null
            )
          : null,
        result: AsyncResult.map(listed, ({ items }) => items),
        validatorsConfig: observed.validatorsConfig,
      };
    },
  };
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
  directory,
  positions,
  view,
}: {
  readonly entry: EarnEntry;
  readonly intent: EarnEntryIntent;
  readonly directory: EarnObserved["tokenYields"];
  readonly positions: EarnObserved["positions"];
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
    Option.isNone(AsyncResult.value(directory))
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
    Option.isNone(AsyncResult.value(positions)) &&
    !AsyncResult.isFailure(positions)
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

/** Each step computes only its prerequisites, once per query context. */
const lazy = <A extends object | null>(evaluate: () => A) => {
  let value: A | undefined;
  return () => {
    if (value === undefined) value = evaluate();
    return value;
  };
};

const bindValidatorsKey = (
  view: EarnSelectionView,
  read: ValidatorListing | undefined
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
 * A query asks for its own arguments, never its own result. The dependencies
 * below run from category to validator lookup; the page alone needs the final
 * view. A stopped selection still exposes any reads it already requested.
 */
export const evaluateSelection = ({
  entry,
  intent,
  observed,
  previous,
}: {
  readonly entry: EarnEntry;
  readonly intent: EarnEntryIntent;
  readonly observed: EarnObserved;
  readonly previous: SelectionIdentity | null;
}) => {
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
  const initial = { network, positions: observed.positions };
  const observations = (
    values: Partial<EarnViewObservations>
  ): EarnViewObservations => ({
    category,
    initial,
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
  const tokenCatalog =
    categoryView.blockingFailure ||
    categoryView.loading.categories ||
    (entry.categoryGrouping && !categoryView.selection.category)
      ? undefined
      : { network, category: categoryView.selection.category };

  const pricing = lazy(() => (tokenCatalog ? tokenPricing(observed) : null));
  const token = lazy(() => {
    const prices = pricing();
    if (!prices) return null;
    const tokenOptions = prices.options;
    const view = resolve({ tokenOptions });
    const selected = view.selection.token;
    const prefetch =
      !selected && view.loading.tokens
        ? initialTokenYieldsRead(entry, intent, observed)
        : undefined;
    return {
      view,
      tokenOptions,
      directory: selected ? tokenYieldsRead(selected) : prefetch,
      previousDirectory: selected
        ? directoryWhileWidening(previous, view.selection.category, selected)
        : undefined,
    };
  });
  const catalog = lazy(() => {
    const selected = token();
    if (!selected?.view.selection.token || !selected.directory) return null;
    const directory = observed.tokenYields;
    const yieldCatalog =
      selected.previousDirectory && Option.isNone(AsyncResult.value(directory))
        ? observed.previousDirectory
        : directory;
    const { tokenOptions } = selected;
    const view = resolve({ tokenOptions, yieldCatalog });
    const reachable = reachableDefaultRead({
      entry,
      intent,
      directory,
      positions: initial.positions,
      view,
    });
    return {
      view,
      tokenOptions,
      yieldCatalog,
      reachable,
      directory: selected.directory,
    };
  });
  // A reachable default on another token needs that token's own directory.
  const destination = lazy(() => {
    const source = catalog();
    if (!source) return null;
    const { reachable, tokenOptions, directory } = source;
    if (reachable._tag === "none")
      return {
        view: source.view,
        reachableDefaultYields: null,
        moved: undefined,
      };
    const reachableDefaultYields =
      reachable._tag === "read"
        ? observed.reachableYields
        : loading<ReadonlyArray<EarnYieldWithProvider>>();
    const view = resolve({ reachableDefaultYields, tokenOptions });
    const read = view.selection.token && tokenYieldsRead(view.selection.token);
    const moved =
      read &&
      (read.token !== directory.token || read.network !== directory.network)
        ? read
        : undefined;
    return { view, reachableDefaultYields, moved };
  });
  const opportunity = lazy(() => {
    const source = catalog();
    const target = destination();
    if (!source || !target) return null;
    const { tokenOptions } = source;
    const { reachableDefaultYields, moved } = target;
    if (reachableDefaultYields && !target.view.selection.token) return null;
    const yieldCatalog = moved
      ? observed.movedTokenYields
      : source.yieldCatalog;
    const inputs = { reachableDefaultYields, tokenOptions, yieldCatalog };
    const view = reachableDefaultYields ? resolve(inputs) : source.view;
    const selected = view.selection.yield;
    const validators =
      selected && isYieldValidatorSelectionRequired(selected)
        ? validatorListing(selected, observed.validatorsConfig)
        : undefined;
    return { view, inputs, validators };
  });
  const listed = lazy(() => {
    const read = opportunity()?.validators;
    return read ? validatorList(read, observed, intent) : null;
  });
  const finalView = lazy(() => {
    const selected = opportunity();
    if (!selected)
      return bindValidatorsKey(
        destination()?.view ?? token()?.view ?? categoryView,
        undefined
      );
    const list = listed();
    const view = list
      ? resolve({ ...selected.inputs, validators: list.observation })
      : selected.view;
    return bindValidatorsKey(view, selected.validators);
  });
  return {
    categoryView,
    tokenCatalog,
    get balancePrices() {
      return pricing()?.tokenList;
    },
    get tokenYields() {
      return token()?.directory;
    },
    get previousDirectory() {
      return token()?.previousDirectory;
    },
    get reachableYields() {
      const reachable = catalog()?.reachable;
      return reachable?._tag === "read" ? reachable.read : undefined;
    },
    get movedTokenYields() {
      return destination()?.moved;
    },
    get validators() {
      return opportunity()?.validators;
    },
    get requestedValidator() {
      return intent.selectedValidators === null &&
        intent.requestedValidator !== null
        ? listed()?.lookup
        : null;
    },
    get view() {
      return finalView();
    },
  };
};
