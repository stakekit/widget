import { Record as Records } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { WalletScopeKey } from "../../domain/wallet/wallet-scope.ts";
import type { EnterReviewIntake } from "../../domain/yield-flow/enter-review-intake.ts";
import { DashboardEarnPage } from "../../features/earn/pages.ts";
import type { TransactionFlowTrail } from "../../features/transaction-flow/views.ts";
import type { YieldCategorySchema } from "../../services/navigation/routes.ts";
import type { Translator } from "../../services/translation/widget-translation.ts";
import {
  BorrowPage,
  BorrowPositionPage,
  DashboardActivityPage,
  DashboardManagePage,
  DashboardPositionDetailsPage,
  type LazyPageOptions,
  lazyPageOptions,
  yieldFlowPage,
} from "../lazy-pages.ts";
import { positionsPageKey } from "../return-scroll.ts";
import {
  activityActionOf,
  borrowPositionOf,
  isBorrowEntryFlow,
  positionOf,
  routeIdentities,
} from "../route-identity.ts";
import { DashboardRoute } from "../routes.ts";
import { DashboardMessage, type DashboardModel } from "./model.ts";

// A flow runs beside the surface that started it, without replacing the page.
const surfacePages = {
  earn: "earn",
  positions: "manage",
  position: "position-details",
  activity: "activity",
  borrow: "borrow",
  market: "borrow-position",
} as const;

export const dashboardPages = Records.map(
  routeIdentities,
  ({ surface }) => surfacePages[surface]
);

const guards = {
  earn: { group: "earn", fallback: DashboardRoute.Earn() },
  position: { group: "position", fallback: DashboardRoute.Positions() },
  action: { group: "action", fallback: DashboardRoute.Activity() },
  borrow: { group: "borrow", fallback: DashboardRoute.Borrow() },
};

export const dashboardWalletGuard = (tag: DashboardRoute["_tag"]) => {
  const { guard } = routeIdentities[tag];
  return guard === null ? undefined : guards[guard];
};

export const disabledBorrowFallback = (route: DashboardRoute) => {
  switch (routeIdentities[route._tag].surface) {
    case "borrow":
      return DashboardRoute.Earn();
    case "market":
      return DashboardRoute.Positions();
    default:
      return null;
  }
};

/**
 * The Dashboard page a route shows: its page from the route table, Earn's
 * under the count of its category openings, each a new page.
 */
export const dashboardPageKey = (route: DashboardRoute, earnVisit: number) => {
  const page = dashboardPages[route._tag];
  return page === "earn" ? `earn:${earnVisit}` : page;
};

/** A Dashboard page, with what each of its pages needs. */
type DashboardPage = View.Input<
  DashboardMessage,
  View.Requirements<
    | ReturnType<typeof BorrowPage<DashboardMessage>>
    | ReturnType<typeof BorrowPositionPage<DashboardMessage>>
    | ReturnType<typeof dashboardPositionPage>
    | ReturnType<typeof dashboardEarnPage>
    | ReturnType<typeof dashboardActivityPage>
    | ReturnType<typeof DashboardManagePage<DashboardMessage>>
  >
>;

/**
 * A position's page in the Dashboard Layout, with the flow its route runs
 * in its left column.
 */
const dashboardPositionPage = (
  h: Html.H<DashboardMessage>,
  pageOptions: LazyPageOptions<DashboardMessage>,
  route: DashboardRoute,
  owner: WalletScopeKey | null,
  leavingFlow: DashboardRoute | null
) => {
  const position = positionOf(route);
  return (
    position !== null &&
    DashboardPositionDetailsPage(h, {
      ...pageOptions(
        `position:${position.integrationId}/${position.balanceId}`,
        "split_view.details"
      ),
      props: position,
      slots: {
        flow: yieldFlowPage(h, pageOptions, leavingFlow ?? route, owner, {
          trail: null,
        }),
      },
    })
  );
};

/**
 * The Earn tab: the form beside the details of its selection, or, on an
 * Earn flow's route, the flow beside the details of what it executes
 * against, under a trail back to the tab it started from.
 */
const dashboardEarnPage = (
  h: Html.H<DashboardMessage>,
  pageOptions: LazyPageOptions<DashboardMessage>,
  {
    route,
    owner,
    intake,
    trail,
    leavingFlow,
    selectedCategory,
  }: Readonly<{
    route: DashboardRoute;
    owner: WalletScopeKey | null;
    intake: EnterReviewIntake | null;
    trail: TransactionFlowTrail;
    leavingFlow: DashboardRoute | null;
    selectedCategory: typeof YieldCategorySchema.Type | null;
  }>
) =>
  DashboardEarnPage(h, {
    key: "earn-form",
    // The header observes the active category even while the form is absent.
    // A remount has no catalog yet, so it cannot distinguish a return from
    // choosing a different category (which should reset the amount).
    category:
      route._tag === "Earn" && route.search.category !== selectedCategory
        ? (route.search.category ?? null)
        : null,
    review: route._tag === "Earn" ? undefined : { intake },
    flow: yieldFlowPage(h, pageOptions, leavingFlow ?? route, owner, { trail }),
    onTokensReady: DashboardMessage.EarnTokensReady(),
  });

/**
 * The Activity tab: once the wallet has activity, the list beside the
 * selected action's details, the newest by default; else the list alone.
 */
const dashboardActivityPage = (
  h: Html.H<DashboardMessage>,
  pageOptions: LazyPageOptions<DashboardMessage>,
  route: DashboardRoute,
  owner: WalletScopeKey | null
) => {
  return DashboardActivityPage(h, {
    ...pageOptions("activity", "activity.loading"),
    props: { action: activityActionOf(route), owner, trail: "tabs.activity" },
  });
};

export const drawDashboardPage = (
  h: Html.H<DashboardMessage>,
  model: DashboardModel,
  translator: Translator,
  owner: WalletScopeKey | null,
  trail: TransactionFlowTrail
) => {
  const pageOptions = lazyPageOptions(h, translator, model.retries, (slot) =>
    DashboardMessage.RetriedPage({ slot })
  );
  return (key: string): DashboardPage => {
    const shown = model.pageRoutes[key] ?? model.route;
    switch (dashboardPages[shown._tag]) {
      case "earn":
        return dashboardEarnPage(h, pageOptions, {
          route: shown,
          owner,
          intake: model.earnFlowIntake,
          trail,
          leavingFlow: model.leavingFlow,
          selectedCategory: model.categories.selected,
        });
      case "manage":
        return DashboardManagePage(h, {
          ...pageOptions(
            positionsPageKey(model.saved.owner),
            "positions.loading"
          ),
          props: { visit: model.saved.visit },
          onEmit: { OpenedPosition: DashboardMessage.OpenedPosition },
        });
      case "activity":
        return dashboardActivityPage(h, pageOptions, shown, owner);
      case "borrow":
        return BorrowPage(h, {
          ...pageOptions("borrow-page", "tabs.borrow"),
          props: { flow: isBorrowEntryFlow(shown) ? shown : null },
          onEmit: {
            MarketsReady: () => DashboardMessage.BorrowMarketsReady(),
          },
        });
      case "position-details":
        return dashboardPositionPage(
          h,
          pageOptions,
          shown,
          owner,
          model.leavingFlow
        );
      case "borrow-position": {
        const borrowPosition = borrowPositionOf(shown);
        return (
          borrowPosition !== null &&
          BorrowPositionPage(h, {
            ...pageOptions(
              `borrow-position:${borrowPosition.marketId}`,
              "split_view.details"
            ),
            props: borrowPosition,
          })
        );
      }
    }
  };
};
