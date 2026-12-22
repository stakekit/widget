import BigNumber from "bignumber.js";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import { EarnPosition } from "../../src/domain/earn/balance.ts";
import type { YieldCategory } from "../../src/domain/earn/contract.ts";
import type { EarnValidator } from "../../src/domain/earn/validator.ts";
import type { EarnYield } from "../../src/domain/earn/yield-schema.ts";
import { TokenBalancesResponse } from "../../src/domain/finance/models.ts";
import { Prices } from "../../src/domain/finance/prices.ts";
import { Token } from "../../src/domain/token/token.ts";
import type { EarnQueryResults } from "../../src/features/earn/components/earn-reads.ts";
import {
  resolve,
  resolveEarnCategories,
  selectionQueries,
  settle,
  type ShownDirectory,
  shownEntryState,
} from "../../src/features/earn/components/earn-reconciliation.ts";
import { earnEntry } from "../../src/features/earn/model/earn-page.ts";
import type { EarnEntryState } from "../../src/features/earn/model/earn-selection/entry-state.ts";
import type {
  EarnSelection,
  EarnSelectionView,
} from "../../src/features/earn/model/earn-selection/types.ts";
import { reconcileEarnEntry } from "../../src/features/earn/model/entry-owner.ts";
import type {
  ApiInputReadError,
  ApiReadError,
} from "../../src/queries/conventions.ts";
import type { EarnTokenCatalog } from "../../src/queries/earn-token-catalog/earn-token-catalog.ts";
import {
  checkHostConfiguration,
  type HostInput,
} from "../../src/services/config/host-configuration.ts";
import type { WidgetConfig } from "../../src/services/config/widget-config-model.ts";
import type { NormalizedWalletState } from "../../src/services/wallet/wallet-state.ts";
import { yieldBalanceFixture } from "../fixtures/index.ts";
import { walletPositions } from "./wallet-positions.ts";
import { connectedWallet, walletShare } from "./wallet.ts";

type Result<A, E = ApiInputReadError> = AsyncResult.AsyncResult<A, E>;

/** What the fake API answers a read with: the value it serves, or a result as it stands. */
type Answer<A, E = ApiInputReadError> = A | Result<A, E>;

const answered = <A, E = ApiInputReadError>(
  answer: Answer<A, E>
): Result<A, E> =>
  AsyncResult.isAsyncResult(answer)
    ? (answer as Result<A, E>)
    : AsyncResult.success(answer as A);

/** A read still loading. */
export const loading = <A>(): Result<A, never> => AsyncResult.initial(true);

/** The validator directory as the fake API serves Earn's validator reads. */
export type FakeValidators = Readonly<{
  /** The API's preferred validators of the yield. */
  preferred?: Answer<ReadonlyArray<EarnValidator>> | undefined;
  /** The directory's first pages. */
  directory?: Answer<ReadonlyArray<EarnValidator>> | undefined;
  /** The directory lists more past `directory`. */
  more?: boolean | undefined;
  /**
   * The validators at a batch of addresses; by default the preferred and
   * directory ones there, matched in any case.
   */
  atAddresses?:
    | ((
        addresses: ReadonlyArray<string>
      ) => Answer<ReadonlyArray<EarnValidator>>)
    | undefined;
  /** What a search for a name or an address finds; nothing by default. */
  search?:
    | ((query: string) => Answer<ReadonlyArray<EarnValidator>>)
    | undefined;
}>;

type CatalogToken = (typeof EarnTokenCatalog.success.Type)[number];

type DirectoryAnswer = Answer<ReadonlyArray<EarnYield>, ApiReadError>;

/** A balance the wallet's scan reports. */
export type BalanceInput = Readonly<{
  token: Token;
  amount: string;
  availableYields?: ReadonlyArray<string> | undefined;
}>;

/**
 * What the Earn page's queries answer, as a fake API serving their args. A
 * catalog or the yields left out load; the wallet holds no balance and no
 * position, and the providers and campaigns are empty unless given.
 */
export type FakeEarnApi = Readonly<{
  /** The Earn token catalog of a flat Earn. */
  catalog?: Answer<ReadonlyArray<CatalogToken>> | undefined;
  /** What supplements the catalog with display-only yields; none by default. */
  offers?: Answer<ReadonlyArray<CatalogToken>, ApiReadError> | undefined;
  /** Each Yield Category's token catalog, while Earn groups by category. */
  categoryCatalogs?:
    | Partial<Record<YieldCategory, Answer<ReadonlyArray<CatalogToken>>>>
    | undefined;
  balances?: Answer<ReadonlyArray<BalanceInput>> | undefined;
  /** USD prices by token symbol. */
  prices?: Readonly<Record<string, number>> | undefined;
  positions?: ReadonlyArray<typeof EarnPosition.Type> | undefined;
  /** The yields the API couldn't check, and the positions kept from them. */
  unchecked?: Parameters<typeof walletPositions>[1];
  /** Serve all yields by id, or answer each directory request independently. */
  yields?:
    | DirectoryAnswer
    | ((yieldIds: ReadonlyArray<string>) => DirectoryAnswer)
    | undefined;
  providers?: EarnQueryResults["providers"] | undefined;
  validators?: FakeValidators | undefined;
}>;

