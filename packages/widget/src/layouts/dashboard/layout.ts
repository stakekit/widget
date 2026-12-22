import { Option } from "effect";
import { Command, Router } from "effect/ui";
import { Html } from "effect/ui/html";

import { isBorrowNetwork } from "../../domain/borrow/network.ts";
import type { WalletScopeKey } from "../../domain/wallet/wallet-scope.ts";
import { ExternalRequestsBanner } from "../../features/activity/pages.ts";
import { EarnCategories } from "../../features/earn/pages.ts";
import {
  completedMountAnimationStep,
  MountAnimationKey,
} from "../../features/mount-animation/index.ts";
import {
  type WidgetSection,
  widgetSectionOf,
} from "../../features/navigation/index.ts";
import { PendingActionsCount } from "../../features/portfolio/pages.ts";
import { geoBlockOf } from "../../features/preferences/views.ts";
import { trackEvent } from "../../features/tracking/views.ts";
import {
  type HeaderWalletControls,
  headerWalletControls,
  type WalletShare,
} from "../../features/wallet/index.ts";
import {
  DisconnectButton,
  WalletHeader,
  WalletKey,
} from "../../features/wallet/views.ts";
import { WidgetInstanceKey } from "../../features/widget-instance/index.ts";
import { canTrackExternalRequests } from "../../services/wallet/external-provider.ts";
import { walletScopeFromState } from "../../services/wallet/wallet-scope-adapter.ts";
import {
  Box,
  LoadingRegion,
  Skeleton,
  Stack,
  type TabOption,
  Tabs,
} from "../../ui/index.ts";
import {
  layoutFrame,
  LayoutProps,
  pendingActionsCountFor,
} from "../layout-frame.ts";
import { withoutBorrow } from "../layout-path.ts";
import { PreloadPage, retryPage, routeLoading } from "../lazy-pages.ts";
import { navigationFor, restoreScroll } from "../navigation-transition.ts";
import { isYieldFlow } from "../route-identity.ts";
import { DashboardRoute } from "../routes.ts";
import { tabPrefetchLanding, tabWarming } from "../tab-prefetch.ts";
import {
  DashboardMessage,
  DashboardModel,
  type DashboardTab,
} from "./model.ts";
import {
  dashboardPageKey,
  dashboardPages,
  dashboardWalletGuard,
  drawDashboardPage,
} from "./pages.ts";

const navigation = navigationFor<DashboardRoute>({
  routes: DashboardRoute,
  pageOf: (route) => dashboardPages[route._tag],
  guardOf: dashboardWalletGuard,
  // Changing one pane must not move its neighbour, even when stacked.
  resetWithinPage: false,
});

/** The wallet pills the tabs' row keeps a place for until they can show. */
type PendingWalletPills = Readonly<{ network: boolean; account: boolean }>;

/**
 * The wallet pills that may yet show: until the wallets start, and while a
 * wallet connects before it is on a network, a restored wallet's pills are
 * still to come. The configuration's hidden selectors get no place, nor
 * does a region the API refused: its Widget has no wallet to start.
 */
const pendingWalletPills = (
  wallet: WalletShare,
  configuration: Readonly<{
    hideChainSelector: boolean;
    hideAccountAndChainSelector: boolean;
  }>,
  geoBlocked: boolean
): PendingWalletPills => {
  const pending =
    !geoBlocked &&
    (!wallet.ready ||
      (wallet.connection.status === "connecting" &&
        wallet.connection.network === null));
  const account = pending && !configuration.hideAccountAndChainSelector;
  return { network: !configuration.hideChainSelector, account };
};

/**
 * The Dashboard Layout's wallet controls in one row: the network and
 * account pills, sized to the tabs' row, and the disconnect button, at the
 * end of the tabs' row. While the pills may yet show, skeleton pills of
 * their height keep their place; a settled wallet without controls leaves
 * nothing. Either way the tabs keep the width they take beside the
 * controls (`Tabs`' `trailing`), so they do not resize as the wallet starts.
 */
