import { Record as Records } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { WalletScopeKey } from "../../domain/wallet/wallet-scope.ts";
import { ExternalRequestsBanner } from "../../features/activity/pages.ts";
import { CompactEarnPage } from "../../features/earn/pages.ts";
import {
  type DetailsTab,
  detailsTabOf,
} from "../../features/navigation/index.ts";
import { PendingActionsCount } from "../../features/portfolio/pages.ts";
import { type GeoBlock, RegionGate } from "../../features/preferences/pages.ts";
import type { WidgetInstanceShare } from "../../features/widget-instance/index.ts";
import { CompactTabs } from "../../features/widget-shell/pages.ts";
import { MountAnimatedPage } from "../../features/widget-shell/views.ts";
import { canTrackExternalRequests } from "../../services/wallet/external-provider.ts";
import { pendingActionsCountFor } from "../layout-frame.ts";
import {
  ActivityActionPage,
  ActivityPage,
  CompactPositionDetailsPage,
  CompactPositionsPage,
  lazyPageOptions,
  yieldFlowPage,
} from "../lazy-pages.ts";
import { positionsPageKey } from "../return-scroll.ts";
import {
  activityActionOf,
  positionOf,
  yieldIdentities,
} from "../route-identity.ts";
import { CompactRoute } from "../routes.ts";
import { CompactMessage, type CompactModel } from "./model.ts";

/** The tabs share one page; every Transaction Flow takes the whole frame. */
export const compactPages = Records.map(
  yieldIdentities,
  ({ surface, flow }, tag) => {
    if (flow !== null) return `flow:${flow}` as const;
    if (surface === "position") return "position-details";
    if (tag === "ActivityBorrowAction") return "activity-borrow-action";
    return "tabs";
  }
);

const yieldGuard = { group: "yield", fallback: CompactRoute.Earn() };
const actionGuard = { group: "action", fallback: CompactRoute.Activity() };

export const compactWalletGuard = (tag: CompactRoute["_tag"]) => {
  const { guard } = yieldIdentities[tag];
  if (guard === null) return undefined;
  return guard === "action" ? actionGuard : yieldGuard;
};

export const tabRoutes = {
  earn: CompactRoute.Earn(),
  positions: CompactRoute.Positions(),
  activity: CompactRoute.Activity(),
} as const satisfies Record<DetailsTab, CompactRoute>;

/** The page each tab reports as its page view. */
const tabPageViews = {
  earn: "Earn",
  positions: "Positions",
  activity: "Activity",
} as const satisfies Record<DetailsTab, string>;

export const drawCompactPage = (
  h: Html.H<CompactMessage>,
  { route, firstTab, pendingActions, pageRoutes, retries, saved }: CompactModel,
  { configuration, translator }: WidgetInstanceShare,
  owner: WalletScopeKey | null,
  /** The block that left the Widget without a wallet; null without one. */
  regionBlock: GeoBlock | null
) => {
  const pageOptions = lazyPageOptions(h, translator, retries, (slot) =>
    CompactMessage.RetriedPage({ slot })
  );
  const tabPage = (shown: CompactRoute, selected: DetailsTab) => {
    const first =
      firstTab === shown._tag && !configuration.mountAnimationStartsFinished;
    const page = (() => {
      switch (selected) {
        case "earn":
          return CompactEarnPage(h, {
            onTokensReady: CompactMessage.EarnTokensReady(),
          });
        case "positions":
          return CompactPositionsPage(h, {
            ...pageOptions(positionsPageKey(saved.owner), "positions.loading"),
            props: { visit: saved.visit },
            onEmit: { OpenedPosition: CompactMessage.OpenedPosition },
          });
        case "activity":
          return ActivityPage(h, pageOptions("activity", "activity.loading"));
      }
    })();
    return MountAnimatedPage(h, {
      mountAnimationFinished: !first,
      still: configuration.disableInitLayoutAnimation,
      onEntered:
        selected === "earn" ? CompactMessage.EnteredEarnPage() : undefined,
    })
      .key(selected)
      .children(
        RegionGate(h, {
          key: "region",
          props: { blocked: regionBlock, page: tabPageViews[selected] },
          slots: { page },
        })
      );
  };
  const tabsPage = (shown: CompactRoute) => {
    const shownTab = detailsTabOf(shown._tag);
    return (
      shownTab !== null && [
        PendingActionsCount(h, {
          key: "pending-actions",
          onEmit: {
            Counted: ({ scope, count }) =>
              CompactMessage.CountedPendingActions({ scope, count }),
          },
        }),
        // Only a host wallet that tracks its requests has any.
        canTrackExternalRequests(configuration.externalProviders) &&
          ExternalRequestsBanner(h, {
            key: "external-requests",
            props: { onActivity: shownTab === "activity" },
          }),
        CompactTabs(h, {
          translator,
          selected: shownTab,
          pendingActionsCount: pendingActionsCountFor(pendingActions, owner),
          onSelect: (selected) => CompactMessage.SelectedTab({ tab: selected }),
          onIntent: (target) =>
            target === "earn"
              ? undefined
              : CompactMessage.ApproachedTab({ tab: tabRoutes[target]._tag }),
          page: tabPage(shown, shownTab),
        }),
      ]
    );
  };
  const positionPage = (shown: CompactRoute) => {
    const position = positionOf(shown);
    return (
      position !== null &&
      CompactPositionDetailsPage(h, {
        ...pageOptions(
          `position:${position.integrationId}/${position.balanceId}`,
          "split_view.details"
        ),
        props: position,
      })
    );
  };
  const activityActionPage = (shown: CompactRoute) => {
    const action = activityActionOf(shown);
    if (action === null) return null;
    const { target } = action;
    const key =
      target._tag === "yield"
        ? `activity:${target.actionId}`
        : `activity-borrow:${target.actionId}`;
    return ActivityActionPage(h, {
      ...pageOptions(key, "activity.loading"),
      props: { ...action, owner },
    });
  };

  return (
    page: string
  ): View.Input<
    CompactMessage,
    View.Requirements<
      readonly [
        ReturnType<typeof tabsPage>,
        ReturnType<typeof positionPage>,
        ReturnType<typeof yieldFlowPage<CompactMessage>>,
        ReturnType<typeof activityActionPage>,
      ]
    >
  > => {
    const shown = pageRoutes[page] ?? route;
    switch (page) {
      case "tabs":
        return tabsPage(shown);
      case "position-details":
        return positionPage(shown);
      case "flow:Earn":
      case "flow:PositionStake":
      case "flow:PositionExit":
      case "flow:PositionManage":
        return yieldFlowPage(h, pageOptions, shown, owner);
      case "flow:YieldActionContinuation":
      case "activity-borrow-action":
        return activityActionPage(shown);
      default:
        return null;
    }
  };
};
