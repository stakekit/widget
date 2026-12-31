import { Layer } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";

import { prepareClosedMarketExit } from "../../../../domain/borrow-flow/closed-market-exit.ts";
import { toPresentable } from "../../../../shared/effect/async-result.ts";
import {
  LoadingRegion,
  Stack,
  Text,
  VirtualList,
} from "../../../../ui/index.ts";
import { headerWalletControls } from "../../../wallet/index.ts";
import { ChainPickerSlot } from "../../../wallet/views.ts";
import {
  positionsListRowKey,
  positionsListRows,
} from "../../model/positions-list.ts";
import { derivePositionsPageState } from "../../model/positions-page.ts";
import { manageSummary } from "../../model/summary.ts";
import { ManageSummary, ManageSummarySkeleton } from "../manage-summary.ts";
import { positionRowView } from "../position-row-view.ts";
import {
  BorrowPositionListItem,
  UnmanagedBalanceListItem,
  PositionsSectionHeader,
} from "../position-rows.ts";
import {
  positionsPage,
  positionsPageInit,
  PositionsPageMessage,
  positionsPageLayer,
  positionsPageSubscriptions,
  positionsPageUpdate,
} from "../positions-page.ts";
import { positionsSources } from "../positions-source.ts";
import {
  BorrowPositionsNotice,
  EarnPositionsNotices,
  managePageLoading,
  managePageRegionKey,
  PositionsConnectWallet,
  PositionsEmpty,
  PositionsLoadFailed,
  PositionsPartiallyLoaded,
  PositionsSkeleton,
} from "../positions-states.ts";
import { RevealBalancesHeader } from "../reveal-balances.ts";

/**
 * Dashboard's Manage tab: the summary over the positions, the full width of
 * the page, then the list of Earn positions, grouped by Yield category when
 * configured, and, where Borrow is on for the wallet, its borrow positions.
 * The summary and the list load together in one Loading Region per wallet
 * owner. It reports a source that failed. A position opens its own page.
 */
