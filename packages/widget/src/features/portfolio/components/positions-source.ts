/**
 * What every positions view of a Layout reads (the Compact and Dashboard
 * pages, and the Manage tab's count): the wallet's Earn positions with the
 * balances the user revealed in place, the Yields they earn in, the
 * campaigns those show and, where Borrow is on for the wallet's network,
 * its borrow positions. A component declares `positionsQueries` and derives
 * its view with `positionsSources`.
 */
import { DateTime, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Query } from "effect/ui";

import type { BorrowPositions } from "../../../domain/borrow/borrow-positions.ts";
import { isBorrowNetwork } from "../../../domain/borrow/network.ts";
import type { EarnPosition } from "../../../domain/earn/balance.ts";
import {
  getDisplayedCampaign,
  type YieldCampaign,
} from "../../../domain/earn/campaign.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import { toPositionsData } from "../../../domain/portfolio/positions.ts";
import type { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";
import { BorrowMarkets } from "../../../queries/borrow-markets/borrow-markets.ts";
import {
  BorrowPositionData,
  borrowPositionsOf,
  positionMarketsArgs,
} from "../../../queries/borrow-positions/borrow-positions.ts";
import { WalletCampaignRewards } from "../../../queries/campaign-rewards/campaign-rewards.ts";
import {
  type ApiReadError,
  walletScopeOwnerArgs,
} from "../../../queries/conventions.ts";
import {
  earningCampaigns,
  liveCampaignRate,
  ProjectCampaigns,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import {
  RevealedHandles,
  revealedValuations,
  revealedYieldIds,
  withRevealedBalances,
} from "../../../queries/revealed-balances/revealed-balances.ts";
import {
  TokenPrices,
  tokenPricesArgs,
} from "../../../queries/token-prices/token-prices.ts";
import {
  enrichedYieldDirectory,
  YieldDirectory,
  yieldDirectoryArgs,
} from "../../../queries/yield-directory/yield-directory.ts";
import { YieldPositions } from "../../../queries/yield-positions/yield-positions.ts";
import { YieldProviders } from "../../../queries/yield-provider/yield-provider.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import { walletScopeFromState } from "../../../services/wallet/wallet-scope-adapter.ts";
import {
  type Presentable,
  toPresentable,
} from "../../../shared/effect/async-result.ts";
import { groupBy } from "../../../shared/lib/general.ts";
import {
  type PositionCampaignRow,
  positionCampaignRow,
  yieldCampaignRewards,
  yieldCampaignView,
} from "../../campaigns/index.ts";
import type { WalletShare } from "../../wallet/index.ts";
import {
  toWalletConnection,
  type WalletConnection,
} from "../model/positions-page.ts";
import { type PositionItem, toPositionItems } from "../model/positions.ts";

/** The Wallet Scope whose positions show; none until the wallets started. */
const walletScope = (wallet: WalletShare): WalletScopeKey | null =>
  wallet.ready ? walletScopeFromState(wallet.connection) : null;

/** The Wallet Scope whose borrow positions show, while Borrow is on for it. */
const borrowScope = (
  wallet: WalletShare,
  configuration: Pick<WidgetConfig, "borrowEnabled">
) => {
  const scope = walletScope(wallet);
  return configuration.borrowEnabled &&
    scope !== null &&
    isBorrowNetwork(scope.network)
    ? { scope, network: scope.network }
    : null;
};

type Reads = Readonly<{
  reads: Readonly<{
    wallet: WalletShare;
    instance: Readonly<{ configuration: WidgetConfig }>;
  }>;
}>;

/** A query's result as a component reads it. */
type ResultOf<Q> = AsyncResult.AsyncResult<Query.Success<Q>, Query.Error<Q>>;

type PositionsResult = ResultOf<typeof YieldPositions>;
type HandlesResult = ResultOf<typeof RevealedHandles>;
type DirectoryResult = ResultOf<typeof YieldDirectory>;

const positionItemsOf = (positions: PositionsResult) =>
  Option.getOrElse(
    Option.map(AsyncResult.value(positions), ({ items }) => items),
    (): ReadonlyArray<EarnPosition> => []
  );

const handlesOf = (handles: HandlesResult) =>
  Option.getOrElse(
    AsyncResult.value(handles),
    (): Query.Success<typeof RevealedHandles> => new Map()
  );

/** The Yields the revealed balances are valued in, from the directory. */
const revealedYields = (
  positions: PositionsResult,
  handles: HandlesResult,
  yields: DirectoryResult
) => {
  const revealed = new Set(
    revealedYieldIds(positionItemsOf(positions), handlesOf(handles))
  );
  return Option.getOrElse(
    Option.map(AsyncResult.value(yields), ({ items }) =>
      items.filter((yieldModel) => revealed.has(yieldModel.id))
    ),
    () => []
  );
};

/**
 * The queries a positions view declares. Borrow's are off unless Borrow is
 * on for the wallet's network; prices are read only to value the balances
 * the user revealed.
 */
export const positionsQueries = {
  positions: {
    query: YieldPositions,
    args: ({ reads }: Reads) => {
      const scope = walletScope(reads.wallet);
      return scope === null ? undefined : walletScopeOwnerArgs(scope);
    },
  },
  handles: { query: RevealedHandles, args: () => ({}) },
  providers: { query: YieldProviders, args: () => ({}) },
  campaigns: { query: ProjectCampaigns, args: () => ({}) },
  // One read of the wallet's campaign rewards serves every row.
  campaignRewards: {
    query: WalletCampaignRewards,
    args: ({ reads }: Reads) => {
      const scope = walletScope(reads.wallet);
      return scope === null ? undefined : walletScopeOwnerArgs(scope);
    },
  },
  yields: {
    query: YieldDirectory,
    args: ({
      queries,
    }: Readonly<{ queries: Readonly<{ positions: PositionsResult }> }>) =>
      yieldDirectoryArgs({
        yieldIds: positionItemsOf(queries.positions).map(
          (position) => position.yieldId
        ),
      }),
  },
  prices: {
    query: TokenPrices,
    args: ({
      queries,
    }: Readonly<{
      queries: Readonly<{
        positions: PositionsResult;
        handles: HandlesResult;
        yields: DirectoryResult;
      }>;
    }>) => {
      const revealed = revealedYields(
        queries.positions,
        queries.handles,
        queries.yields
      );
      return revealed.length === 0
        ? undefined
        : tokenPricesArgs({
            currency: "USD",
            tokenList: revealed.map(({ token }) => token),
          });
    },
  },
  borrowData: {
    query: BorrowPositionData,
    args: ({ reads }: Reads) => {
      const borrow = borrowScope(reads.wallet, reads.instance.configuration);
      return borrow === null ? undefined : walletScopeOwnerArgs(borrow.scope);
    },
  },
  borrowMarkets: {
    query: BorrowMarkets,
    args: ({ reads }: Reads) => {
      const borrow = borrowScope(reads.wallet, reads.instance.configuration);
      return borrow === null ? undefined : positionMarketsArgs(borrow.network);
    },
  },
};

type QueryResults = Readonly<{
  positions: PositionsResult;
  handles: HandlesResult;
  providers: ResultOf<typeof YieldProviders>;
  campaigns: ResultOf<typeof ProjectCampaigns>;
  campaignRewards: ResultOf<typeof WalletCampaignRewards>;
  yields: DirectoryResult;
  prices: ResultOf<typeof TokenPrices>;
  borrowData: ResultOf<typeof BorrowPositionData>;
  borrowMarkets: ResultOf<typeof BorrowMarkets>;
}>;

/** A positions view's borrow positions, while Borrow is on for the wallet. */
type BorrowSource = Readonly<{
  positions: Presentable<BorrowPositions["items"], unknown>;
  totals: Presentable<BorrowPositions["totals"], unknown>;
}>;

/** What a positions view shows, derived from its queries. */
export type PositionsSources = Readonly<{
  connection: WalletConnection;
  /** The Wallet Scope the positions belong to. */
  scope: WalletScopeKey | null;
  /** Earn positions in Manage order, revealed balances in place. */
  earn: AsyncResult.AsyncResult<ReadonlyArray<PositionItem>, ApiReadError>;
  /** The positions' Yields, with their providers and live campaign rates. */
  yields: AsyncResult.AsyncResult<
    ReadonlyMap<YieldId, EarnYieldWithProvider>,
    ApiReadError
  >;
  /** The Campaign a Yield shows now; none until the clock ticked. */
  shownCampaignOf: (yieldId: YieldId) => YieldCampaign | null;
  /** A Yield's Campaign on its row: the badge and the wallet's rewards. */
  campaignRowOf: (yieldId: YieldId) => PositionCampaignRow | null;
  borrow: BorrowSource | null;
}>;

/**
 * A positions view's sources from its queries' results, `now` being its
 * presentation clock (null until it first ticked).
 */
export const positionsSources = ({
  queries,
  reads,
  now,
}: Readonly<{
  queries: QueryResults;
  reads: Reads["reads"];
  now: DateTime.Utc | null;
}>): PositionsSources => {
  const { configuration } = reads.instance;
  const earning =
    now === null ? undefined : earningCampaigns(queries.campaigns, now);
  const yields = AsyncResult.map(
    enrichedYieldDirectory(
      queries.yields,
      queries.providers,
      earning === undefined ? undefined : liveCampaignRate(earning)
    ),
    ({ items }) =>
      new Map(items.map((yieldModel) => [yieldModel.id, yieldModel]))
  );
  const handles = handlesOf(queries.handles);
  const valuations = revealedValuations(
    revealedYields(queries.positions, queries.handles, queries.yields),
    Option.getOrNull(AsyncResult.value(queries.prices))
  );
  const earn = AsyncResult.map(queries.positions, ({ items }) =>
    toPositionItems(
      toPositionsData(withRevealedBalances(items, handles, valuations)),
      configuration.hostProfile.earnPresentation.zerion
    )
  );
  const campaignsByYield = groupBy(
    Option.getOrElse(AsyncResult.value(queries.campaigns), () => []),
    (campaign) => campaign.yieldId
  );
  const borrow = borrowScope(reads.wallet, configuration);
  const borrowPositions =
    borrow === null
      ? null
      : borrowPositionsOf(queries.borrowData, queries.borrowMarkets);

  return {
    connection: toWalletConnection(
      reads.wallet.ready ? reads.wallet.connection.status : null
    ),
    scope: walletScope(reads.wallet),
    earn,
    yields,
    shownCampaignOf: (yieldId) =>
      now === null
        ? null
        : (getDisplayedCampaign(campaignsByYield.get(yieldId) ?? [], now)
            ?.campaign ?? null),
    campaignRowOf: (yieldId) =>
      positionCampaignRow(
        yieldCampaignRewards({
          campaignsByYield,
          items:
            Option.getOrNull(AsyncResult.value(queries.campaignRewards))
              ?.items ?? null,
          now,
          yieldId,
        }),
        yieldCampaignView(campaignsByYield, yieldId, now)
      ),
    borrow:
      borrowPositions === null
        ? null
        : {
            positions: toPresentable(
              AsyncResult.map(borrowPositions, ({ items }) => items)
            ),
            totals: toPresentable(
              AsyncResult.map(borrowPositions, ({ totals }) => totals)
            ),
          },
  };
};
