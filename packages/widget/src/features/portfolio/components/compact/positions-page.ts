import { Layer } from "effect";
import { Component } from "effect/ui";

import { toPresentable } from "../../../../shared/effect/async-result.ts";
import {
  Box,
  LoadingRegion,
  Stack,
  VirtualList,
} from "../../../../ui/index.ts";
import { ChainPickerSlot } from "../../../wallet/views.ts";
import { earnPositionKey, inVisitOrder } from "../../model/positions-list.ts";
import { derivePositionsPageState } from "../../model/positions-page.ts";
import { manageSummary } from "../../model/summary.ts";
import { ManageSummary, ManageSummarySkeleton } from "../manage-summary.ts";
import { positionRowView } from "../position-row-view.ts";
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
  EarnPositionsNotices,
  managePageLoading,
  managePageRegionKey,
  PositionsConnectWallet,
  PositionsEmpty,
  PositionsLoadFailed,
  PositionsSkeleton,
} from "../positions-states.ts";
import { RevealBalancesHeader } from "../reveal-balances.ts";

/**
 * Compact's Manage tab: the summary over the Earn positions, the
 * `chain-picker` slot and the list, which load together in one Loading
 * Region per wallet owner. It keeps the last loaded positions over a failed
 * refetch without reporting it, and says which yields it couldn't check.
 */
export const PositionsPageNoDeps = positionsPage.make({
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
    const earn = toPresentable(sources.earn);
    const page = derivePositionsPageState({
      connection: sources.connection,
      complete: sources.completeness?.complete ?? false,
      reportsPartialFailure: false,
      rows: earn._tag === "Ready" ? earn.value : [],
      sources: { borrow: null, earn },
    });
    const copy = { t, locale };
    // The summary row, its figures or their stand-ins.
    const summaryRow = () => Box(h, { paddingBlock: 8 });

    const notices = EarnPositionsNotices(h, {
      completeness: sources.completeness,
      t,
      locale,
      onRetry: PositionsPageMessage.PressedRetry(),
    });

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
          return Stack(h, { grow: true }).children(
            ChainPickerSlot(h, {
              key: "chain-picker",
              props: { networkInHeader: false },
            }),
            RevealBalancesHeader(h, {
              t,
              sources,
              reveal: model.reveal,
              onReveal: PositionsPageMessage.PressedReveal(),
              onHide: PositionsPageMessage.PressedHide(),
            }),
            notices && Box(h, { paddingBlock: 4 }).children(notices),
            page._tag === "Empty" &&
              PositionsEmpty(h, {
                t,
                onStartEarning: PositionsPageMessage.PressedStartEarning(),
              }),
            VirtualList(h, {
              label: t("positions.title"),
              items: inVisitOrder(
                page.rows,
                h.props.visit?.order,
                earnPositionKey
              ),
              getKey: earnPositionKey,
              estimateSize: 68,
              maxHeight: "lg",
              restore: h.props.visit?.anchor ?? null,
              renderItem: (item, _, visit) =>
                positionRowView(h, {
                  item,
                  visit,
                  sources,
                  configuration,
                  t,
                  locale,
                  presentation: {
                    showsMissingAmountPlaceholder: false,
                    showsRewardRate: false,
                  },
                }),
            })
          );
      }
    };

    if (page._tag === "Disconnected") {
      return Stack(h, { grow: true }).children(
        PositionsConnectWallet(h, t("positions.connect_wallet_manage"))
      );
    }
    const { scope } = sources;
    return Stack(h, { grow: true }).children(
      // Every state with a wallet sums up its positions, as Dashboard does.
      page._tag !== "Connecting" &&
        scope !== null &&
        LoadingRegion(h, {
          key: managePageRegionKey(scope),
          loading: managePageLoading(page, sources),
          fill: true,
          placeholder: () => [
            summaryRow().children(ManageSummarySkeleton(h, copy)),
            PositionsSkeleton(h, t),
          ],
          content: () => [
            summaryRow().children(
              ManageSummary(
                h,
                copy,
                manageSummary({
                  borrow: sources.borrow,
                  positions: sources.earn,
                  shownCampaignOf: sources.shownCampaignOf,
                  uncheckedYields: sources.completeness?.unchecked.count ?? 0,
                  yields: sources.yields,
                })
              )
            ),
            list(),
          ],
        })
    );
  },
});

export const CompactPositionsPage = Component.provide(
  PositionsPageNoDeps,
  Layer.mergeAll(...positionsPageLayer)
);