export const ManagePageNoDeps = positionsPage.make({
  init: positionsPageInit,
  update: positionsPageUpdate,
  subscriptions: positionsPageSubscriptions,
  view: (h, model) => {
    const { configuration, translator } = h.reads.instance;
    const { t, language: locale } = translator;
    const sources = positionsSources({
      queries: h.queries,
      reads: h.reads,
      now: model.now,
    });
    const yields = AsyncResult.getOrElse(sources.yields, () => new Map());
    const borrowPositions = sources.borrow?.positions;
    const page = derivePositionsPageState({
      connection: sources.connection,
      complete:
        (sources.completeness?.complete ?? false) &&
        (sources.borrow === null || sources.borrow.unchecked.length === 0),
      reportsPartialFailure: true,
      rows: positionsListRows({
        earn: AsyncResult.getOrElse(sources.earn, () => []),
        borrow: borrowPositions?._tag === "Ready" ? borrowPositions.value : [],
        grouping: configuration,
        order: h.props.visit?.order,
        yields,
      }),
      sources: {
        borrow: borrowPositions ?? null,
        earn: toPresentable(sources.earn),
      },
    });
    const copy = { t, locale, configuration };

    const list = () => {
      switch (page._tag) {
        // Shown outside the list, or by the Loading Region's placeholder.
        case "Disconnected":
        case "Connecting":
        case "Loading":
          return null;
        case "Failed":
          return PositionsLoadFailed(h, {
            t,
            onRetry: PositionsPageMessage.PressedRetry(),
          });
        case "Empty":
        case "Ready":
          return [
            RevealBalancesHeader(h, {
              t,
              sources,
              reveal: model.reveal,
              leading: Text(h, { variant: "heading", as: "h2" }).children(
                t("positions.my_positions")
              ),
              trailing:
                page._tag === "Ready" && page.total > 0
                  ? Text(h, { tone: "muted" }).children(
                      t("positions.active", { count: page.total })
                    )
                  : undefined,
              onReveal: PositionsPageMessage.PressedReveal(),
              onHide: PositionsPageMessage.PressedHide(),
            }),
            Stack(h, { grow: true, gap: 8 }).children(
              ChainPickerSlot(h, {
                key: "chain-picker",
                props: {
                  networkInHeader: headerWalletControls({
                    placement: "tabs",
                    wallet: h.reads.wallet,
                    configuration,
                  }).network,
                },
              }),
              page._tag === "Ready" &&
                page.partialFailure &&
                PositionsPartiallyLoaded(h, {
                  t,
                  onRetry: PositionsPageMessage.PressedRetry(),
                }),
              EarnPositionsNotices(h, {
                completeness: sources.completeness,
                t,
                locale,
                onRetry: PositionsPageMessage.PressedRetry(),
              }),
              BorrowPositionsNotice(h, {
                borrow: sources.borrow,
                t,
                locale,
                onRetry: PositionsPageMessage.PressedRetry(),
              }),
              VirtualList(h, {
                label: t("positions.my_positions"),
                items: page.rows,
                getKey: positionsListRowKey,
                estimateSize: 68,
                maxHeight: "lg",
                grow: page._tag === "Ready",
                restore: h.props.visit?.anchor ?? null,
                renderItem: (row, _, visit) => {
                  if (row.kind === "section") {
                    return PositionsSectionHeader(h, t, row);
                  }
                  if (row.item.kind === "unmanaged") {
                    const unmanaged = row.item.position;
                    const exit =
                      sources.scope &&
                      prepareClosedMarketExit({
                        address: sources.scope.address,
                        // Review's page has them, and warns.
                        tokenBalances: null,
                        unmanaged,
                      });
                    return UnmanagedBalanceListItem(
                      h,
                      copy,
                      unmanaged,
                      exit
                        ? PositionsPageMessage.PressedClosedMarketExit({
                            review: exit,
                            visit,
                          })
                        : undefined
                    );
                  }
                  return row.item.kind === "borrow"
                    ? BorrowPositionListItem(h, copy, {
                        position: row.item.position,
                        onIntent: PositionsPageMessage.ApproachedPage({
                          page: "BorrowPosition",
                        }),
                        onOpen: PositionsPageMessage.PressedBorrowPosition({
                          visit,
                          marketId: row.item.position.id,
                        }),
                      })
                    : positionRowView(h, {
                        visit,
                        item: row.item.position,
                        sources,
                        configuration,
                        t,
                        locale,
                        presentation: {
                          showsMissingAmountPlaceholder: true,
                          showsRewardRate: true,
                        },
                      });
                },
              }),
              page._tag === "Empty" &&
                PositionsEmpty(h, {
                  t,
                  onStartEarning: PositionsPageMessage.PressedStartEarning(),
                })
            ),
          ];
      }
    };

    // Without a wallet there is nothing to sum up; the list asks to connect.
    if (page._tag === "Disconnected") {
      return Stack(h, { grow: true }).children(
        PositionsConnectWallet(h, t("positions.connect_wallet_prompt"))
      );
    }
    const { scope } = sources;
    // The summary over the list, 16px apart.
    const column = () => Stack(h, { gap: 16, grow: true });
    return Stack(h, { grow: true }).children(
      page._tag !== "Connecting" &&
        scope !== null &&
        LoadingRegion(h, {
          key: managePageRegionKey(scope),
          loading: managePageLoading(page, sources),
          fill: true,
          placeholder: () =>
            column().children(
              ManageSummarySkeleton(h, { t, locale }),
              PositionsSkeleton(h, t)
            ),
          content: () =>
            column().children(
              ManageSummary(
                h,
                { t, locale },
                manageSummary({
                  borrow: sources.borrow,
                  positions: sources.earn,
                  shownCampaignOf: sources.shownCampaignOf,
                  uncheckedYields: sources.completeness?.unchecked.count ?? 0,
                  yields: sources.yields,
                })
              ),
              Stack(h, { grow: true }).children(list())
            ),
        })
    );
  },
});

/** Dashboard's Manage page; the Dashboard Layout (28) mounts it. */
export const DashboardManagePage = Component.provide(
  ManagePageNoDeps,
  Layer.mergeAll(...positionsPageLayer)
);
