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
  PreferredValidators,
  Validators,
  ValidatorsAtAddresses,
  validatorsArgs,
  validatorsAtAddressesArgs,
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
import type { WalletShare } from "../../wallet/index.ts";
import type { WidgetInstanceShare } from "../../widget-instance/index.ts";
import {
  type EarnEntryState,
  sameOwner,
} from "../model/earn-selection/entry-state.ts";
import {
  type EarnReads,
  type EarnStage,
  noEarnReads,
  resolveEarnSelection,
} from "../model/earn-selection/resolution.ts";
import type {
  EarnEntry,
  EarnSelectionView,
  SelectionIdentity,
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

type Resolution = Readonly<{ view: EarnSelectionView; reads: EarnReads }>;

/** Before the entry owner first follows the wallet, use its starting state. */
export const entryStateOf = ({ reads }: Pick<Current, "reads">) =>
  reads.earnEntry ??
  reconcileEarnEntry(null, reads.wallet, {
    categoryGrouping: reads.instance.configuration.earnCategoryGrouping,
    initParams: reads.instance.initParams,
  });

/** Yields listed flat follow no provider ranking. */
const noYieldProviderOrder = {};

/**
 * Effect UI shares the queries object across the args and view of one
 * context. Prepare its lazy observations once, then resolve each requested
 * stage at most once. An args function must stop before its own query.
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
      const resolution = { view, reads: noEarnReads };
      return { owner, previous, through: () => resolution };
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
    const stages: Partial<Record<EarnStage, Resolution>> = {};
    const through = (stage: EarnStage) => {
      const cached = stages[stage];
      if (cached) return cached;
      const resolution = resolveEarnSelection({
        entry,
        intent,
        observed,
        previous,
        through: stage,
      });
      stages[stage] =
        pending && stage === "all"
          ? {
              ...resolution,
              view: makeResolvingWalletView(resolution.view),
            }
          : resolution;
      return stages[stage];
    };
    return { owner, previous, through };
  }
);

const reconciliation = ({ queries, model, reads }: Current) =>
  forContext(queries, model, reads.instance, reads.wallet, reads.earnEntry);

/** The page and its non-selection queries only need the full resolution. */
export const resolved = (current: Current) =>
  reconciliation(current).through("all");

/**
 * Offers can notify Earn before the wider directory replaces the old
 * result. Don't settle new IDs against that old snapshot: the new directory
 * accounts for every requested ID, even when it returned no items.
 */
const awaitingWiderDirectory = (
  queries: Current["queries"],
  reads: EarnReads
) => {
  const before = reads.previousDirectory;
  if (!before || !reads.tokenYields || reads.movedTokenYields) return false;
  const directory = queries.tokenYields;
  if (!directory) return true;
  const snapshot = AsyncResult.value(directory).pipe(Option.getOrNull);
  if (!snapshot) return true;
  const { items, missingYieldIds } = snapshot;
  return reads.tokenYields.yieldIds.some(
    (id, index) =>
      index >= before.yieldIds.length &&
      !missingYieldIds.includes(id) &&
      !items.some((item) => item.id === id)
  );
};

/** Remember only the choices and the directory key, never the read results. */
export const settle = (current: Current): SettledSelection => {
  const { owner, previous, through } = reconciliation(current);
  const { view, reads } = through("all");
  if (
    previous &&
    (view.loading.wallet || awaitingWiderDirectory(current.queries, reads))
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
      ? (reads.movedTokenYields ?? reads.tokenYields)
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
  const { view } = reconciliation({
    reads,
    queries,
    model: { previous: null, now: null },
  }).through("category");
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
  reconciliation(current).through("category").reads.tokenCatalog;

const validatorsOf = (current: Current) =>
  reconciliation(current).through("yield").reads.validators;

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
      const tokenList =
        reconciliation(current).through("tokens").reads.balancePrices;
      return tokenList ? balancePricesArgs(tokenList) : undefined;
    },
    onChange,
  },
  providers: { query: YieldProviders, args: () => ({}), onChange },
  campaigns: { query: ProjectCampaigns, args: () => ({}), onChange },
  tokenYields: {
    query: YieldDirectory,
    args: (current: Current) => {
      const read = reconciliation(current).through("token").reads.tokenYields;
      return read && yieldDirectoryArgs(read);
    },
    onChange,
  },
  previousDirectory: {
    query: YieldDirectory,
    dropPrevious: true,
    args: (current: Current) => {
      const read =
        reconciliation(current).through("token").reads.previousDirectory;
      return read && yieldDirectoryArgs(read);
    },
    onChange,
  },
  reachableYields: {
    query: YieldDirectory,
    args: (current: Current) => {
      const read =
        reconciliation(current).through("catalog").reads.reachableYields;
      return read && yieldDirectoryArgs(read);
    },
    onChange,
  },
  movedTokenYields: {
    query: YieldDirectory,
    args: (current: Current) => {
      const read =
        reconciliation(current).through("moved").reads.movedTokenYields;
      return read && yieldDirectoryArgs(read);
    },
    onChange,
  },
  preferredValidators: {
    query: PreferredValidators,
    args: (current: Current) => {
      const read = validatorsOf(current);
      return read && read.fromDirectory !== "none"
        ? { yieldId: read.yieldId }
        : undefined;
    },
    onChange,
  },
  directoryValidators: {
    query: Validators,
    args: (current: Current) => {
      const read = validatorsOf(current);
      return read && read.fromDirectory === "all"
        ? validatorsArgs({
            preferred: false,
            status: "active",
            yieldId: read.yieldId,
          })
        : undefined;
    },
    onChange,
  },
  namedValidators: {
    queryMany: ValidatorsAtAddresses,
    args: (current: Current) => {
      const read = validatorsOf(current);
      return read
        ? validatorsAtAddressesArgs({
            addresses: read.named,
            status: "active",
            yieldId: read.yieldId,
          })
        : [];
    },
    onChange,
  },
  requestedValidators: {
    query: Validators,
    args: (current: Current) => {
      const read = reconciliation(current).through("listed").reads.validators;
      return read?.requested
        ? validatorsArgs({
            search: read.requested,
            status: "active",
            yieldId: read.yieldId,
          })
        : undefined;
    },
    onChange,
  },
  // Sheet searches never change the selected validators.
  searchedValidators: {
    query: Validators,
    debounce: "300 millis" as const,
    args: (
      current: Current & {
        readonly model: { readonly validatorSearch: string };
      }
    ) => {
      const search = current.model.validatorSearch.trim();
      const read = search ? validatorsOf(current) : undefined;
      return read
        ? validatorsArgs({ search, status: "active", yieldId: read.yieldId })
        : undefined;
    },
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
