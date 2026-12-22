import { type DateTime, Effect, Predicate, Schema } from "effect";
import { memoize } from "effect/Function";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { Command } from "effect/ui";

import type { YieldId } from "../../../domain/identity/identifiers.ts";
import type { Token } from "../../../domain/token/token.ts";
import type { WalletScopeOwnerKey } from "../../../domain/wallet/wallet-scope.ts";
import {
  WalletScopeOwnerArgs,
  walletScopeOwnerArgs,
} from "../../../queries/conventions.ts";
import {
  EarnTokenCatalog,
  EarnTokenOffers,
} from "../../../queries/earn-token-catalog/earn-token-catalog.ts";
import { ProjectCampaigns } from "../../../queries/project-campaigns/project-campaigns.ts";
import { TokenBalances } from "../../../queries/token-balances/token-balances.ts";
import {
  TokenPrices,
  tokenPricesArgs,
} from "../../../queries/token-prices/token-prices.ts";
import {
  Validators,
  validatorsArgs,
} from "../../../queries/validator-directory/validator-directory.ts";
import {
  YieldDirectory,
  yieldDirectoryArgs,
} from "../../../queries/yield-directory/yield-directory.ts";
import { YieldPositions } from "../../../queries/yield-positions/yield-positions.ts";
import { YieldProviders } from "../../../queries/yield-provider/yield-provider.ts";
import { resourceInvalidationKeys } from "../../../services/resource-invalidation.ts";
import { config } from "../../../shared/config/widget-defaults.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import { identityMemo } from "../../../shared/identity-memo.ts";
import { earnValidatorChoices } from "../../validator-selection/index.ts";
import { earnValidatorQueries } from "../../validator-selection/views.ts";
import type { WalletShare } from "../../wallet/index.ts";
import type { WidgetInstanceShare } from "../../widget-instance/index.ts";
import {
  type EarnEntryState,
  sameOwner,
  startEarnEntryOver,
  withEarnSeed,
} from "../model/earn-selection/entry-state.ts";
import {
  type EarnSelectionInputs,
  evaluateSelection,
  resolveCategories,
} from "../model/earn-selection/resolution.ts";
import { pinShownSelection } from "../model/earn-selection/transitions.ts";
import type {
  EarnEntry,
  YieldCatalogRead,
} from "../model/earn-selection/types.ts";
import {
  makeEarnView,
  makeResolvingWalletView,
} from "../model/earn-selection/view-model.ts";
import { earnEntryWallet, reconcileEarnEntry } from "../model/entry-owner.ts";
import {
  earnObserved,
  type EarnQueryResults,
  unansweredYieldIds,
} from "./earn-reads.ts";

/** The directory the page shows a yield from, for its Wallet Scope Owner. */
export type ShownDirectory = Readonly<{
  owner: WalletScopeOwnerKey | null;
  directory: YieldCatalogRead;
}>;

export const ShownDirectorySchema = opaque(
  "ShownDirectory",
  (value: unknown): value is ShownDirectory =>
    Predicate.isObjectOrArray(value) && "directory" in value && "owner" in value
);

type Current = Readonly<{
  model: Readonly<{
    previous: ShownDirectory | null;
    now: DateTime.Utc | null;
  }>;
  queries: Partial<EarnQueryResults>;
  reads: Readonly<{
    instance: Pick<WidgetInstanceShare, "configuration" | "initParams">;
    wallet: WalletShare;
    earnEntry: EarnEntryState | null;
  }>;
}>;

type ValidatorCurrent = Current & {
  readonly model: {
    readonly validatorSearch: string;
    readonly validatorSearchYieldId: YieldId | null;
    readonly validatorsViewMore: boolean;
  };
};

/** The entry as its owner holds it once it has followed the wallet read here. */
const followedEntry = ({ earnEntry, instance, wallet }: Current["reads"]) =>
  reconcileEarnEntry(earnEntry, wallet, {
    categoryGrouping: instance.configuration.earnCategoryGrouping,
    initParams: instance.initParams,
  });

const resolvingWalletView = memoize(makeResolvingWalletView);

/** Yields listed flat follow no provider ranking. */
const noYieldProviderOrder = {};

/** What the page and the Dashboard's category tabs resolve the entry from. */
const selectionInputs = (
  queries: Current["queries"],
  now: DateTime.Utc | null,
  { configuration }: Current["reads"]["instance"],
  wallet: WalletShare,
  values: EarnEntryState
): EarnSelectionInputs => {
  const { walletScope: connected, walletResolution } = earnEntryWallet(wallet);
  // Keep a warm page subscribed to the settled owner's reads while connecting.
  const walletScope = walletResolution === "pending" ? values.owner : connected;
  const categoryGrouping = configuration.earnCategoryGrouping;
  const entry: EarnEntry = {
    walletScope,
    walletResolution,
    categoryGrouping,
    categoryOrder: configuration.yieldCategoryOrder,
    initParams: values.seed,
    preferredTokenYieldsPerNetwork:
      configuration.preferredTokenYieldsPerNetwork ?? null,
    yieldProviderOrder: categoryGrouping
      ? configuration.yieldProviderOrder
      : noYieldProviderOrder,
  };
  const preferred = walletScope
    ? entry.preferredTokenYieldsPerNetwork?.[walletScope.network]
    : entry.preferredTokenYieldsPerNetwork;
  return {
    entry,
    observed: earnObserved({
      configuration,
      // A provisional default would outrank the seed or the preference when
      // offers arrive.
      needsOffers: !!(values.seed?.token || values.seed?.yieldId || preferred),
      now,
      queries,
      scoped: walletScope !== null,
    }),
    values,
  };
};

