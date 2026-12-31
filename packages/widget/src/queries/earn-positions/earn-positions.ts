/**
 * A Wallet Scope Owner's Earn positions with the Yields they earn in: what
 * the Manage page, its tab's count and a position's page each read. It says
 * what is known of them and what is not (Portfolio Completeness), so no
 * reader takes a yield the API couldn't check for one the wallet left.
 */
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Query } from "effect/ui";

import type { EarnPosition } from "../../domain/earn/balance.ts";
import type { EarnYieldWithProvider } from "../../domain/earn/yield-schema.ts";
import type { YieldId } from "../../domain/identity/identifiers.ts";
import { toPresentable } from "../../shared/effect/async-result.ts";
import type { ApiReadError, WalletScopeOwnerArgs } from "../conventions.ts";
import {
  RevealedHandles,
  revealedValuations,
  revealedYieldIds,
  withRevealedBalances,
} from "../revealed-balances/revealed-balances.ts";
import { TokenPrices, tokenPricesArgs } from "../token-prices/token-prices.ts";
import {
  enrichedYieldDirectory,
  YieldDirectory,
  yieldDirectoryArgs,
} from "../yield-directory/yield-directory.ts";
import {
  enrichedYieldOpportunity,
  YieldOpportunity,
} from "../yield-opportunity/yield-opportunity.ts";
import { YieldPositions } from "../yield-positions/yield-positions.ts";
import {
  type LiveCampaignRate,
  YieldProviders,
} from "../yield-provider/yield-provider.ts";

/** How many Unchecked Yields go by name; an outage can leave hundreds. */
const NAMED_UNCHECKED_YIELDS = 3;

type OwnerOf<I> = (input: I) => WalletScopeOwnerArgs | undefined;

type PositionsResult = Query.Result<typeof YieldPositions>;

/** The queries of `earnPositionsQueries`, as a component reads them. */
export type EarnPositionsResults = Readonly<{
  positions: PositionsResult;
  handles: Query.Result<typeof RevealedHandles>;
  providers: Query.Result<typeof YieldProviders>;
  yields: Query.Result<typeof YieldDirectory>;
  missingYields: ReadonlyArray<
    Readonly<{
      args: Query.Args<typeof YieldOpportunity>;
      result: Query.Result<typeof YieldOpportunity>;
    }>
  >;
  uncheckedYields: Query.Result<typeof YieldDirectory>;
  prices: Query.Result<typeof TokenPrices>;
}>;

type Reading<Name extends keyof EarnPositionsResults> = Readonly<{
  queries: Pick<EarnPositionsResults, Name>;
}>;

const noPositions: Query.Success<typeof YieldPositions> = {
  items: [],
  kept: [],
  uncheckedYieldIds: [],
};

const positionsRead = (positions: PositionsResult) =>
  AsyncResult.getOrElse(positions, () => noPositions);

const handlesOf = (handles: EarnPositionsResults["handles"]) =>
  AsyncResult.getOrElse(
    handles,
    (): Query.Success<typeof RevealedHandles> => new Map()
  );

/**
 * The positions a read says the wallet holds: those read now, and an
 * Unchecked Yield's as last read.
 */
export const heldIn = ({
  items,
  kept,
}: Query.Success<typeof YieldPositions>): ReadonlyArray<EarnPosition> =>
  kept.length === 0 ? items : [...items, ...kept];

/** `heldIn` of the last read; none before the first. */
export const heldEarnPositions = (positions: PositionsResult) =>
  heldIn(positionsRead(positions));

/**
 * What the last read has in one yield. Only an up-to-date read, with no newer
 * one under way, that checked the yield says the wallet holds nothing more.
 */
export const heldInYield = (
  positions: PositionsResult | undefined,
  yieldId: YieldId
) => ({
  balances:
    (positions ? heldEarnPositions(positions) : []).find(
      (position) => position.yieldId === yieldId
    )?.balances ?? [],
  upToDate:
    positions !== undefined &&
    AsyncResult.isSuccess(positions) &&
    !positions.waiting &&
    !positions.value.uncheckedYieldIds.includes(yieldId),
});

/** The Unchecked Yields no earlier read of this session had a position in. */
export const unseenYieldIds = ({
  kept,
  uncheckedYieldIds,
}: Query.Success<typeof YieldPositions>) => {
  const seen = new Set(kept.map(({ yieldId }) => yieldId));
  return uncheckedYieldIds.filter((yieldId) => !seen.has(yieldId));
};

