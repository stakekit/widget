import { Option, Schema } from "effect";

import type { YieldCategory } from "../../../../domain/earn/contract.ts";
import {
  orderYieldsByProvider,
  type YieldProviderOrder,
} from "../../../../domain/earn/yield-provider-order.ts";
import type { EarnYieldWithProvider } from "../../../../domain/earn/yield-schema.ts";
import { YieldId } from "../../../../domain/identity/identifiers.ts";
import { hostTokenKey } from "../../../../domain/token/token.ts";
import {
  type Presentable,
  toPresentable,
} from "../../../../shared/effect/async-result.ts";
import { identityMemo } from "../../../../shared/identity-memo.ts";
import { confidentialEntryUnderlying } from "../../../yield-entry/index.ts";
import {
  findInitToken,
  findReachableDefaultToken,
  resolveToken,
} from "./token.ts";
import {
  type EarnCatalogError,
  type EarnChoice,
  type EarnEntry,
  type EarnEntryValues,
  type EarnSelectionView,
  type EarnTokenOption,
  nothingChosen,
  type YieldCatalogRead,
} from "./types.ts";
import { resolveValidators } from "./validators.ts";
import {
  choiceListing,
  disabledValidatorsViewResource,
  type EarnViewObservations,
} from "./view-inputs.ts";
import {
  type EarnViewFacts,
  makeEarnView,
  makeEmptyHoldings,
} from "./view-model.ts";
import { resolveYield, resolveYieldOptions } from "./yield.ts";

type EarnPresentable<A> = Presentable<A, EarnCatalogError>;

const readyValue = <A>(presentable: EarnPresentable<A>, fallback: A): A =>
  presentable._tag === "Ready" ? presentable.value : fallback;

/**
 * A list loads until it has items: while nothing is shown yet, and while an
 * empty list revalidates.
 */
const isListLoading = (
  presentable: EarnPresentable<unknown>,
  items: ReadonlyArray<unknown>
) =>
  presentable._tag === "Loading" ||
  (presentable._tag === "Ready" &&
    presentable.refreshing &&
    items.length === 0);

const decodeInitYieldId = (entry: EarnEntry) =>
  entry.initParams?.yieldId
    ? Schema.decodeOption(YieldId)(entry.initParams.yieldId).pipe(
        Option.getOrNull
      )
    : null;

type CategoryCatalogs = Extract<
  EarnViewObservations["category"],
  { readonly _tag: "enabled" }
>["catalogs"];

/** A category, none, or "pending" while a catalog it depends on loads. */
type CategoryLookup = YieldCategory | "pending" | null;

/**
 * The first category, in category order, whose catalog lists a matching token
 * option; "pending" while a catalog before it has not answered. An empty or
 * failed catalog matches nothing.
 */
const findCategory = (
  catalogs: CategoryCatalogs,
  matches: (option: EarnTokenOption) => boolean
): CategoryLookup => {
  for (const { category, result } of catalogs) {
    const catalog = toPresentable(result);
    if (catalog._tag === "Loading") return "pending";
    if (readyValue(catalog, []).some(matches)) return category;
  }
  return null;
};

/**
 * The first candidate whose catalog lists tokens, decided as soon as no
 * candidate before it can still win; "pending" until then.
 */
const selectCategory = (
  catalogs: CategoryCatalogs,
  candidates: ReadonlyArray<CategoryLookup>
): CategoryLookup => {
  for (const candidate of candidates) {
    if (candidate === "pending") return candidate;
    const available =
      candidate &&
      findCategory(
        catalogs.filter(({ category }) => category === candidate),
        () => true
      );
    if (available) return available;
  }
  return null;
};

const resolveCategorySelection = ({
  chosen,
  entry,
  observations,
}: {
  readonly chosen: EarnChoice | null;
  readonly entry: EarnEntry;
  readonly observations: EarnViewObservations;
}): {
  readonly available: ReadonlyArray<YieldCategory>;
  readonly blockingFailure: boolean;
  readonly category: YieldCategory | null;
  readonly loading: boolean;
} => {
  if (observations.category._tag === "disabled") {
    return {
      available: [],
      blockingFailure: false,
      category: null,
      loading: false,
    };
  }

  const catalogs = observations.category.catalogs;
  const { initParams } = entry;
  const initYieldId = decodeInitYieldId(entry);
  const preferred = entry.preferredTokenYieldsPerNetwork ?? null;
  const available = catalogs
    .filter(({ result }) => readyValue(toPresentable(result), []).length > 0)
    .map(({ category }) => category);
  if (observations.choice === "failed") {
    return {
      available,
      blockingFailure: true,
      category: chosen?.category ?? null,
      loading: false,
    };
  }
  const selected = selectCategory(catalogs, [
    observations.choice === "loading" ? "pending" : (chosen?.category ?? null),
    initYieldId
      ? findCategory(catalogs, (option) =>
          option.availableYields.includes(initYieldId)
        )
      : null,
    initParams?.token
      ? findCategory(
          catalogs,
          (option) => !!findInitToken(initParams, [option], "ranked")
        )
      : null,
    preferred
      ? findCategory(catalogs, ({ availableYields, token }) => {
          const yieldId = preferred[token.network]?.[hostTokenKey(token)];
          return (
            yieldId === "*" ||
            (yieldId !== undefined &&
              availableYields.some(
                (id) => id.toLowerCase() === yieldId.toLowerCase()
              ))
          );
        })
      : null,
    ...entry.categoryOrder,
  ]);

  // An empty list that loads again, such as for another network, may gain some.
  if (
    selected === "pending" ||
    (selected === null && catalogs.some(({ result }) => result.waiting))
  ) {
    // No tabs until one of them is selected.
    return {
      available: [],
      blockingFailure: false,
      category: null,
      loading: true,
    };
  }

  return {
    available,
    // Every catalog has answered, none with tokens.
    blockingFailure:
      selected === null &&
      catalogs.some(({ result }) => toPresentable(result)._tag === "Failed"),
    category: selected,
    loading: false,
  };
};

