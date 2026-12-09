import { Layer } from "effect";
import { Component } from "effect/ui";

import { SplitView, Stack } from "../../../../ui/index.ts";
import { PositionPageHeader } from "../../../portfolio/views.ts";
import { resolvePositionDetailsPageLayout } from "../../model/hub.ts";
import {
  PositionDetailsDisclosure,
  PositionDetailsLoadFailed,
  PositionSummaryCard,
  positionOverview,
} from "../overview.ts";
import {
  positionDetailsPage,
  positionDetailsPageInit,
  positionDetailsPageLayer,
  PositionDetailsMessage,
  positionDetailsPageSubscriptions,
  positionDetailsPageUpdate,
} from "../position-details-page.ts";
import { positionDetailsSources } from "../position-details-source.ts";

/**
 * A position's own page in the Dashboard Layout, laid out as the Earn tab
 * is: its actions on the left, and on the right the position as cards: its
 * summary, its validators, its Campaign rewards, its Details and the
 * yield's facts. The trail back to the positions list always leads the
 * page; a page that failed to load shows the failure in the right pane
 * under it.
 */
export const PositionDetailsPageNoDeps = positionDetailsPage.make({
  init: positionDetailsPageInit,
  update: positionDetailsPageUpdate,
  subscriptions: positionDetailsPageSubscriptions,
  view: (h, model) => {
    const { t, language: locale } = h.reads.instance.translator;
    const sources = positionDetailsSources({
      props: h.props,
      queries: h.queries,
      now: model.now,
    });
    const overview = positionOverview({ sources, t, locale, now: model.now });
    const layout = resolvePositionDetailsPageLayout({
      flowActive: false,
      page: sources.page,
    });
    // The page leaves for the positions list.
    if (layout === "PositionLost") return Stack(h, { grow: true });

    const showsActions = layout === "Actions";
    // Off a flow the header names the position, so the trail stops at its
    // root, and back returns to the positions list.
    const head = PositionPageHeader(h, {
      key: "position-page-header",
      props: { back: "PositionsList", title: null },
    });
    // One side of the split view: its actions or its facts, 16px apart, the
    // gap between the right side's cards.
    const pane = () => Stack(h, { grow: true, gap: 16 });

    return SplitView(h, {
      secondaryLabel: t("split_view.details"),
      primary: showsActions ? pane().children(head) : undefined,
      secondary: pane().children(
        showsActions ? null : head,
        sources.page._tag === "Failed"
          ? PositionDetailsLoadFailed(h, {
              t,
              onRetry: PositionDetailsMessage.PressedRetry(),
            })
          : [
              PositionSummaryCard(h, {
                t,
                loading: sources.page._tag === "Loading",
                overview,
                earnedInfoOpen: model.earnedInfoOpen,
                onEarnedInfo: (open) =>
                  PositionDetailsMessage.ToggledEarnedInfo({ open }),
              }),
              PositionDetailsDisclosure(h, {
                t,
                locale,
                sources,
                overview,
                open: model.detailsOpen,
                reveal: model.reveal,
                onOpenChange: (open) =>
                  PositionDetailsMessage.ToggledDetails({ open }),
                onReveal: PositionDetailsMessage.PressedReveal(),
                onHide: PositionDetailsMessage.PressedHide(),
              }),
            ]
      ),
    });
  },
});

export const DashboardPositionDetailsPage = Component.provide(
  PositionDetailsPageNoDeps,
  Layer.mergeAll(...positionDetailsPageLayer)
);
