import { Layer } from "effect";
import { Component } from "effect/ui";

import { Stack } from "../../../../ui/index.ts";
import { PageContainer } from "../../../widget-shell/views.ts";
import {
  PositionDetailsDisclosure,
  PositionDetailsLoadFailed,
  PositionDetailsSkeleton,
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
 * A position's page in the Compact Layout, in the Dashboard's order: the
 * summary card, then the position's other cards, 16px apart as in the
 * Dashboard's details pane.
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

    const content = () => {
      switch (sources.page._tag) {
        case "Loading":
          return PositionDetailsSkeleton(h);
        case "Failed":
          return PositionDetailsLoadFailed(h, {
            t,
            onRetry: PositionDetailsMessage.PressedRetry(),
          });
        // The page leaves for the positions list.
        case "PositionLost":
          return null;
        case "Ready":
          return Stack(h, { grow: true, gap: 24 }).children(
            PositionSummaryCard(h, {
              t,
              loading: false,
              overview,
              earnedInfoOpen: model.earnedInfoOpen,
              onEarnedInfo: (open) =>
                PositionDetailsMessage.ToggledEarnedInfo({ open }),
            }),
            Stack(h, { gap: 16 }).children(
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
              })
            )
          );
      }
    };

    return PageContainer(h).children(content());
  },
});

export const CompactPositionDetailsPage = Component.provide(
  PositionDetailsPageNoDeps,
  Layer.mergeAll(...positionDetailsPageLayer)
);