/**
 * Effect UI shares the queries object across the args and view of one
 * context. They share one evaluation, including its lazy dependencies.
 */
const forContext = identityMemo(
  (
    queries: Current["queries"],
    model: Current["model"],
    instance: Current["reads"]["instance"],
    wallet: WalletShare,
    earnEntry: EarnEntryState | null
  ) => {
    const state = followedEntry({ earnEntry, instance, wallet });
    const { owner } = state;
    const last = model.previous;
    const previous = last && sameOwner(last.owner, owner) ? last : null;
    const pending = earnEntryWallet(wallet).walletResolution === "pending";
    if (pending && !previous) {
      const view = makeEarnView({
        entered: state.entered,
        loading: { wallet: true },
      });
      return { state, previous, evaluation: null, view };
    }
    const evaluation = evaluateSelection(
      selectionInputs(queries, model.now, instance, wallet, state),
      previous?.directory ?? null
    );
    // Only the page needs the wallet overlay, never a query's arguments.
    return {
      state,
      previous,
      evaluation,
      get view() {
        return pending ? resolvingWalletView(evaluation.view) : evaluation.view;
      },
    };
  }
);

const reconciliation = ({ queries, model, reads }: Current) =>
  forContext(queries, model, reads.instance, reads.wallet, reads.earnEntry);

export const resolve = (current: Current) => reconciliation(current).view;

/** The entry the selection is resolved from. */
export const entryState = (current: Current): EarnEntryState =>
  reconciliation(current).state;

/**
 * The entry the selection on screen belongs to: started over once the Earn
 * Catalog no longer offers the user's choice, without what it doesn't offer of
 * the seed, and with the yield and validators an amount was typed for before
 * they had loaded.
 */
export const shownEntryState = (current: Current): EarnEntryState => {
  const { evaluation, state, view } = reconciliation(current);
  if (!evaluation || view.loading.wallet) return state;
  if (view.choiceLeft) return startEarnEntryOver(state);
  return evaluation.seed === state.seed
    ? pinShownSelection(state, view.selection)
    : withEarnSeed(state, evaluation.seed);
};

/** The token catalog has settled: tokens to list or none to list. */
export const tokensReady = (current: Current) => {
  const view = resolve(current);
  return (
    !view.loading.wallet &&
    !view.loading.categories &&
    !view.loading.tokens &&
    (view.empty.categories ||
      view.empty.tokens ||
      view.resources.tokenOptions.items.length > 0)
  );
};

/** The yield the validator search last answered for. */
export const answeredSearchYieldId = (current: ValidatorCurrent) => {
  const searched = current.queries.searchedValidators;
  return searched && AsyncResult.isSuccess(searched) && !searched.waiting
    ? (reconciliation(current).evaluation?.validators?.yieldId ?? null)
    : current.model.validatorSearchYieldId;
};

export const validatorSheetOf = (current: ValidatorCurrent) => {
  const { view, evaluation } = reconciliation(current);
  const { configuration } = current.reads.instance;
  const { searchedValidators } = current.queries;
  // While it waits, a search may still hold the last yield's matches.
  const heldForAnotherYield =
    searchedValidators?.waiting === true &&
    current.model.validatorSearchYieldId !== evaluation?.validators?.yieldId;
  return earnValidatorChoices({
    policy: evaluation?.validators,
    condensed: configuration.hostProfile.earnPresentation.condensed,
    search: current.model.validatorSearch,
    viewMore: current.model.validatorsViewMore,
    directory: current.queries.directoryValidators,
    searched: heldForAnotherYield
      ? AsyncResult.initial(true)
      : searchedValidators,
    named: current.queries.namedValidators,
    items: view.resources.validators.items,
    loading: view.loading.validators,
  });
};

/**
 * Offers can notify Earn before the wider directory replaces the old
 * result. Don't settle new IDs against that old snapshot: the new directory
 * accounts for every requested ID, even when it returned no items.
 */
const awaitingWiderDirectory = (
  queries: Current["queries"],
  before: YieldCatalogRead | undefined,
  next: YieldCatalogRead | undefined
) => {
  if (!before || !next) return false;
  const open = unansweredYieldIds(
    queries.tokenYields,
    next.yieldIds.slice(before.yieldIds.length)
  );
  return open === null || open.length > 0;
};