/** The held positions' Yields that loaded, from the list or by their ID. */
const loadedYields = ({
  yields,
  missingYields,
}: Pick<EarnPositionsResults, "yields" | "missingYields">) => [
  ...Option.match(AsyncResult.value(yields), {
    onNone: () => [],
    onSome: ({ items }) => items,
  }),
  ...missingYields.flatMap(({ result }) =>
    Option.toArray(AsyncResult.value(result))
  ),
];

/** The Yields the revealed balances are valued in. */
const revealedYields = (
  queries: Pick<
    EarnPositionsResults,
    "positions" | "handles" | "yields" | "missingYields"
  >
) => {
  const revealed = new Set(
    revealedYieldIds(
      heldEarnPositions(queries.positions),
      handlesOf(queries.handles)
    )
  );
  return revealed.size === 0
    ? []
    : loadedYields(queries).filter(({ id }) => revealed.has(id));
};

/**
 * The queries of one owner's Earn positions. A yield the list leaves out,
 * such as one the host removed while wallets still hold it, is read by its
 * ID, each apart so one failing doesn't fail the others. Prices are read only
 * to value the balances the user revealed.
 */
export const earnPositionsQueries = <I>(ownerOf: OwnerOf<I>) => ({
  positions: { query: YieldPositions, dropPrevious: true, args: ownerOf },
  handles: { query: RevealedHandles, args: () => ({}) },
  providers: { query: YieldProviders, args: () => ({}) },
  yields: {
    query: YieldDirectory,
    args: ({ queries }: Reading<"positions">) =>
      yieldDirectoryArgs({
        yieldIds: heldEarnPositions(queries.positions).map(
          ({ yieldId }) => yieldId
        ),
      }),
  },
  missingYields: {
    queryMany: YieldOpportunity,
    args: ({ queries }: Reading<"positions" | "yields">) => {
      const missing = Option.match(AsyncResult.value(queries.yields), {
        onNone: () => [],
        onSome: ({ missingYieldIds }) => missingYieldIds,
      });
      if (missing.length === 0) return [];
      // The list shown while another loads can name a yield no longer held.
      const held = new Set(
        heldEarnPositions(queries.positions).map(({ yieldId }) => yieldId)
      );
      return missing.flatMap((yieldId) =>
        held.has(yieldId) ? [{ yieldId }] : []
      );
    },
  },
  uncheckedYields: {
    query: YieldDirectory,
    dropPrevious: true,
    args: ({ queries }: Reading<"positions">) => {
      const unseen = unseenYieldIds(positionsRead(queries.positions));
      return unseen.length === 0
        ? undefined
        : yieldDirectoryArgs({
            yieldIds: unseen.slice(0, NAMED_UNCHECKED_YIELDS),
          });
    },
  },
  prices: {
    query: TokenPrices,
    args: ({
      queries,
    }: Reading<"positions" | "handles" | "yields" | "missingYields">) => {
      const revealed = revealedYields(queries);
      return revealed.length === 0
        ? undefined
        : tokenPricesArgs({
            currency: "USD",
            tokenList: revealed.map(({ token }) => token),
          });
    },
  },
});

/** What is known of the Yield a position earns in. */
export type PositionYield =
  | { readonly _tag: "Loading" }
  | { readonly _tag: "Known"; readonly yieldDto: EarnYieldWithProvider }
  /** Its Yield couldn't be read; the position's balances still show. */
  | { readonly _tag: "Missing" };

type EarnPositionWithYield = Readonly<{
  position: EarnPosition;
  yield: PositionYield;
  /** False for an Unchecked Yield's position, which is as last read. */
  upToDate: boolean;
}>;

export type EarnPositions = Readonly<{
  /** Revealed balances in place. */
  items: ReadonlyArray<EarnPositionWithYield>;
  /**
   * The Unchecked Yields never seen this session. The wallet may hold none of
   * them. `names` has the first few, null while they load.
   */
  unchecked: Readonly<{
    count: number;
    names: ReadonlyArray<string> | null;
  }>;
  /** The list of the positions' Yields failed, with none to show. */
  yieldsFailed: boolean;
  /** Portfolio Completeness: every yield was checked, and each is known. */
  complete: boolean;
}>;

const presentYield = (
  result: AsyncResult.AsyncResult<EarnYieldWithProvider, ApiReadError>
): PositionYield => {
  const yieldModel = toPresentable(result);
  switch (yieldModel._tag) {
    case "Loading":
      return { _tag: "Loading" };
    case "Failed":
      return { _tag: "Missing" };
    case "Ready":
      return { _tag: "Known", yieldDto: yieldModel.value };
  }
};

