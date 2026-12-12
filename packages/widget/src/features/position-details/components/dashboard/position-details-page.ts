import { Layer } from "effect";
import { Component } from "effect/ui";

import { PaneTransition, SplitView, Stack } from "../../../../ui/index.ts";
import { PositionPageHeader } from "../../../portfolio/views.ts";
import { resolvePositionDetailsPageLayout } from "../../model/hub.ts";
import {
  PositionDetailsLoadFailed,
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
    // Off a flow the header names the position, so the trail stops at its
    // root. Off a flow, back returns to the positions list however the page
    // was reached; in a flow, it steps back through it to the position.
    const head = [
      PositionPageHeader(h, {
        key: "position-page-header",
        props: flowActive
          ? {
              back: "History",
              title: sources.integration?.metadata.name ?? null,
            }
          : { back: "PositionsList", title: null },
      }),
      !flowActive && PositionHeader(h, { sources, configuration, translator }),
    ];
    // One side of the split view: its actions or its facts, 16px apart, the
    // gap between the right side's cards.
    const pane = () => Stack(h, { grow: true, gap: 16 });

    const actionsPane = () =>
      PaneTransition(h, {
        pageKey: flowActive ? "flow" : "actions",
        content: pane().children(
          ...head,
          Stack(h, { grow: true, gap: 32, justify: "between" }).children(
            flowActive
              ? h.slots.flow
              : positionActionsOf(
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
      });

    return SplitView(h, {
      secondaryLabel: t("split_view.details"),
      primary: showsActions ? actionsPane() : undefined,
      secondary: pane().children(
        ...(showsActions ? [] : head),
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
    });
  },
});

export const DashboardPositionDetailsPage = Component.provide(
  PositionDetailsPageNoDeps,
  Layer.mergeAll(...positionDetailsPageLayer)
);