const encodeToken = Schema.encodeSync(Token);
const decodeBalances = Schema.decodeUnknownSync(TokenBalancesResponse);

/** The scan's balances, as the API sends and the query decodes them. */
export const scanOf = (balances: ReadonlyArray<BalanceInput>) =>
  decodeBalances(
    balances.map(({ amount, availableYields = [], token }) => ({
      amount,
      availableYields,
      token: encodeToken(token),
    }))
  );

/** The tokens `yields` earn in, each listing its yields, in first-seen order. */
export const catalogOf = (
  yields: ReadonlyArray<EarnYield>
): ReadonlyArray<CatalogToken> =>
  yields.reduce<ReadonlyArray<CatalogToken>>((catalog, item) => {
    const index = catalog.findIndex(
      ({ token }) =>
        token.network === item.token.network &&
        token.symbol === item.token.symbol &&
        token.address === item.token.address
    );
    const listed = catalog[index];
    return listed
      ? catalog.with(index, {
          ...listed,
          availableYields: [...listed.availableYields, item.id],
        })
      : [...catalog, { token: item.token, availableYields: [item.id] }];
  }, []);

/** The wallet's position in `yieldId`, holding `amount` of `token`. */
export const positionIn = (yieldId: string, token: Token, amount: string) =>
  Schema.decodeSync(EarnPosition)({
    balances: [yieldBalanceFixture({ amount, token: encodeToken(token) })],
    outputTokenBalance: null,
    yieldId,
  });

/** The USD prices `bySymbol` gives `tokens`, as the prices API answers. */
export const pricesOf = (
  bySymbol: Readonly<Record<string, number>>,
  tokens: ReadonlyArray<Token>
) =>
  new Prices(
    new Map(
      tokens.flatMap((token) => {
        const price = bySymbol[token.symbol];
        return price === undefined
          ? []
          : [
              [
                `${token.network}-${token.address?.toLowerCase() ?? ""}`,
                { price: new BigNumber(price), price24H: undefined },
              ] as const,
            ];
      })
    )
  );

const sameAddress = (left: string, right: string) =>
  left.toLowerCase() === right.toLowerCase();

const validatorPages = (
  items: Answer<ReadonlyArray<EarnValidator>>,
  more = false
) =>
  AsyncResult.map(answered(items), (list) => ({
    items: list,
    more: { _tag: more ? "Available" : "End" } as const,
  }));

/** Use the page's actual query arguments, including normalized keys and batches. */
const queries = selectionQueries(() => "Settled");
const requestedReads = (
  current: Parameters<typeof queries.namedValidators.args>[0]
) => ({
  tokenCatalog: queries.tokenCatalog.args(current),
  balancePrices: queries.balancePrices.args(current)?.tokenList,
  tokenYields: queries.tokenYields.args(current),
  previousDirectory: queries.previousDirectory.args(current),
  reachableYields: queries.reachableYields.args(current),
  movedTokenYields: queries.movedTokenYields.args(current),
  preferredValidators: queries.preferredValidators.args(current),
  directoryValidators: queries.directoryValidators.args(current),
  namedValidators: queries.namedValidators.args(current),
  requestedValidators: queries.requestedValidators.args(current),
});
type EarnReads = ReturnType<typeof requestedReads>;

/**
 * What the page's queries hold once each has answered the args `reads`
 * gives it; a query `reads` disables is left out.
 */
