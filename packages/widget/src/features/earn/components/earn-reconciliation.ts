import { type DateTime, Effect, Option, Predicate, Schema } from "effect";
import { memoize } from "effect/Function";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { Command } from "effect/ui";

import { type Token, tokenString } from "../../../domain/token/token.ts";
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
} from "../model/earn-selection/entry-state.ts";
import { evaluateSelection } from "../model/earn-selection/resolution.ts";
import type {
  EarnEntry,
  SelectionIdentity,
  YieldCatalogRead,
} from "../model/earn-selection/types.ts";
import {
  makeEarnView,
  makeResolvingWalletView,
} from "../model/earn-selection/view-model.ts";
import { earnEntryWallet, reconcileEarnEntry } from "../model/entry-owner.ts";
import { earnObserved, type EarnQueryResults } from "./earn-reads.ts";

/** The selection kept for the next resolution, for its Wallet Scope Owner. */
export type SettledSelection = SelectionIdentity &
  Readonly<{
    owner: WalletScopeOwnerKey | null;
  }>;

export const SettledSelectionSchema = opaque(
  "SettledSelection",
  (value: unknown): value is SettledSelection =>
    Predicate.isObjectOrArray(value) && "tokenKey" in value && "owner" in value
);

type Current = Readonly<{
  model: Readonly<{
    previous: SettledSelection | null;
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
  readonly model: { readonly validatorSearch: string };
};

/** Before the entry owner first follows the wallet, use its starting state. */
export const entryStateOf = ({ reads }: Pick<Current, "reads">) =>
  reads.earnEntry ??
  reconcileEarnEntry(null, reads.wallet, {
    categoryGrouping: reads.instance.configuration.earnCategoryGrouping,
    initParams: reads.instance.initParams,
  });

const resolvingWalletView = memoize(makeResolvingWalletView);

/** Yields listed flat follow no provider ranking. */
const noYieldProviderOrder = {};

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
    const { configuration } = instance;
    const { owner, intent, initParams } = entryStateOf({
      reads: { instance, wallet, earnEntry },
    });
    const last = model.previous;
    const previous = last && sameOwner(last.owner, owner) ? last : null;
    const { walletScope: connected, walletResolution } =
      earnEntryWallet(wallet);
    const pending = walletResolution === "pending";
    if (pending && !previous?.tokenKey) {
      const view = makeEarnView({ intent, loading: { wallet: true } });
      return { owner, previous, evaluation: null, view };
    }
    // Keep a warm page subscribed to the settled owner's reads while connecting.
    const walletScope = pending ? owner : connected;
    const categoryGrouping = configuration.earnCategoryGrouping;
    const entry: EarnEntry = {
      walletScope,
      walletResolution,
      categoryGrouping,
      categoryOrder: configuration.yieldCategoryOrder,
      initParams,
      preferredTokenYieldsPerNetwork:
        configuration.preferredTokenYieldsPerNetwork ?? null,
      yieldProviderOrder: categoryGrouping
        ? configuration.yieldProviderOrder
        : noYieldProviderOrder,
    };
    const preferred = walletScope
      ? entry.preferredTokenYieldsPerNetwork?.[walletScope.network]
      : entry.preferredTokenYieldsPerNetwork;
    const observed = earnObserved({
      configuration,
      // A provisional default would outrank the preference when offers arrive.
      needsOffers: intent.seededSelection || !!preferred,
      now: model.now,
      queries,
      scoped: walletScope !== null,
    });
    const evaluation = evaluateSelection({ entry, intent, observed, previous });
    // Only the page needs the wallet overlay, never a query's arguments.
    return {
      owner,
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

/** The token catalog has settled: tokens to list or none to list. */
export const tokensReady = (current: Current) => {
  const view = resolve(current);
  return (
    !view.loading.wallet &&
    !view.loading.categories &&
    !view.loading.tokens &&
    (view.empty.tokens || view.resources.tokenOptions.items.length > 0)
  );
};

export const validatorSheetOf = (current: ValidatorCurrent) => {
  const { view, evaluation } = reconciliation(current);
  const { configuration } = current.reads.instance;
  return earnValidatorChoices({
    read: evaluation?.validators,
    validatorsConfig: configuration.validatorsConfig,
    condensed: configuration.hostProfile.earnPresentation.condensed,
    search: current.model.validatorSearch,
    directory: current.queries.directoryValidators,
    searched: current.queries.searchedValidators,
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
  const directory = queries.tokenYields;
  if (!directory) return true;
  const snapshot = AsyncResult.value(directory).pipe(Option.getOrNull);
  if (!snapshot) return true;
  const { items, missingYieldIds } = snapshot;
  return next.yieldIds.some(
    (id, index) =>
      index >= before.yieldIds.length &&
      !missingYieldIds.includes(id) &&
      !items.some((item) => item.id === id)
  );
};

/** Remember only the choices and the directory key, never the read results. */
export const settle = (current: Current): SettledSelection => {
  const { owner, previous, view, evaluation } = reconciliation(current);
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
  const { category, token, yield: selected } = view.selection;
  return {
    owner,
    category,
    tokenKey: token ? tokenString(token.token) : null,
    yieldId: selected?.id ?? null,
    directory: selected
      ? (evaluation?.movedTokenYields ?? evaluation?.tokenYields)
      : undefined,
  };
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

/** The tabs need no selection history, presentation clock or later stages. */
export const resolveEarnCategories = ({
  reads,
  queries,
}: Pick<Current, "reads" | "queries">) => {
  const selection = reconciliation({
    reads,
    queries,
    model: { previous: null, now: null },
  });
  const view = selection.evaluation?.categoryView ?? selection.view;
  return {
    available: view.availableCategories,
    selected: view.selection.category,
  };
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
