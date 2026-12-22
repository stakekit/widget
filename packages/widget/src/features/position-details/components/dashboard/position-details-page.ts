import { Layer } from "effect";
import { Component } from "effect/ui";

import {
  LoadingRegion,
  PaneTransition,
  SplitView,
  Stack,
} from "../../../../ui/index.ts";
import { PositionPageHeader } from "../../../portfolio/views.ts";
import { resolvePositionDetailsPageLayout } from "../../model/hub.ts";
import {
  PositionActionsSkeleton,
  PositionDetailsLoadFailed,
  PositionHeaderSkeleton,
  PositionNotUpToDate,
  PositionSummaryCard,
  PositionSummarySkeleton,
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
 * A position's own page in the Dashboard Layout, laid out as the Earn tab
 * is: its actions on the left, and on the right the position as cards: its
 * summary, its validators, its Campaign rewards, its Details and the
 * yield's facts. A flow started from an action runs its Review, Steps and
 * Complete in the left column (the `flow` slot) while the right keeps the
 * position. The trail back to the positions list always leads the page; a
 * page that failed to load shows the failure in the right pane under it.
 * The position's header with its actions, and its cards, load in a Loading
 * Region each, per position and wallet owner; the trail and a flow do not
 * wait for them.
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
    const { flowActive } = h.props;
    const layout = resolvePositionDetailsPageLayout({
      flowActive,
      page: sources.page,
    });
    // The page leaves for the positions list.
    if (layout === "PositionLost") return Stack(h, { grow: true });

    const showsActions = layout === "Actions";
    const loading = sources.page._tag === "Loading";
    // Off a flow the header names the position, so the trail stops at its
    // root. Off a flow, back returns to the positions list however the page
    // was reached; in a flow, it steps back through it to the position.
    const trail = PositionPageHeader(h, {
      key: "position-page-header",
      props: flowActive
        ? {
            back: "History",
            title: sources.integration?.metadata.name ?? null,
          }
        : { back: "PositionsList", title: null },
    });
    // One side of the split view: its actions or its facts, 16px apart, the
    // gap between the right side's cards.
    const pane = () => Stack(h, { grow: true, gap: 16 });
    const actions = () => Stack(h, { grow: true, gap: 32, justify: "between" });

    const actionsPane = () =>
      PaneTransition(h, {
        pageKey: flowActive ? "flow" : "actions",
        content: pane().children(
          trail,
          flowActive
            ? actions().children(h.slots.flow)
            : LoadingRegion(h, {
                key: positionDetailsRegionKey(
                  h.props,
                  h.reads.wallet,
                  "actions"
                ),
                loading,
                fill: true,
                placeholder: () =>
                  pane().children(
                    PositionHeaderSkeleton(h),
                    PositionActionsSkeleton(h, {
                      testId: "position-details-skeleton",
                    })
                  ),
                content: () =>
                  pane().children(
                    PositionHeader(h, { sources, configuration, translator }),
                    actions().children(
                      positionActionsOf(
                        h,
                        h.props,
                        model,
                        h.reads.wallet,
                        h.reads.draft,
                        sources,
                        "pane"
                      )
                    )
                  ),
              })
        ),
      });

    return SplitView(h, {
      secondaryLabel: t("split_view.details"),
      primary: showsActions ? actionsPane() : undefined,
      secondary: pane().children(
        !showsActions && [
          trail,
          PositionHeader(h, { sources, configuration, translator }),
        ],
        LoadingRegion(h, {
          key: positionDetailsRegionKey(h.props, h.reads.wallet, "overview"),
          loading,
          fill: true,
          placeholder: () => pane().children(PositionSummarySkeleton(h, t)),
          content: () =>
            pane().children(
              sources.page._tag === "Failed"
                ? PositionDetailsLoadFailed(h, {
                    upToDate: sources.upToDate,
                    t,
                    onRetry: PositionDetailsMessage.PressedRetry(),
                  })
                : [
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
                    ...PositionCards(h, {
                      model,
                      sources,
                      overview,
                      configuration,
                      translator,
                      wallet: h.reads.wallet,
                    }),
                  ]
            ),
        })
      ),
    });
  },
});

export const DashboardPositionDetailsPage = Component.provide(
  PositionDetailsPageNoDeps,
  Layer.mergeAll(...positionDetailsPageLayer)
);