const dashboardHeader = <M>(
  h: Html.H<M>,
  controls: HeaderWalletControls,
  pending: PendingWalletPills
) => {
  const ready = controls.network || controls.account || controls.disconnect;
  if (!ready && !pending.account) return null;
  return LoadingRegion(h, {
    key: "dashboard-wallet",
    loading: !ready,
    placeholder: () =>
      Stack(h, { direction: "row", align: "center", gap: 8 })
        .attr("data-testid", "header-loading")
        .children(
          pending.network && Skeleton(h, { shape: "pill", width: "sm" }),
          Skeleton(h, { shape: "pill", width: "md" })
        ),
    content: () =>
      Stack(h, { direction: "row", align: "center", gap: 8 })
        .attr("data-testid", "header")
        .children(
          WalletHeader(h, { controls, size: "tabs" }),
          controls.disconnect && DisconnectButton(h, { key: "disconnect" })
        ),
  });
};

const tabLabelKeys = {
  earn: "tabs.earn",
  borrow: "tabs.borrow",
  manage: "tabs.manage",
  activity: "tabs.activity",
  stake: "tabs.stake",
  defi: "tabs.defi",
  rwa: "tabs.rwa",
} as const satisfies Record<DashboardTab, string>;

/** Where a section's tab leads. */
const sectionRoutes = {
  earn: DashboardRoute.Earn(),
  borrow: DashboardRoute.Borrow(),
  manage: DashboardRoute.Positions(),
  activity: DashboardRoute.Activity(),
} as const satisfies Record<WidgetSection, DashboardRoute>;

const isSection = (tab: DashboardTab): tab is WidgetSection =>
  Object.hasOwn(sectionRoutes, tab);

/**
 * Whether Borrow's markets gate tab warming: with Borrow on and the wallet
 * on a Borrow network, until they load.
 */
const awaitsBorrowMarkets = (
  borrowEnabled: boolean,
  scope: WalletScopeKey | null
) => borrowEnabled && scope !== null && isBorrowNetwork(scope.network);

/**
 * The Dashboard Layout's shell; see `CompactLayout`. Its tabs, a tab per
 * Yield Category when Earn groups yields by category, lead the frame, with
 * the wallet's controls at the end of their row. Each tab is a page; a
 * category tab opens Earn on its category once the navigation is accepted,
 * replaying Earn's entrance.
 */