const answersTo = (
  api: FakeEarnApi,
  reads: EarnReads,
  categories: ReadonlyArray<YieldCategory> | null
): Partial<EarnQueryResults> => {
  const catalogOfCategory = (category: YieldCategory) =>
    answered<ReadonlyArray<CatalogToken>>(
      api.categoryCatalogs?.[category] ?? loading()
    );
  const directory = (read: NonNullable<EarnReads["tokenYields"]>) =>
    AsyncResult.map(
      answered<ReadonlyArray<EarnYield>, ApiReadError>(
        typeof api.yields === "function"
          ? api.yields(read.yieldIds)
          : (api.yields ?? loading())
      ),
      (yields) => ({
        items: yields.filter((item) => read.yieldIds.includes(item.id)),
        missingYieldIds: read.yieldIds.filter(
          (id) => !yields.some((item) => item.id === id)
        ),
      })
    );
  const validators = api.validators ?? {};
  const listedValidators = [
    ...AsyncResult.getOrElse(answered(validators.preferred ?? []), () => []),
    ...AsyncResult.getOrElse(answered(validators.directory ?? []), () => []),
  ];
  const atAddresses =
    validators.atAddresses ??
    ((addresses: ReadonlyArray<string>) =>
      listedValidators.filter((validator) =>
        addresses.some((address) => sameAddress(address, validator.address))
      ));
  const { tokenCatalog, balancePrices } = reads;
  return {
    positions: AsyncResult.success(
      walletPositions(api.positions ?? [], api.unchecked)
    ),
    balances: AsyncResult.map(answered(api.balances ?? []), scanOf),
    categoryCatalogs: (categories ?? []).map((category) => ({
      args: { category },
      result: catalogOfCategory(category),
    })),
    categoryOffers: (categories ?? []).map((category) => ({
      args: { category },
      result: AsyncResult.success([]),
    })),
    providers: api.providers ?? AsyncResult.success(new Map()),
    campaigns: AsyncResult.success([]),
    // While Earn groups by category the catalog it reads is its category's.
    ...(tokenCatalog && {
      tokenOffers: answered<ReadonlyArray<CatalogToken>, ApiReadError>(
        api.offers ?? []
      ),
      tokenCatalog:
        tokenCatalog.category === null
          ? answered<ReadonlyArray<CatalogToken>>(api.catalog ?? loading())
          : catalogOfCategory(tokenCatalog.category),
    }),
    ...(balancePrices && {
      balancePrices: AsyncResult.success(
        pricesOf(api.prices ?? {}, balancePrices)
      ),
    }),
    ...(reads.tokenYields && { tokenYields: directory(reads.tokenYields) }),
    ...(reads.previousDirectory && {
      previousDirectory: directory(reads.previousDirectory),
    }),
    ...(reads.reachableYields && {
      reachableYields: directory(reads.reachableYields),
    }),
    ...(reads.movedTokenYields && {
      movedTokenYields: directory(reads.movedTokenYields),
    }),
    namedValidators: reads.namedValidators.map((args) => ({
      args,
      result: answered(atAddresses(args.addresses)),
    })),
    ...(reads.preferredValidators && {
      preferredValidators: answered(validators.preferred ?? []),
    }),
    ...(reads.directoryValidators && {
      directoryValidators: validatorPages(
        validators.directory ?? [],
        validators.more
      ),
    }),
    ...(reads.requestedValidators?.search && {
      requestedValidators: validatorPages(
        validators.search?.(reads.requestedValidators.search) ?? []
      ),
    }),
  };
};

/** The single queries whose args follow the selection; offers share the catalog's. */
const followingQueries = {
  tokenCatalog: "tokenCatalog",
  tokenOffers: "tokenCatalog",
  balancePrices: "balancePrices",
  tokenYields: "tokenYields",
  previousDirectory: "previousDirectory",
  reachableYields: "reachableYields",
  movedTokenYields: "movedTokenYields",
  preferredValidators: "preferredValidators",
  directoryValidators: "directoryValidators",
  requestedValidators: "requestedValidators",
} as const satisfies Partial<Record<keyof EarnQueryResults, keyof EarnReads>>;

/**
 * `answers` as Effect UI opens them: a query whose args have changed since it
 * was answered keeps its last success, waiting, unless it drops it, or loads.
 */
const openedFor = (
  current: Omit<Parameters<typeof queries.namedValidators.args>[0], "queries">,
  answers: Partial<EarnQueryResults>,
  asked: EarnReads | null
): Partial<EarnQueryResults> => {
  const opened: Partial<EarnQueryResults> = { ...answers };
  const context = { ...current, queries: opened };
  for (const [name, read] of Object.entries(followingQueries)) {
    const answer: Result<unknown> | undefined =
      answers[name as keyof typeof followingQueries];
    if (!answer) continue;
    const kept =
      AsyncResult.isSuccess(answer) &&
      !("dropPrevious" in queries[name as keyof typeof followingQueries])
        ? AsyncResult.success(answer.value, { waiting: true })
        : loading();
    Object.defineProperty(opened, name, {
      enumerable: true,
      get: () => {
        const args =
          read === "balancePrices"
            ? queries.balancePrices.args(context)?.tokenList
            : queries[read].args(context);
        return JSON.stringify(args) === JSON.stringify(asked?.[read])
          ? answer
          : kept;
      },
    });
  }
  return opened;
};