const noYieldProviderOrder: YieldProviderOrder = {};

/** The yields in the providers' order; the same for the same yields and order. */
const providerOrdered = identityMemo(
  (yields: ReadonlyArray<EarnYieldWithProvider>, order: YieldProviderOrder) =>
    orderYieldsByProvider(yields, order)
);

export const resolveEarnView = ({
  entry,
  observations,
  shownDirectory,
  values,
}: {
  readonly entry: EarnEntry;
  readonly observations: EarnViewObservations;
  readonly shownDirectory: YieldCatalogRead | null;
  readonly values: EarnEntryValues;
}): EarnSelectionView => {
  const { choice } = observations;
  const listed = choice === "left" ? nothingChosen : values;
  const positions = observations.initial.positions;
  const presentedPositions = toPresentable(positions);
  const holdings = readyValue(presentedPositions, makeEmptyHoldings());
  const category = resolveCategorySelection({
    chosen: listed.chosen,
    entry,
    observations,
  });
  const categoryFacts: EarnViewFacts = {
    choiceLeft: choice === "left",
    entered: listed.entered,
    availableCategories: category.available,
    blockingFailure: category.blockingFailure,
    empty: {
      categories:
        entry.categoryGrouping &&
        !category.loading &&
        !category.blockingFailure &&
        category.available.length === 0,
    },
    loading: { categories: category.loading },
    resources: {
      positions: { data: holdings, waiting: positions.waiting },
    },
    selection: { category: category.category },
  };

  if (
    category.blockingFailure ||
    category.loading ||
    (entry.categoryGrouping && !category.category)
  ) {
    return makeEarnView(categoryFacts);
  }

  const tokenResult = observations.tokenOptions;
  const presentedTokens = toPresentable(tokenResult);
  const tokenOptions = readyValue(presentedTokens, []);
  const tokenLoading =
    choice === "loading" || isListLoading(presentedTokens, tokenOptions);
  const tokenFailure = choice === "failed" || presentedTokens._tag === "Failed";
  const reachableDefaultYields =
    observations.reachableDefaultYields &&
    toPresentable(observations.reachableDefaultYields);
  const reachableDefaultLoading = reachableDefaultYields?._tag === "Loading";
  const tokenFacts: EarnViewFacts = {
    ...categoryFacts,
    blockingFailure: tokenFailure,
    empty: {
      ...categoryFacts.empty,
      tokens: !tokenLoading && !tokenFailure && tokenOptions.length === 0,
    },
    loading: {
      ...categoryFacts.loading,
      initialSelection:
        reachableDefaultLoading ||
        (tokenLoading &&
          (!!entry.initParams?.token || !!entry.initParams?.yieldId)),
      tokens: tokenLoading,
    },
    resources: {
      ...categoryFacts.resources,
      tokenOptions: { items: tokenOptions, waiting: tokenResult.waiting },
    },
  };

  // Waits rather than show a yield the user cannot reach, or one they didn't
  // choose, and then switch.
  if (reachableDefaultLoading || choice === "loading") {
    return makeEarnView(tokenFacts);
  }

  const selectedToken =
    (reachableDefaultYields
      ? findReachableDefaultToken({
          entry,
          holdings,
          tokenOptions,
          yields: readyValue(reachableDefaultYields, []),
        })
      : null) ??
    resolveToken({
      chosenKey: listed.chosen?.tokenKey ?? null,
      entry,
      shownDirectory,
      tokenOptions,
    });

  if (!selectedToken || tokenFailure) {
    return makeEarnView(tokenFacts);
  }

  const yieldResult = observations.yieldCatalog;
  const presentedYields = toPresentable(yieldResult);
  const yieldOptions = resolveYieldOptions({
    selectedToken,
    yieldsById: readyValue(presentedYields, []),
  });
  const chosenYieldId = listed.chosen?.yieldId ?? null;
  const yieldChoice =
    chosenYieldId === null
      ? null
      : choiceListing(
          yieldOptions.some(({ id }) => id === chosenYieldId),
          [observations.widerYieldCatalog ?? yieldResult]
        );
  const { entered } = yieldChoice === "left" ? nothingChosen : listed;
  const selectedYield =
    yieldChoice === "loading"
      ? null
      : resolveYield({
          chosenYieldId,
          entry,
          holdings,
          selectedToken,
          yieldOptions,
        });
  const yieldLoading =
    yieldChoice === "loading" || isListLoading(presentedYields, yieldOptions);
  const yieldFailure =
    yieldChoice === "failed" || presentedYields._tag === "Failed";
  const yieldFacts: EarnViewFacts = {
    ...tokenFacts,
    choiceLeft: choice === "left" || yieldChoice === "left",
    entered,
    blockingFailure: yieldFailure,
    empty: {
      ...tokenFacts.empty,
      yields: !yieldLoading && !yieldFailure && yieldOptions.length === 0,
    },
    loading: { ...tokenFacts.loading, yields: yieldLoading },
    resources: {
      ...tokenFacts.resources,
      yields: {
        items: providerOrdered(
          yieldOptions,
          entry.yieldProviderOrder ?? noYieldProviderOrder
        ),
        waiting: yieldResult.waiting,
      },
    },
    selection: { category: category.category, token: selectedToken },
  };

  if (!selectedYield || yieldFailure) {
    return makeEarnView(yieldFacts);
  }

  if (presentedPositions._tag !== "Ready") {
    return makeEarnView({
      ...yieldFacts,
      blockingFailure: presentedPositions._tag === "Failed",
      loading: {
        ...yieldFacts.loading,
        positions: presentedPositions._tag === "Loading",
      },
      selection: {
        category: category.category,
        token: selectedToken,
        yield: selectedYield,
      },
    });
  }

  const validatorInput = observations.validators;
  const validatorOptions =
    validatorInput._tag === "enabled" ? validatorInput.options : [];
  // Unknown to the API (not zero); checked at review.
  const confidential =
    confidentialEntryUnderlying(selectedYield, selectedToken.token) !== null;
  const selectionToken = confidential
    ? { ...selectedToken, amount: null }
    : selectedToken;
  const validatorFacts: EarnViewFacts = {
    ...yieldFacts,
    loading: {
      ...yieldFacts.loading,
      balance:
        entry.walletScope !== null &&
        selectedToken.amount === null &&
        !confidential &&
        tokenResult.waiting,
    },
    resources: {
      ...yieldFacts.resources,
      validators:
        validatorInput._tag === "enabled"
          ? { enabled: true, items: validatorOptions, key: null }
          : disabledValidatorsViewResource,
    },
    selection: {
      category: category.category,
      token: selectionToken,
      yield: selectedYield,
    },
  };

  const presentedValidators =
    validatorInput._tag === "enabled"
      ? toPresentable(validatorInput.result)
      : null;
  if (presentedValidators && presentedValidators._tag !== "Ready") {
    return makeEarnView({
      ...validatorFacts,
      blockingFailure: presentedValidators._tag === "Failed",
      loading: {
        ...validatorFacts.loading,
        validators: presentedValidators._tag === "Loading",
      },
    });
  }

  const selectedValidatorIntent =
    validatorInput._tag === "enabled" && entered.selectedValidators !== null
      ? validatorInput.policy.eligible(entered.selectedValidators, "given")
      : null;
  const requestedLookup =
    validatorInput._tag === "enabled" && validatorInput.requested
      ? toPresentable(validatorInput.requested)
      : null;
  const selectedValidators = resolveValidators({
    complete: validatorInput._tag === "enabled" && validatorInput.complete,
    requestedMatch: requestedLookup ? readyValue(requestedLookup, null) : null,
    requestedValidator: entered.requestedValidator,
    selectedValidators: selectedValidatorIntent,
    validatorOptions,
  });
  const validatorsEmpty =
    validatorInput._tag === "enabled" &&
    validatorOptions.length === 0 &&
    selectedValidators.length === 0;

  return makeEarnView({
    ...validatorFacts,
    can: {
      selectValidator: validatorInput._tag === "enabled",
      enter:
        entry.walletScope !== null &&
        (validatorInput._tag === "disabled" || selectedValidators.length > 0),
    },
    empty: { ...validatorFacts.empty, validators: validatorsEmpty },
    loading: {
      ...validatorFacts.loading,
      validators: requestedLookup?._tag === "Loading",
    },
    selection: {
      category: category.category,
      token: selectionToken,
      validators: selectedValidators,
      yield: selectedYield,
    },
  });
};
