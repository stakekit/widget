import type BigNumber from "bignumber.js";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import type { YieldCategory } from "../../../../domain/earn/contract.ts";
import {
  policyFor,
  type ValidatorPolicy,
  type ValidatorsConfig,
} from "../../../../domain/earn/validator-policy.ts";
import type { EarnValidator } from "../../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../../domain/earn/yield-schema.ts";
import {
  isDisplayOnlyYield,
  isYieldValidatorSelectionRequired,
} from "../../../../domain/earn/yield.ts";
import { exactZero } from "../../../../domain/finance/exact.ts";
import { isFundedBalance } from "../../../../domain/finance/funded-balance.ts";
import type { Prices } from "../../../../domain/finance/prices.ts";
import type { YieldId } from "../../../../domain/identity/identifiers.ts";
import { type Token, tokenString } from "../../../../domain/token/token.ts";
import type {
  ApiRequestError,
  InputValidationError,
  ResponseDecodeError,
} from "../../../../services/api/resource-sources.ts";
import type { InitParams } from "../../../../services/config/init-params.ts";
import { identityMemo } from "../../../../shared/identity-memo.ts";
import { listedValidators } from "../../../validator-selection/index.ts";
import {
  defaultTokenCandidates,
  findInitToken,
  isDefaultTokenChoice,
  isDirectoryOf,
  tokenYieldsRead,
} from "./token.ts";
import {
  type EarnChoice,
  type EarnEntered,
  type EarnEntry,
  type EarnEntryValues,
  type EarnSelectionView,
  type EarnTokenOption,
  type WalletHoldings,
  nothingChosen,
  type YieldCatalogRead,
} from "./types.ts";
import { matchesRequestedValidator } from "./validators.ts";
import {
  type CategoryObservation,
  choiceListing,
  type EarnResourceResult,
  type EarnViewObservations,
  type ValidatorObservation,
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
  positions: EarnResourceResult<WalletHoldings>;
  categoryCatalogs: ReadonlyArray<
    Readonly<{
      category: YieldCategory;
      result: EarnResourceResult<ReadonlyArray<CatalogToken>>;
      offers: EarnResourceResult<unknown>;
    }>
  >;
  /** Enterable tokens before supplemental offers; for directory prefetch only. */
  primaryTokenCatalog?: EarnResourceResult<ReadonlyArray<CatalogToken>>;
  tokenCatalog: EarnResourceResult<ReadonlyArray<CatalogToken>>;
  /** The supplemental read `tokenCatalog` takes its display-only yields from. */
  tokenOffers: EarnResourceResult<unknown>;
  /** The wallet's balances by token; success null without a wallet. */
  balances: EarnResourceResult<ReadonlyMap<string, BigNumber> | null>;
  /** The prices of the funded balances; success with none needed. */
  balancePrices: AsyncResult.AsyncResult<Prices | null, PricesReadError>;
  tokenYields: EarnResourceResult<ReadonlyArray<EarnYieldWithProvider>>;
  previousDirectory: EarnResourceResult<ReadonlyArray<EarnYieldWithProvider>>;
  reachableYields: EarnResourceResult<ReadonlyArray<EarnYieldWithProvider>>;
  movedTokenYields: EarnResourceResult<ReadonlyArray<EarnYieldWithProvider>>;
  /**
   * The yields among `yieldIds` a token's list says nothing about yet: until
   * its own loads, it shows the last token's.
   */
  awaitedYieldIds: (
    read: "tokenYields" | "movedTokenYields",
    yieldIds: ReadonlyArray<YieldId>
  ) => ReadonlyArray<YieldId>;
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

/** Whether the wallet holds some of the token whose directory is on screen. */
const holdsShownToken = (
  {
    balances,
    catalog,
  }: Readonly<{
    balances: ReadonlyMap<string, BigNumber> | null;
    catalog: ReadonlyArray<CatalogToken>;
  }>,
  shownDirectory: YieldCatalogRead | null
) =>
  shownDirectory !== null &&
  catalog.some(
    (listed) =>
      isDirectoryOf(shownDirectory, listed) &&
      balances?.get(tokenString(listed.token))?.isGreaterThan(0)
  );

/** The balances as Earn reads them: a failed scan with nothing to show reads as none. */
const tokenPricing = (
  observed: EarnObserved,
  shownDirectory: YieldCatalogRead | null
) => {
  const { balances } = observed;
  const merged = AsyncResult.all({
    balances:
      AsyncResult.isFailure(balances) &&
      Option.isNone(AsyncResult.value(balances))
        ? AsyncResult.success(null, { waiting: balances.waiting })
        : balances,
    catalog: observed.tokenCatalog,
  });
  const loaded = AsyncResult.value(merged).pipe(Option.getOrNull);
  const loadedCatalog = AsyncResult.value(observed.tokenCatalog).pipe(
    Option.getOrNull
  );
  const tokens =
    loaded && positiveBalanceTokens(loaded.catalog, loaded.balances);
  const tokenList = tokens?.length ? tokens : undefined;
  return {
    tokenList,
    // Wait for the prices that pick a token. One on screen that the wallet
    // still holds stays while the balances rank anew, unpriced meanwhile.
    get options(): EarnResourceResult<ReadonlyArray<EarnTokenOption>> {
      // Nothing to rank: the balances' next scan leaves it empty.
      if (loadedCatalog?.length === 0) {
        return AsyncResult.map(observed.tokenCatalog, () => []);
      }
      if (
        AsyncResult.isSuccess(merged) &&
        tokenList !== undefined &&
        AsyncResult.isInitial(observed.balancePrices) &&
        !holdsShownToken(merged.value, shownDirectory)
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

/** Supplemental offers only append display-only IDs. Never retain removals. */
const directoryWhileWidening = (
  shown: YieldCatalogRead | null,
  next: YieldCatalogRead
) => {
  if (!shown || shown.network !== next.network || shown.token !== next.token) {
    return undefined;
  }
  const before = shown.yieldIds;
  return next.yieldIds.length > before.length &&
    next.yieldIds.every((id, index) =>
      index < before.length ? id === before[index] : isDisplayOnlyYield(id)
    )
    ? shown
    : undefined;
};

/**
 * Where a token catalog stands on the chosen token and yield. Only offers list
 * display-only yields, so a missing one stays unknown until they settle.
 */
const catalogChoice = (
  chosen: EarnChoice | null,
  catalog: EarnResourceResult<ReadonlyArray<CatalogToken>>,
  offers: EarnResourceResult<unknown>
) => {
  if (!chosen?.tokenKey) return null;
  const { tokenKey, yieldId } = chosen;
  const listed = Option.getOrElse(
    AsyncResult.value(catalog),
    (): ReadonlyArray<CatalogToken> => []
  ).some(
    ({ token, availableYields }) =>
      tokenString(token) === tokenKey &&
      (yieldId === null || availableYields.includes(yieldId))
  );
  return choiceListing(
    listed,
    yieldId === null || isDisplayOnlyYield(yieldId)
      ? [catalog, offers]
      : [catalog]
  );
};

type SettlingCatalog = Readonly<{
  result: EarnResourceResult<ReadonlyArray<CatalogToken>>;
  offers: EarnResourceResult<unknown>;
}>;

/** A link's validator belongs to the yield it names, so it goes with it. */
const withoutSeededYield = (seed: InitParams): InitParams | null =>
  seed.token ? { ...seed, yieldId: null, validator: null } : null;

/**
 * What the settled catalogs offer of the token and yield the seed names. A
 * loading or failed one leaves the seed whole.
 */
const offeredSeed = (
  seed: InitParams | null,
  catalogs: ReadonlyArray<SettlingCatalog>
): InitParams | null => {
  if (!seed?.token && !seed?.yieldId) return seed;
  const tokens = catalogs.flatMap(({ result }) =>
    Option.getOrElse(
      AsyncResult.value(result),
      (): ReadonlyArray<CatalogToken> => []
    )
  );
  const left = (named: InitParams) =>
    choiceListing(
      !!findInitToken(named, tokens, "ranked"),
      catalogs.flatMap(({ result, offers }) =>
        !named.yieldId || isDisplayOnlyYield(named.yieldId)
          ? [result, offers]
          : [result]
      )
    ) === "left";
  const offered =
    seed.yieldId && left({ ...seed, token: null })
      ? withoutSeededYield(seed)
      : seed;
  return offered && !offered.yieldId && left(offered) ? null : offered;
};

/** Start the directory without settling selection before offers and ranking. */
const initialTokenYieldsRead = (
  entry: EarnEntry,
  observed: EarnObserved
): YieldCatalogRead | undefined => {
  if (
    !entry.walletScope ||
    entry.walletResolution !== "settled" ||
    !entry.initParams?.token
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
  policy: ValidatorPolicy,
  observed: EarnObserved,
  entered: EarnEntered
) => {
  const listed = listedValidators(policy, observed.validators);
  const value = AsyncResult.value(listed).pipe(Option.getOrNull);
  const options = value?.items ?? [];
  const requested =
    entered.selectedValidators === null ? entered.requestedValidator : null;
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
        // The API's are read to the last page; the host's are looked up.
        preferredComplete:
          AsyncResult.isSuccess(observed.validators.preferred) &&
          AsyncResult.isSuccess(observed.validators.named) &&
          observed.validators.named.value.complete,
        options,
        requested: lookup
          ? AsyncResult.map(
              observed.validators.requested,
              (items) =>
                policy
                  .eligible(items, "preferredFirst")
                  .find((validator) =>
                    matchesRequestedValidator(validator, lookup)
                  ) ?? null
            )
          : null,
        result: AsyncResult.map(listed, ({ items }) => items),
        policy,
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
  chosen,
  entry,
  directory,
  positions,
  view,
}: {
  readonly chosen: EarnChoice | null;
  readonly entry: EarnEntry;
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
    !isDefaultTokenChoice(entry, chosen, view.resources.tokenOptions.items) ||
    Option.isNone(AsyncResult.value(directory))
  ) {
    return none;
  }
  const selectedYield = view.selection.yield;
  if (
    selectedYield &&
    isReachableDefaultYield({
      availableAmount: token.amount,
      holdings: view.resources.positions.data,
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
  policy: ValidatorPolicy | undefined
): EarnSelectionView =>
  view.resources.validators.enabled && policy
    ? view
    : {
        ...view,
        resources: {
          ...view.resources,
          validators: { ...view.resources.validators, key: null },
        },
      };

export type EarnSelectionInputs = Readonly<{
  entry: EarnEntry;
  observed: EarnObserved;
  values: EarnEntryValues;
}>;

/** What a stage resolves from, once earlier ones dropped what is gone. */
type Remaining = Pick<EarnSelectionInputs, "entry" | "values">;

/** Until the seed is spent, the only requested validator is its own. */
const withOfferedSeed = (
  { entry, values }: Remaining,
  catalogs: ReadonlyArray<SettlingCatalog>
): Remaining => {
  const seed = offeredSeed(entry.initParams, catalogs);
  return seed === entry.initParams
    ? { entry, values }
    : {
        entry: { ...entry, initParams: seed },
        values: {
          ...values,
          entered: {
            ...values.entered,
            requestedValidator: seed?.validator ?? null,
          },
        },
      };
};

/** The first stage, which the Dashboard's category tabs share with the page. */
const resolveCategoryStage = (
  { entry, observed, values }: EarnSelectionInputs,
  shownDirectory: YieldCatalogRead | null
) => {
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
  const catalogOf = (category: YieldCategory | null | undefined) =>
    observed.categoryCatalogs.find((catalog) => catalog.category === category);
  const own = catalogOf(values.chosen?.category);
  // Flat, the token catalog decides, which this stage asks for.
  const choice = entry.categoryGrouping
    ? catalogChoice(
        values.chosen,
        own?.result ?? loading(),
        own?.offers ?? loading()
      )
    : null;
  const offered = entry.categoryGrouping
    ? withOfferedSeed(
        { entry, values },
        entry.categoryOrder.map(
          (listed) =>
            catalogOf(listed) ?? { result: loading(), offers: loading() }
        )
      )
    : { entry, values };
  const resolve = (
    observations: Partial<EarnViewObservations>,
    from: Remaining
  ) =>
    resolveEarnView({
      ...from,
      observations: {
        category,
        choice,
        initial,
        reachableDefaultYields: null,
        tokenOptions: loading(),
        validators: { _tag: "disabled" },
        widerYieldCatalog: null,
        yieldCatalog: loading(),
        ...observations,
      },
      shownDirectory,
    });
  return {
    choice,
    initial,
    network,
    offered,
    resolve,
    view: resolve({}, offered),
  };
};

/**
 * The Yield Categories with something to earn, the one selected, and whether
 * the settled catalogs have none.
 */
export const resolveCategories = (inputs: EarnSelectionInputs) => {
  const { view } = resolveCategoryStage(inputs, null);
  return {
    available: view.availableCategories,
    empty: view.empty.categories,
    selected: view.selection.category,
  };
};

/**
 * A query asks for its own arguments, never its own result. The dependencies
 * below run from category to validator lookup; the page alone needs the final
 * view. A stopped selection still exposes any reads it already requested.
 */
export const evaluateSelection = (
  inputs: EarnSelectionInputs,
  shownDirectory: YieldCatalogRead | null
) => {
  const { entry, observed, values } = inputs;
  const {
    choice: categoryChoice,
    initial,
    network,
    offered: categoryOffered,
    resolve,
    view: categoryView,
  } = resolveCategoryStage(inputs, shownDirectory);
  const tokenCatalog =
    categoryView.blockingFailure ||
    categoryView.loading.categories ||
    (entry.categoryGrouping && !categoryView.selection.category)
      ? undefined
      : { network, category: categoryView.selection.category };

  const pricing = lazy(() =>
    tokenCatalog ? tokenPricing(observed, shownDirectory) : null
  );
  const token = lazy(() => {
    const prices = pricing();
    if (!prices) return null;
    const tokens = {
      tokenOptions: prices.options,
      choice: entry.categoryGrouping
        ? categoryChoice
        : catalogChoice(
            values.chosen,
            observed.tokenCatalog,
            observed.tokenOffers
          ),
    };
    const offered = entry.categoryGrouping
      ? categoryOffered
      : withOfferedSeed(inputs, [
          { result: observed.tokenCatalog, offers: observed.tokenOffers },
        ]);
    const view = resolve(tokens, offered);
    const selected = view.selection.token;
    const prefetch =
      !selected && view.loading.tokens
        ? initialTokenYieldsRead(offered.entry, observed)
        : undefined;
    const read = selected && tokenYieldsRead(selected);
    return {
      view,
      offered,
      tokens,
      directory: read ?? prefetch,
      previousDirectory: read
        ? directoryWhileWidening(shownDirectory, read)
        : undefined,
    };
  });
  const catalog = lazy(() => {
    const selected = token();
    if (!selected?.view.selection.token || !selected.directory) return null;
    const directory = observed.tokenYields;
    const yields =
      selected.previousDirectory && Option.isNone(AsyncResult.value(directory))
        ? {
            yieldCatalog: observed.previousDirectory,
            widerYieldCatalog: directory,
          }
        : { yieldCatalog: directory };
    const { offered, tokens } = selected;
    const view = resolve({ ...tokens, ...yields }, offered);
    const shownToken = view.selection.token;
    const seed = offered.entry.initParams;
    const seededYieldLeft =
      !!seed?.yieldId &&
      !!shownToken?.availableYields.includes(seed.yieldId) &&
      choiceListing(
        view.resources.yields.items.some(({ id }) => id === seed.yieldId),
        [directory]
      ) === "left";
    const dropped = view.choiceLeft || seededYieldLeft;
    // Once the directory lacks the choice or the seeded yield, no later view may
    // take it up again: another token's directory says nothing about it. The
    // token stays unless a default in reach replaces it.
    const remaining: Remaining = dropped
      ? {
          entry: seededYieldLeft
            ? { ...entry, initParams: withoutSeededYield(seed) }
            : offered.entry,
          values: {
            ...nothingChosen,
            chosen: {
              category: view.selection.category,
              tokenKey: shownToken && tokenString(shownToken.token),
              yieldId: null,
            },
          },
        }
      : offered;
    const resolveNext = (
      observations: Partial<EarnViewObservations>
    ): EarnSelectionView => ({
      ...resolve(observations, remaining),
      choiceLeft: view.choiceLeft,
    });
    const reachable = reachableDefaultRead({
      chosen: dropped ? null : remaining.values.chosen,
      entry: remaining.entry,
      directory,
      positions: initial.positions,
      view,
    });
    return {
      view,
      remaining,
      resolveNext,
      tokens,
      yields,
      reachable,
      directory: selected.directory,
    };
  });
  // A reachable default on another token needs that token's own directory.
  const destination = lazy(() => {
    const source = catalog();
    if (!source) return null;
    const { reachable, resolveNext, tokens, directory } = source;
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
    const view = resolveNext({ ...tokens, reachableDefaultYields });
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
    const { reachableDefaultYields, moved } = target;
    if (reachableDefaultYields && !target.view.selection.token) return null;
    const yields = moved
      ? { yieldCatalog: observed.movedTokenYields }
      : source.yields;
    const inputs = { ...source.tokens, ...yields, reachableDefaultYields };
    const view = reachableDefaultYields
      ? source.resolveNext(inputs)
      : source.view;
    const selected = view.selection.yield;
    const { chosen, entered } = source.remaining.values;
    const read = moved ?? source.directory;
    // Another yield listed later never replaces one the user chose, nor holds
    // up one this token's own list has already shown.
    const settled =
      (selected !== null && chosen?.yieldId === selected.id) ||
      (shownDirectory?.network === read.network &&
        shownDirectory.token === read.token);
    const awaited = settled
      ? []
      : observed.awaitedYieldIds(
          moved ? "movedTokenYields" : "tokenYields",
          read.yieldIds
        );
    const validators =
      selected && isYieldValidatorSelectionRequired(selected)
        ? policyFor(observed.validatorsConfig, selected)
        : undefined;
    return {
      view,
      inputs,
      // A display-only yield still loading never replaces the one shown.
      provisional: awaited.some((id) => !isDisplayOnlyYield(id)),
      validators,
      entered,
      resolveNext: source.resolveNext,
    };
  });
  const listed = lazy(() => {
    const source = opportunity();
    return source?.validators
      ? validatorList(source.validators, observed, source.entered)
      : null;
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
      ? selected.resolveNext({
          ...selected.inputs,
          validators: list.observation,
        })
      : selected.view;
    const shown = bindValidatorsKey(view, selected.validators);
    return selected.provisional
      ? { ...shown, selection: { ...shown.selection, provisional: true } }
      : shown;
  });
  return {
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
      const { requestedValidator, selectedValidators } = values.entered;
      return selectedValidators === null && requestedValidator !== null
        ? listed()?.lookup
        : null;
    },
    /** The seed as far as the Earn Catalog offers it. */
    get seed() {
      const { entry } =
        catalog()?.remaining ?? token()?.offered ?? categoryOffered;
      return entry.initParams;
    },
    get view() {
      return finalView();
    },
  };
};
