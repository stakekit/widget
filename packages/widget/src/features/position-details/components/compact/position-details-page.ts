import { Layer } from "effect";
import { Component } from "effect/ui";

import { LoadingRegion, Stack } from "../../../../ui/index.ts";
import { PageContainer } from "../../../widget-shell/views.ts";
import {
  PositionDetailsLoadFailed,
  PositionDetailsSkeleton,
  PositionNotUpToDate,
  PositionSummaryCard,
  positionOverview,
} from "../overview.ts";
import {
  positionDetailsPage,
  positionDetailsPageInit,
  positionDetailsPageLayer,
  PositionDetailsMessage,
  positionActionsOf,
  positionDetailsPageSubscriptions,
  positionDetailsPageUpdate,
  positionDetailsRegionKey,
} from "../position-details-page.ts";
import { positionDetailsSources } from "../position-details-source.ts";
import { PositionCards, PositionHeader } from "../position-sections.ts";

/**
 * A position's page in the Compact Layout, in the Dashboard's order: the
 * header, the summary card, the actions (exiting, entering further and the
 * pending actions), then the position's other cards, 16px apart as in the
 * Dashboard's details pane. The page loads in one Loading Region per
 * position and wallet owner.
 */
export const PositionDetailsPageNoDeps = positionDetailsPage.make({
  init: positionDetailsPageInit,
  update: positionDetailsPageUpdate,
  subscriptions: positionDetailsPageSubscriptions,
  view: (h, model) => {
    const { translator, configuration } = h.reads.instance;
    const { t, language: locale } = translator;
    const sources = positionDetailsSources({
      props: h.props,
      queries: h.queries,
      now: model.now,
    });
    const overview = positionOverview({ sources, t, locale, now: model.now });

    const content = () => {
      switch (sources.page._tag) {
        // The Loading Region's placeholder shows instead.
        case "Loading":
          return null;
        case "Failed":
          return PositionDetailsLoadFailed(h, {
            upToDate: sources.upToDate,
            t,
            onRetry: PositionDetailsMessage.PressedRetry(),
          });
        // The page leaves for the positions list.
        case "PositionLost":
          return null;
        case "Ready":
          return Stack(h, { grow: true, gap: 24 }).children(
            PositionHeader(h, { sources, configuration, translator }),
            PositionNotUpToDate(h, {
              t,
              upToDate: sources.upToDate,
              onRetry: PositionDetailsMessage.PressedRetry(),
            }),
            PositionSummaryCard(h, {
              t,
              overview,
              earnedInfoOpen: model.earnedInfoOpen,
              onEarnedInfo: (open) =>
                PositionDetailsMessage.ToggledEarnedInfo({ open }),
            }),
            positionActionsOf(
              h,
              h.props,
              model,
              h.reads.wallet,
              h.reads.draft,
              sources
            ),
            Stack(h, { gap: 16 }).children(
              ...PositionCards(h, {
                model,
                sources,
                overview,
                configuration,
                translator,
                wallet: h.reads.wallet,
              })
            )
          );
      }
    };

    return PageContainer(h).children(
      LoadingRegion(h, {
        key: positionDetailsRegionKey(h.props, h.reads.wallet, "page"),
        loading: sources.page._tag === "Loading",
        fill: true,
        placeholder: () => PositionDetailsSkeleton(h, t),
        content,
      })
    );
  },
});

export const CompactPositionDetailsPage = Component.provide(
  PositionDetailsPageNoDeps,
  Layer.mergeAll(...positionDetailsPageLayer)
);