export const DashboardLayoutNoDeps = Html.component({
  name: "DashboardLayout",
  props: LayoutProps,
  model: DashboardModel,
  message: DashboardMessage,
  reads: {
    mountAnimation: MountAnimationKey,
    instance: WidgetInstanceKey,
    wallet: {
      provider: WalletKey,
      onChange: ({ connection }) =>
        DashboardMessage.ChangedWallet({
          scope: walletScopeFromState(connection),
        }),
    },
  },
}).make({
  init: ($) => {
    const route = navigation.startOn(
      Option.getOrElse(DashboardRoute.parse($.props.initialPath), () =>
        DashboardRoute.Earn()
      ),
      $.props.walletScope
    );
    return {
      ...navigation.initial(
        route,
        $.props.walletScope,
        dashboardPageKey(route, 0)
      ),
      retries: { page: false, flow: false },
      categories: { available: [], empty: false, selected: null },
      pendingCategory: null,
      earnVisit: 0,
      leavingFlow: null,
      earnFlowIntake:
        route._tag === "EarnReview" ? (route.search.intake ?? null) : null,
      pendingActions: null,
      earnTokensReady: false,
      borrowMarketsReady: false,
    };
  },
  update: {
    ChangedRoute: ($, { route }) => {
      // Borrow off keeps no Borrow route (mount-fixed, so none is open).
      const fallback = $.reads.instance.configuration.borrowEnabled
        ? null
        : withoutBorrow(route);
      if (fallback !== null) {
        return $.run(
          Router.replace(DashboardRoute, fallback).pipe(Command.asNoop)
        );
      }
      // An accepted category tab opens Earn anew and asks for its category
      // once: a route that went on naming it would hide the tab's next press,
      // and Back would ask again.
      const category =
        route._tag === "Earn" ? (route.search.category ?? null) : null;
      if (category !== null) {
        const earn = DashboardRoute.Earn();
        const earnVisit = $.model.earnVisit + 1;
        return navigation
          .change(
            $,
            earn,
            {
              // Earn reports a change only: its own category is never pending.
              pendingCategory:
                category === $.model.categories.selected ? null : category,
              earnVisit,
              leavingFlow: null,
            },
            dashboardPageKey(earn, earnVisit)
          )
          .run(
            Router.patchSearch(DashboardRoute, earn, {
              category: undefined,
            }).pipe(Command.asNoop)
          );
      }
      const previous = $.model.route;
      const returning =
        dashboardPages[previous._tag] === dashboardPages[route._tag] &&
        isYieldFlow(previous) &&
        !isYieldFlow(route);
      return navigation.change(
        $,
        route,
        {
          leavingFlow: returning ? previous : null,
          earnFlowIntake:
            route._tag === "EarnReview"
              ? (route.search.intake ?? null)
              : $.model.earnFlowIntake,
        },
        dashboardPageKey(route, $.model.earnVisit)
      );
    },
    OpenedPosition: navigation.openedPosition,
    CapturedScroll: navigation.capturedScroll,
    ChangedWallet: ($, { scope }) => navigation.walletChanged($, scope),
    // Dashboard Earn has no Earn page step: the frame's opening ends it.
    RevealedFrame: ($) =>
      $.send(MountAnimationKey, completedMountAnimationStep("all")),
    ExitedPages: ($) =>
      navigation.exited(
        $,
        $.reads.instance.configuration.disableAutoScrollToTop,
        dashboardPageKey($.model.route, $.model.earnVisit)
      ),
    ApproachedTab: ($, { tab }) =>
      $.run(
        PreloadPage.make({ page: tab, layout: "Dashboard" }).pipe(
          Command.asNoop
        )
      ),
    RetriedPage: ($, { slot }) =>
      $.evolve({ retries: retryPage($.model.retries, slot) }),
    SelectedTab: ($, { tab }) =>
      $.run(trackEvent("Tab clicked", { selected: tab })).run(
        Router.push(
          DashboardRoute,
          isSection(tab)
            ? sectionRoutes[tab]
            : DashboardRoute.Earn({ search: { category: tab } })
        ).pipe(Command.asNoop)
      ),
    EarnTookCategory: ($, { category }) =>
      category === $.model.pendingCategory
        ? $.evolve({ pendingCategory: null })
        : $.model,
    ResolvedCategories: ($, { categories }) =>
      $.evolve({
        categories,
        pendingCategory:
          categories.selected === $.model.pendingCategory
            ? null
            : $.model.pendingCategory,
      }),
    CountedPendingActions: ($, { scope, count }) =>
      count === pendingActionsCountFor($.model.pendingActions, scope)
        ? $.model
        : $.evolve({ pendingActions: { scope, count } }),
    EarnTokensReady: ($) =>
      $.model.earnTokensReady ? $.model : $.evolve({ earnTokensReady: true }),
    BorrowMarketsReady: ($) =>
      $.model.borrowMarketsReady
        ? $.model
        : $.evolve({ borrowMarketsReady: true }),
  },
  subscriptions: ({ model, props }) => [
    Router.subscription(DashboardRoute, model.route, (route) =>
      DashboardMessage.ChangedRoute({ route })
    ),
    routeLoading("Dashboard", model.route._tag),
    ...tabWarming({
      borrowEnabled: props.borrowEnabled,
      scope: props.walletScope ?? undefined,
      tracksExternalRequests: props.tracksExternalRequests,
      earnTokensReady: model.earnTokensReady,
      borrowMarketsReady:
        model.borrowMarketsReady ||
        !awaitsBorrowMarkets(props.borrowEnabled, props.walletScope),
      landing: tabPrefetchLanding(DashboardRoute.printPath(model.route)),
    }),
  ],
  view: (h, model) => {
    const { route } = model;
    const { mountAnimation, instance, wallet } = h.reads;
    const { configuration, translator } = instance;
    const { t } = translator;
    const section = widgetSectionOf(route._tag);
    // Without a category to show, one tab keeps Earn's empty state in reach.
    const grouping =
      configuration.earnCategoryGrouping && !model.categories.empty;
    const category = model.pendingCategory ?? model.categories.selected;
    const earnTab: DashboardTab =
      grouping && category !== null ? category : "earn";
    const selectedTab: DashboardTab = section === "earn" ? earnTab : section;
    const earnTabs: ReadonlyArray<DashboardTab> = grouping
      ? model.categories.available
      : ["earn"];
    const pendingActionsCount = pendingActionsCountFor(
      model.pendingActions,
      h.props.walletScope
    );
    const tabs: ReadonlyArray<TabOption<DashboardTab>> = [
      ...earnTabs.map((tab) => ({ value: tab, label: t(tabLabelKeys[tab]) })),
      ...(configuration.borrowEnabled
        ? [{ value: "borrow" as const, label: t(tabLabelKeys.borrow) }]
        : []),
      {
        value: "manage",
        label: t(tabLabelKeys.manage),
        separated:
          grouping &&
          (model.categories.available.length > 0 ||
            configuration.borrowEnabled),
        count: pendingActionsCount,
        countLabel: t("positions.attention_count", {
          count: pendingActionsCount,
        }),
      },
      { value: "activity", label: t(tabLabelKeys.activity) },
    ];
    return layoutFrame(h, h.props, {
      width: "wide",
      layout: "Dashboard",
      path: DashboardRoute.printPath(route),
      page: dashboardPageKey(route, model.earnVisit),
      restoreScroll: restoreScroll(model, configuration.disableAutoScrollToTop),
      mountAnimation,
      initParams: instance.initParams,
      header: Box(h)
        .attr("data-testid", "tabs-section")
        .children(
          Tabs(h, {
            tabs,
            value: selectedTab,
            onChange: (tab) => DashboardMessage.SelectedTab({ tab }),
            onIntent: (tab) => {
              if (!isSection(tab) || tab === "earn") return undefined;
              return DashboardMessage.ApproachedTab({
                tab: sectionRoutes[tab]._tag,
              });
            },
            label: t("shared.widget_sections"),
            trailing: dashboardHeader(
              h,
              headerWalletControls({
                placement: "tabs",
                wallet,
                configuration,
              }),
              pendingWalletPills(
                wallet,
                configuration,
                instance.geoBlock !== false
              )
            ),
          }),
          EarnCategories(h, {
            key: "earn-categories",
            onEmit: {
              Resolved: ({ categories }) =>
                DashboardMessage.ResolvedCategories({ categories }),
            },
          }),
          PendingActionsCount(h, {
            key: "pending-actions",
            onEmit: {
              Counted: ({ scope, count }) =>
                DashboardMessage.CountedPendingActions({ scope, count }),
            },
          }),
          // Only a host wallet that tracks its requests has any.
          canTrackExternalRequests(configuration.externalProviders) &&
            ExternalRequestsBanner(h, {
              key: "external-requests",
              props: { onActivity: section === "activity" },
            })
        ),
      onRevealed: DashboardMessage.RevealedFrame(),
      onExitComplete: DashboardMessage.ExitedPages(),
      drawPage: drawDashboardPage(
        h,
        model,
        translator,
        h.props.walletScope,
        tabLabelKeys[earnTab],
        wallet.unavailable ? geoBlockOf(instance.geoBlock) : null
      ),
    });
  },
});