/** Remember only the directory key, never the read results. */
export const settle = (current: Current): ShownDirectory | null => {
  const { state, previous, view, evaluation } = reconciliation(current);
  // The token's own list hasn't shown anything yet.
  if (view.loading.ownYields) return previous;
  if (
    previous &&
    (view.loading.wallet ||
      (!evaluation?.movedTokenYields &&
        awaitingWiderDirectory(
          current.queries,
          evaluation?.previousDirectory,
          evaluation?.tokenYields
        )))
  ) {
    return previous;
  }
  const directory = evaluation?.movedTokenYields ?? evaluation?.tokenYields;
  return view.selection.yield && directory && !view.choiceLeft
    ? { owner: state.owner, directory }
    : null;
};

const readingWallet = (reads: Current["reads"]) => {
  if (
    reads.earnEntry &&
    (!reads.wallet.ready || reads.wallet.connection.status === "connecting")
  ) {
    return reads.earnEntry.owner;
  }
  return reads.wallet.connection;
};

const categoryCatalogArgs = ({ reads }: Pick<Current, "reads">) => {
  const { configuration } = reads.instance;
  const network = readingWallet(reads)?.network ?? null;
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

/**
 * The tabs show the category the page selects; nothing decides it before the
 * wallet first settles.
 */
export const resolveEarnCategories = ({
  reads,
  queries,
}: Pick<Current, "reads" | "queries">): ReturnType<
  typeof resolveCategories
> => {
  const state = followedEntry(reads);
  return state.initialized
    ? resolveCategories(
        selectionInputs(queries, null, reads.instance, reads.wallet, state)
      )
    : { available: [], empty: false, selected: null };
};

export const ownerArgs = ({ reads }: Pick<Current, "reads">) => {
  const wallet = readingWallet(reads);
  return wallet?.address && wallet.network
    ? walletScopeOwnerArgs({ address: wallet.address, network: wallet.network })
    : undefined;
};

/** The prices request of the balances to price; the same for the same tokens. */
const balancePricesArgs = memoize((tokenList: ReadonlyArray<Token>) =>
  tokenPricesArgs({ currency: config.currency, tokenList })
);

const tokenCatalogArgs = (current: Current) =>
  reconciliation(current).evaluation?.tokenCatalog;

const directoryArgs =
  (
    key:
      | "tokenYields"
      | "previousDirectory"
      | "reachableYields"
      | "movedTokenYields"
  ) =>
  (current: Current) => {
    const read = reconciliation(current).evaluation?.[key];
    return read && yieldDirectoryArgs(read);
  };

/** Each query depends only on the selection reached before it. */
export const selectionQueries = <Message>(onChange: () => Message) => ({
  positions: {
    query: YieldPositions,
    args: ownerArgs,
    dropPrevious: true,
    onChange,
  },
  balances: {
    query: TokenBalances,
    args: ownerArgs,
    dropPrevious: true,
    onChange,
  },
  ...categoryCatalogQueries(onChange),
  tokenCatalog: { query: EarnTokenCatalog, args: tokenCatalogArgs, onChange },
  tokenOffers: { query: EarnTokenOffers, args: tokenCatalogArgs, onChange },
  balancePrices: {
    query: TokenPrices,
    args: (current: Current) => {
      const tokenList = reconciliation(current).evaluation?.balancePrices;
      return tokenList ? balancePricesArgs(tokenList) : undefined;
    },
    onChange,
  },
  providers: { query: YieldProviders, args: () => ({}), onChange },
  campaigns: { query: ProjectCampaigns, args: () => ({}), onChange },
  tokenYields: {
    query: YieldDirectory,
    args: directoryArgs("tokenYields"),
    onChange,
  },
  previousDirectory: {
    query: YieldDirectory,
    dropPrevious: true,
    args: directoryArgs("previousDirectory"),
    onChange,
  },
  reachableYields: {
    query: YieldDirectory,
    args: directoryArgs("reachableYields"),
    onChange,
  },
  movedTokenYields: {
    query: YieldDirectory,
    args: directoryArgs("movedTokenYields"),
    onChange,
  },
  ...earnValidatorQueries<ValidatorCurrent, Message>(
    (current) => reconciliation(current).evaluation?.validators,
    (current) => current.model.validatorSearch,
    onChange
  ),
  requestedValidators: {
    query: Validators,
    dropPrevious: true,
    args: (current: Current) => {
      const evaluation = reconciliation(current).evaluation;
      const read = evaluation?.validators;
      const search = evaluation?.requestedValidator;
      return read && search
        ? validatorsArgs({
            search,
            status: "active",
            yieldId: read.yieldId,
          })
        : undefined;
    },
    onChange,
  },
});

/** Reload the catalog, balances and positions while keeping usable values. */
export class RetryEarn extends Command.Service<RetryEarn>()(
  "@stakekit/widget/features/earn/RetryEarn",
  {
    args: { owner: Schema.NullOr(WalletScopeOwnerArgs) },
    invalidates: ({ owner }) =>
      owner ? [YieldPositions.entry(owner), TokenBalances.entry(owner)] : [],
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const reactivity = yield* Reactivity.Reactivity;
      return () =>
        reactivity.invalidate(resourceInvalidationKeys.yieldCatalog());
    })
  );
}