/** Earn's selection resolved as the page resolves it, step by step. */
export type EarnResolver = Readonly<{
  configuration: WidgetConfig;
  /**
   * Resolves until every read Earn asks for has its answer, as the page
   * does while its queries load.
   */
  resolve: (api: FakeEarnApi) => Readonly<{
    view: EarnSelectionView;
    /** Every view on the way to `view`, itself included. */
    views: ReadonlyArray<EarnSelectionView>;
    reads: EarnReads;
    /** The Dashboard's category tabs beside the page. */
    tabs: ReturnType<typeof resolveEarnCategories>;
  }>;
  /** The user changes the entry last resolved, as the page asks its owner to. */
  change: (
    to: (entry: EarnEntryState, shown: EarnSelection) => EarnEntryState
  ) => void;
  /** The page mounts again: the entry owner keeps its state. */
  remount: () => void;
  /** The wallet changes, as the entry owner and the page follow it. */
  connect: (wallet: NormalizedWalletState) => void;
}>;

/**
 * The entry the Earn page shows for `view` with `prices` of its tokens, a
 * connected `wallet` by default, without campaign, KYC or estimates.
 */
export const shownEntry = (
  view: EarnSelectionView,
  {
    prices = null,
    wallet = connectedWallet(),
  }: Readonly<{ prices?: Prices | null; wallet?: NormalizedWalletState }> = {}
) =>
  earnEntry({
    configuration: { hideGasFee: false },
    queries: prices ? { entryPrices: AsyncResult.success(prices) } : {},
    kyc: { blocking: false, loading: false },
    campaign: null,
    submittedValidationKey: null,
    view,
    wallet: walletShare(wallet),
  }).form;

/**
 * Earn's selection as the Earn page resolves it for `host`, with the wallet
 * connected unless `wallet` says otherwise and the init params of `href`:
 * the entry owner's state, held across resolutions as the owner holds it,
 * and the directory the page shows, which a remount forgets.
 */
export const earnReads = ({
  host = {},
  href = "https://host.test/",
  wallet = connectedWallet(),
}: Readonly<{
  host?: Omit<HostInput, "apiKey">;
  href?: string;
  wallet?: NormalizedWalletState;
}> = {}): EarnResolver => {
  const check = checkHostConfiguration({ apiKey: "key", ...host }, undefined, {
    href,
    isLedgerLive: false,
  });
  if (check._tag !== "Accepted") throw new Error("Rejected configuration");
  const { configuration, initParams } = check;
  const instance = { configuration, initParams };
  const settings = {
    categoryGrouping: configuration.earnCategoryGrouping,
    initParams,
  };
  let share = walletShare(wallet);
  let state = reconcileEarnEntry(null, share, settings);
  let previous: ShownDirectory | null = null;
  let shown: EarnSelection | null = null;
  // What the page last read: its queries keep their results across a
  // change of intent and a remount, as the instance's cache does.
  let asked: EarnReads | null = null;
  const resolveWith = (answers: Partial<EarnQueryResults>) => {
    const context = {
      reads: { instance, wallet: share, earnEntry: state },
      model: {
        previous,
        now: null,
        validatorSearch: "",
        validatorSearchYieldId: null,
        validatorsViewMore: false,
      },
    };
    const current = {
      ...context,
      queries: openedFor(context, answers, asked),
    };
    const resolution = {
      view: resolve(current),
      reads: requestedReads(current),
      tabs: resolveEarnCategories(current),
    };
    previous = settle(current);
    shown = resolution.view.selection;
    state = shownEntryState(current);
    return resolution;
  };
  return {
    configuration,
    resolve: (api) => {
      const categories = configuration.earnCategoryGrouping
        ? configuration.yieldCategoryOrder
        : null;
      const answers = (reads: EarnReads | null) =>
        reads === null ? {} : answersTo(api, reads, categories);
      const views: Array<EarnSelectionView> = [];
      for (let pass = 0; pass < 10; pass++) {
        const entry = state;
        const resolution = resolveWith(answers(asked));
        views.push(resolution.view);
        const settled =
          entry === state &&
          JSON.stringify(resolution.reads) === JSON.stringify(asked);
        asked = resolution.reads;
        if (settled) return { ...resolution, views };
      }
      throw new Error("Earn's reads never settled");
    },
    change: (to) => {
      if (!shown) throw new Error("Nothing is on screen to change");
      state = to(state, shown);
    },
    remount: () => {
      previous = null;
    },
    connect: (next) => {
      share = walletShare(next);
      state = reconcileEarnEntry(state, share, settings);
    },
  };
};