const uncheckedNames = (
  unseen: ReadonlyArray<YieldId>,
  uncheckedYields: EarnPositionsResults["uncheckedYields"]
): ReadonlyArray<string> | null => {
  const named = toPresentable(uncheckedYields);
  if (named._tag === "Loading") return null;
  const names = new Map(
    named._tag === "Ready"
      ? named.value.items.map(({ id, metadata }) => [id, metadata.name])
      : []
  );
  return unseen
    .slice(0, NAMED_UNCHECKED_YIELDS)
    .map((yieldId) => names.get(yieldId) ?? yieldId);
};

/** A failed refetch keeps the last positions read. */
export const earnPositionsOf = (
  queries: EarnPositionsResults,
  liveCampaignRate?: LiveCampaignRate
): AsyncResult.AsyncResult<EarnPositions, ApiReadError> => {
  const directory = toPresentable(
    enrichedYieldDirectory(queries.yields, queries.providers, liveCampaignRate)
  );
  const yields = new Map<YieldId, PositionYield>([
    ...(directory._tag === "Ready"
      ? directory.value.items.map(
          (yieldDto) => [yieldDto.id, { _tag: "Known", yieldDto }] as const
        )
      : []),
    ...queries.missingYields.map(
      ({ args, result }) =>
        [
          args.yieldId,
          presentYield(
            enrichedYieldOpportunity(
              result,
              queries.providers,
              liveCampaignRate
            )
          ),
        ] as const
    ),
  ]);
  const yieldsFailed = directory._tag === "Failed";
  const unlisted: PositionYield = {
    _tag: yieldsFailed ? "Missing" : "Loading",
  };

  return AsyncResult.map(queries.positions, (read) => {
    const kept = new Set(read.kept.map(({ yieldId }) => yieldId));
    const unseen = unseenYieldIds(read);
    const items = withRevealedBalances(
      heldIn(read),
      handlesOf(queries.handles),
      revealedValuations(
        revealedYields(queries),
        Option.getOrNull(AsyncResult.value(queries.prices))
      )
    ).map((position): EarnPositionWithYield => ({
      position,
      yield: yields.get(position.yieldId) ?? unlisted,
      upToDate: !kept.has(position.yieldId),
    }));
    return {
      items,
      unchecked: {
        count: unseen.length,
        names: uncheckedNames(unseen, queries.uncheckedYields),
      },
      yieldsFailed: yieldsFailed && items.length > 0,
      complete:
        read.uncheckedYieldIds.length === 0 &&
        items.every((item) => item.yield._tag === "Known"),
    };
  });
};

/**
 * The queries of one position's page: the owner's positions and the one Yield
 * the position earns in, without the list the others need.
 */
export const earnPositionQueries = <I>(
  ownerOf: OwnerOf<I>,
  yieldIdOf: (input: I) => YieldId
) => ({
  opportunity: {
    query: YieldOpportunity,
    args: (input: I) => ({ yieldId: yieldIdOf(input) }),
  },
  providers: { query: YieldProviders, args: () => ({}) },
  positions: { query: YieldPositions, dropPrevious: true, args: ownerOf },
  handles: { query: RevealedHandles, args: () => ({}) },
});

export type EarnPositionResults = Pick<
  EarnPositionsResults,
  "positions" | "handles" | "providers" | "prices"
> &
  Readonly<{ opportunity: Query.Result<typeof YieldOpportunity> }>;

/**
 * One position, as its page shows it, and its Yield. `position` is null when
 * the last read had none; unless `checked`, that says nothing of the wallet,
 * and a position there is as last read.
 */
export const earnPositionOf = (
  queries: EarnPositionResults,
  yieldId: YieldId,
  liveCampaignRate?: LiveCampaignRate
) => {
  const yieldResult = enrichedYieldOpportunity(
    queries.opportunity,
    queries.providers,
    liveCampaignRate
  );
  const held = AsyncResult.map(queries.positions, (read) => {
    const [position = null] = withRevealedBalances(
      heldIn(read).filter((item) => item.yieldId === yieldId),
      handlesOf(queries.handles),
      revealedValuations(
        Option.toArray(AsyncResult.value(yieldResult)),
        Option.getOrNull(AsyncResult.value(queries.prices))
      )
    );
    return { position, checked: !read.uncheckedYieldIds.includes(yieldId) };
  });
  return { yield: yieldResult, held };
};

/**
 * What Retry loads again, on every page that shows Earn positions: the
 * positions, the list of their Yields and each Yield read by its ID.
 */
export const retryEarnPositions = (
  owner: WalletScopeOwnerArgs | null
): ReadonlyArray<Query.Target> => [
  ...(owner === null ? [] : [YieldPositions.entry(owner)]),
  YieldDirectory,
  YieldOpportunity,
];
