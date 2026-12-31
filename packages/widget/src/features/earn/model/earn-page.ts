import { pinCampaignYields } from "../../../domain/earn/campaign.ts";
import type { YieldCategory } from "../../../domain/earn/contract.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { sortYields, type YieldSort } from "../../../domain/earn/yield-sort.ts";
import {
  getYieldCategory,
  getYieldRewardTokens,
} from "../../../domain/earn/yield.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import { hasActivePositionForYield } from "../../../domain/portfolio/positions.ts";
import { tokenString } from "../../../domain/token/token.ts";
import { identityMemo } from "../../../shared/identity-memo.ts";
import { compositeKey } from "../../../shared/lib/composite-key.ts";
import {
  projectYieldEntry,
  type YieldEntryContext,
} from "../../yield-entry/index.ts";
import type {
  EarnSelection,
  EarnSelectionView,
  EarnTokenOption,
} from "./earn-selection/types.ts";
import { getSearchTerms, matchesSearchTerms } from "./search.ts";

/** The tokens a search matches; the same for the same tokens and search. */
const matchingItems = identityMemo(
  (all: ReadonlyArray<EarnTokenOption>, search: string) => {
    const searchTerms = getSearchTerms(search);
    return searchTerms.length > 0
      ? all.filter((option) =>
          matchesSearchTerms(searchTerms, [
            option.token.name,
            option.token.symbol,
            option.token.address,
          ])
        )
      : all;
  }
);

/**
 * The tokens the token sheet lists, filtered by its search, with the funded
 * check and USD value Earn ranked them by.
 */
export const earnTokenSelection = ({
  search,
  view,
}: {
  readonly search: string;
  readonly view: EarnSelectionView;
}) => {
  const { tokenOptions } = view.resources;
  const all = tokenOptions.items;
  const filtered = matchingItems(all, search);
  return {
    all,
    filtered,
    isLoading:
      view.loading.wallet ||
      view.loading.tokens ||
      view.loading.initialSelection ||
      (tokenOptions.waiting && all.length === 0),
    selected: view.selection.token,
  } as const;
};

/**
 * The yields a search and category leave, in the chosen order; the same
 * for the same yields, search, category, order and campaign yields.
 */
const listedYields = identityMemo(
  (
    all: ReadonlyArray<EarnYieldWithProvider>,
    search: string,
    category: YieldCategory | null,
    sort: YieldSort,
    campaignYieldIds: ReadonlySet<YieldId>
  ) => {
    const searchTerms = getSearchTerms(search);
    const searchFiltered =
      searchTerms.length > 0
        ? all.filter((item) =>
            matchesSearchTerms(searchTerms, [
              item.token.name,
              item.token.symbol,
              item.metadata.name,
              item.provider?.name,
              ...getYieldRewardTokens(item).flatMap((rewardToken) => [
                rewardToken.name,
                rewardToken.symbol,
              ]),
            ])
          )
        : all;
    const inView = searchFiltered.filter(
      (item) => !category || getYieldCategory(item) === category
    );
    return sort === "recommended"
      ? pinCampaignYields(inView, campaignYieldIds)
      : sortYields(inView, sort);
  }
);

/**
 * The yields the yield sheet lists: filtered by its search and, while Earn
 * groups yields by category, by the selected one; in the chosen order. The
 * recommended order pins campaign yields first in their run; a chosen sort
 * orders every yield, campaign yields included.
 */
export const earnYieldSelection = ({
  campaignYieldIds,
  categoryGrouping,
  search,
  sort,
  view,
}: {
  /** The yields that show a campaign, upcoming and paused ones included. */
  readonly campaignYieldIds: ReadonlySet<YieldId>;
  readonly categoryGrouping: boolean;
  readonly search: string;
  readonly sort: YieldSort;
  readonly view: EarnSelectionView;
}) => {
  const all = view.resources.yields.items;
  const tokenOptions = view.resources.tokenOptions;
  return {
    all,
    filtered: listedYields(
      all,
      search,
      categoryGrouping ? view.selection.category : null,
      sort,
      campaignYieldIds
    ),
    isLoading:
      view.loading.wallet ||
      view.loading.initialSelection ||
      view.loading.yields ||
      (tokenOptions.waiting && tokenOptions.items.length === 0),
    selected: view.selection.yield,
  } as const;
};

/**
 * The selection a submitted validation stands for: a new category, yield or
 * token starts it over.
 */
export const earnValidationKey = (selection: EarnSelection): string =>
  compositeKey([
    selection.category,
    selection.yield?.id ?? null,
    selection.token ? tokenString(selection.token.token) : null,
  ]);

/** Earn retains the user's amount and validator choices across reads. */
export const earnEntry = ({
  view,
  submittedValidationKey,
  ...context
}: YieldEntryContext &
  Readonly<{
    view: EarnSelectionView;
    submittedValidationKey: string | null;
  }>) => {
  const { selection, form, loading, resources } = view;
  const { network } = context.wallet.connection;
  // After a network switch the last network's catalog shows until its own loads.
  const awaitingNetwork =
    resources.tokenOptions.waiting &&
    network !== null &&
    selection.token !== null &&
    selection.token.token.network !== network;
  const readiness = (() => {
    const { categories, tokens, yields } = view.empty;
    if (categories || tokens || yields) return "Empty";
    if (
      loading.positions ||
      loading.balance ||
      loading.yields ||
      selection.provisional ||
      loading.validators ||
      awaitingNetwork
    ) {
      return "Refreshing";
    }
    return view.can.enter ? "Ready" : "Ineligible";
  })();
  return projectYieldEntry({
    ...context,
    readiness,
    selectedYieldHasActivePosition:
      selection.yield !== null &&
      hasActivePositionForYield(
        resources.positions.data.positions,
        selection.yield.id
      ),
    publicAmount: selection.token?.amount ?? null,
    amount: form.stakeAmount,
    validateAmount: form.amountTouched,
    submitted:
      submittedValidationKey !== null &&
      submittedValidationKey === earnValidationKey(selection),
    selectedProviderOption: form.selectedProviderOption,
    token: selection.token?.token ?? null,
    tronResource: form.tronResource,
    useMaxAmount: form.useMaxAmount,
    validators: selection.validators,
    yield: selection.yield,
  });
};
