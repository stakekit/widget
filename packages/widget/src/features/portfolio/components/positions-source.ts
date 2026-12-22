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
import {
  getDisplayedCampaign,
  type YieldCampaign,
} from "../../../domain/earn/campaign.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import { toPositionsData } from "../../../domain/portfolio/positions.ts";
import type { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";
import {
  borrowOwnerOf,
  type BorrowPositionsResults,
  borrowPositionsOf,
  borrowPositionsQueries,
} from "../../../queries/borrow-positions/borrow-positions.ts";
import { WalletCampaignRewards } from "../../../queries/campaign-rewards/campaign-rewards.ts";
import {
  type ApiReadError,
  walletScopeOwnerArgs,
} from "../../../queries/conventions.ts";
import {
  type EarnPositions,
  earnPositionsOf,
  earnPositionsQueries,
  type EarnPositionsResults,
  type PositionYield,
} from "../../../queries/earn-positions/earn-positions.ts";
import {
  earningCampaigns,
  liveCampaignRate,
  ProjectCampaigns,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import { walletScopeFromState } from "../../../services/wallet/wallet-scope-adapter.ts";
import { yieldActionSupport } from "../../../services/wallet/yield-action-support.ts";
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
import type { BorrowListItem } from "../model/positions-list.ts";
import {
  toWalletConnection,
  type WalletConnection,
} from "../model/positions-page.ts";
import { type PositionItem, toPositionItems } from "../model/positions.ts";

/** The Wallet Scope whose positions show; none until the wallets started. */
export const walletScope = (wallet: WalletShare): WalletScopeKey | null =>
  wallet.ready ? walletScopeFromState(wallet.connection) : null;

type Reads = Readonly<{
  reads: Readonly<{
    wallet: WalletShare;
    instance: Readonly<{ configuration: WidgetConfig }>;
  }>;
}>;

/** The Manage page and tab count follow the same Borrow owner. */
export const portfolioBorrowOwner = ({ reads }: Reads) =>
  borrowOwnerOf({
    borrowEnabled: reads.instance.configuration.borrowEnabled,
    scope: walletScope(reads.wallet),
  });

const ownerArgs = ({ reads }: Reads) => {
  const scope = walletScope(reads.wallet);
  return scope === null ? undefined : walletScopeOwnerArgs(scope);
};

/**
 * The queries a positions view declares. Borrow's are off unless Borrow is
 * on for the wallet's network.
 */
export const positionsQueries = {
  ...earnPositionsQueries(ownerArgs),
  campaigns: { query: ProjectCampaigns, args: () => ({}) },
  // One read of the wallet's campaign rewards serves every row.
  campaignRewards: {
    query: WalletCampaignRewards,
    dropPrevious: true,
    args: ownerArgs,
  },
  ...borrowPositionsQueries(portfolioBorrowOwner),
};

type QueryResults = BorrowPositionsResults &
  EarnPositionsResults &
  Readonly<{
    campaigns: Query.Result<typeof ProjectCampaigns>;
    campaignRewards: Query.Result<typeof WalletCampaignRewards>;
  }>;

/** A positions view's borrow positions, while Borrow is on for the wallet. */
type BorrowSource = Readonly<{
  /** Its positions, then its balances in closed markets. */
  positions: Presentable<ReadonlyArray<BorrowListItem>, unknown>;
  totals: Presentable<BorrowPositions["totals"], unknown>;
  /** The integrations it couldn't check: none until the positions load. */
  unchecked: BorrowPositions["unchecked"];
}>;

/** What a positions view shows, derived from its queries. */
export type PositionsSources = Readonly<{
  connection: WalletConnection;
  /** The Wallet Scope the positions belong to. */
  scope: WalletScopeKey | null;
  /** Earn positions in Manage order, revealed balances in place. */
  earn: AsyncResult.AsyncResult<ReadonlyArray<PositionItem>, ApiReadError>;
  /** What the Earn positions leave open; null until they load. */
  completeness: Pick<
    EarnPositions,
    "complete" | "unchecked" | "yieldsFailed"
  > | null;
  /** What is known of a position's Yield, for its row. */
  yieldOf: (yieldId: YieldId) => PositionYield;
  /** Whether a yield's position is as read now, not as last read. */
  isUpToDate: (yieldId: YieldId) => boolean;
  /**
   * The positions' Yields that loaded, with their providers and live campaign
   * rates; loading until the first of them settles.
   */
  yields: AsyncResult.AsyncResult<ReadonlyMap<YieldId, EarnYieldWithProvider>>;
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
  const positions = earnPositionsOf(
    queries,
    earning === undefined ? undefined : liveCampaignRate(earning)
  );
  const earnPositions = Option.getOrNull(AsyncResult.value(positions));
  const items = earnPositions?.items ?? [];
  const byYield = new Map(items.map((item) => [item.position.yieldId, item]));
  const earn = AsyncResult.map(positions, (loaded) =>
    toPositionItems(
      toPositionsData(loaded.items.map(({ position }) => position)),
      configuration.hostProfile.earnPresentation.zerion,
      yieldActionSupport(reads.wallet.connection)
    )
  );
  const campaignsByYield = groupBy(
    Option.getOrElse(AsyncResult.value(queries.campaigns), () => []),
    (campaign) => campaign.yieldId
  );
  const borrowPositions =
    portfolioBorrowOwner({ reads }) === undefined
      ? null
      : borrowPositionsOf(queries);

  return {
    connection: toWalletConnection(
      reads.wallet.ready ? reads.wallet.connection.status : null
    ),
    scope: walletScope(reads.wallet),
    earn,
    completeness: earnPositions,
    yieldOf: (yieldId) => byYield.get(yieldId)?.yield ?? { _tag: "Loading" },
    isUpToDate: (yieldId) => byYield.get(yieldId)?.upToDate ?? true,
    yields:
      items.length > 0 && items.every((item) => item.yield._tag === "Loading")
        ? AsyncResult.initial(true)
        : AsyncResult.success(
            new Map(
              items.flatMap((item) =>
                item.yield._tag === "Known"
                  ? [[item.position.yieldId, item.yield.yieldDto] as const]
                  : []
              )
            )
          ),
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
              AsyncResult.map(
                borrowPositions,
                ({ unmanagedBalances, items }) => [
                  ...items,
                  ...unmanagedBalances,
                ]
              )
            ),
            totals: toPresentable(
              AsyncResult.map(borrowPositions, ({ totals }) => totals)
            ),
            unchecked: Option.match(AsyncResult.value(borrowPositions), {
              onNone: () => [],
              onSome: ({ unchecked }) => unchecked,
            }),
          },
  };
};
