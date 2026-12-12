import { Effect, Layer, Option, Schema } from "effect";
import { Command, Component, Router, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { isBorrowNetwork } from "../domain/borrow/network.ts";
import {
  type WalletScopeKey,
  WalletScopeKeySchema,
} from "../domain/wallet/wallet-scope.ts";
import { EnterReviewIntake } from "../domain/yield-flow/enter-review-intake.ts";
import type { BorrowFlowRoute } from "../features/borrow-transaction-flow/views.ts";
import {
  CompactEarnPage,
  DashboardEarnPage,
  EarnCategories,
} from "../features/earn/pages.ts";
import {
  completedMountAnimationStep,
  MountAnimationKey,
} from "../features/mount-animation/index.ts";
import {
  type DetailsTab,
  detailsTabOf,
  type WidgetSection,
  widgetSectionOf,
} from "../features/navigation/index.ts";
import { PendingActionsCount } from "../features/portfolio/pages.ts";
import { trackEvent } from "../features/tracking/views.ts";
import type { TransactionFlowTrail } from "../features/transaction-flow/views.ts";
import {
  type HeaderWalletControls,
  headerWalletControls,
} from "../features/wallet/index.ts";
import {
  DisconnectButton,
  WalletHeader,
  WalletKey,
} from "../features/wallet/views.ts";
import { WidgetInstanceKey } from "../features/widget-instance/index.ts";
import { CompactHeader, CompactTabs } from "../features/widget-shell/pages.ts";
import { MountAnimatedPage } from "../features/widget-shell/views.ts";
import type { YieldFlowRoute } from "../features/yield-transaction-flow/pages.ts";
import type { InitParams } from "../services/config/init-params.ts";
import {
  HostWindow,
  widgetRouterLayer,
} from "../services/navigation/router.ts";
import { YieldCategorySchema } from "../services/navigation/routes.ts";
import type { Translator } from "../services/translation/widget-translation.ts";
import { walletScopeFromState } from "../services/wallet/wallet-scope-adapter.ts";
import {
  Box,
  PageTransition,
  Stack,
  type TabOption,
  Tabs,
  WidgetFrame,
} from "../ui/index.ts";
import {
  ActivityActionPage,
  ActivityPage,
  BorrowPage,
  BorrowPositionPage,
  CompactPositionDetailsPage,
  CompactPositionsPage,
  DashboardActivityPage,
  DashboardManagePage,
  DashboardPositionDetailsPage,
  type LazyPageOptions,
  lazyPageOptions,
  PageIntents,
  PageRetries,
  PageSlot,
  PreloadPage,
  retryPage,
  routeLoading,
  TabIntent,
  YieldFlow,
} from "./lazy-pages.ts";
import {
  CaptureScroll,
  emptyScroll,
  positionsPageKey,
  ReturnScroll,
  scrollDeparture,
  scrollForOwner,
  scrollMessages,
  scrollOnRoute,
  type WindowPosition,
  windowReturn,
} from "./return-scroll.ts";
import { compactPages, dashboardPages } from "./route-tables.ts";
import {
  CompactRoute,
  DashboardRoute,
  disabledBorrowFallback,
} from "./routes.ts";
import { shellOwners } from "./shell-owners.ts";
import { tabPrefetchLanding, tabWarming } from "./tab-prefetch.ts";
import {
  compactWalletGuards,
  dashboardWalletGuards,
  guardWalletScope,
  sameWalletGuard,
} from "./wallet-scope-guard.ts";

const LayoutProps = Schema.Struct({
  /** The first route of the Widget Instance (the `tab` init param). */
  initialPath: Schema.String,
  /** Whether the frame grows open on mount (the mount animation). */
  revealOnMount: Schema.Boolean,
  /** The frame footer's copy: "Powered by" and the brand. */
  poweredByLabel: Schema.String,
  brandName: Schema.String,
  /** The connected wallet's scope, whose tabs the Layout warms. */
  walletScope: Schema.NullOr(WalletScopeKeySchema),
  /**
   * Borrow is on (mount-fixed): a wide Layout warms Activity with Borrow's
   * actions, once Borrow's markets load.
   */
  borrowEnabled: Schema.Boolean,
});

/**
 * Resets the window's scroll after a navigation, as today, once the next
 * page is in place: a page that has not left yet never moves.
 */
export class ScrollToTop extends Command.Service<ScrollToTop>()(
  "@stakekit/widget/layouts/ScrollToTop"
) {
  static readonly layer = this.toLayer(
    Effect.map(
      HostWindow,
      (window) => () => Effect.sync(() => window.scrollTo(0, 0))
    )
  );
}

const ScrollReset = Schema.Literals(["idle", "pending", "restore"]);

/** Both layouts wait for the outgoing page to leave before moving the host. */
const scrollAfterExit = (
  model: Readonly<{
    scroll: typeof ScrollReset.Type;
    saved: typeof ReturnScroll.Type;
    route: DashboardRoute;
  }>,
  disabled: boolean
) => {
  if (model.scroll !== "pending") return model.scroll;
  if (disabled) return "idle";
  return windowReturn(model.saved, model.route) === null ? "reset" : "restore";
};

/**
 * What a Layout does on a route change, shared by both Layouts: it resets
 * the scroll once the next page is in place, unless the host turned it off,
 * and a first page other than Earn has no Earn step in the mount animation.
 */
const changedRoute = <R extends DashboardRoute>(
  $: Readonly<{
    model: Readonly<{
      route: R;
      scroll: typeof ScrollReset.Type;
      saved: typeof ReturnScroll.Type;
    }>;
    reads: Readonly<{
      mountAnimation: Readonly<{ finished: boolean }>;
      instance: Readonly<{
        configuration: Readonly<{ disableAutoScrollToTop: boolean }>;
      }>;
    }>;
  }>,
  route: R,
  pageOf: (route: R) => string,
  printPath: (route: R) => string
) => {
  const moved = printPath(route) !== printPath($.model.route);
  const resets =
    moved && !$.reads.instance.configuration.disableAutoScrollToTop;
  const newPage = pageOf(route) !== pageOf($.model.route);
  const deferred = resets && newPage;
  const movedScroll = deferred ? ("pending" as const) : ("idle" as const);
  return {
    // The same page re-renders in place; another page enters once the
    // leaving one has left.
    scrollNow: resets && !newPage,
    scroll: moved ? movedScroll : $.model.scroll,
    capture: deferred ? scrollDeparture($.model.route, route) : null,
    saved: moved
      ? scrollOnRoute($.model.saved, $.model.route, route)
      : $.model.saved,
    leftEarn: !$.reads.mountAnimation.finished && route._tag !== "Earn",
  };
};

/**
 * A Layout's frame around its page: the Layout's header row above the
 * page, eased in with a transition when the page key changes. The frame
 * grows open once the mount animation's reveal gate lets it, and names the
 * page only once the mount animation is done, so the first page's settling
 * does not ease the frame meanwhile.
 */
const layoutFrame = <M, R = never, RH = never>(
  h: Html.H<M>,
  props: typeof LayoutProps.Type,
  options: Readonly<{
    width: "narrow" | "wide";
    layout: "Compact" | "Dashboard";
    path: string;
    page: string;
    restoreScroll: WindowPosition | null;
    mountAnimation: Readonly<{ finished: boolean; revealReady: boolean }>;
    /** The init params a deep link names, led to once the mount is done. */
    initParams: InitParams;
    header?: View.Content<M, RH> | undefined;
    onRevealed: M;
    onExitComplete: M;
    drawPage: (page: string) => View.Input<M, R>;
  }>
) => {
  const reveal = () => {
    if (!props.revealOnMount) return "none";
    return options.mountAnimation.revealReady ? "ready" : "waiting";
  };
  // The shell's owners sit above the frame, so their state outlives a page
  // and the header reads it too.
  return shellOwners(
    h,
    {
      link: {
        yieldId: options.initParams.yieldId,
        balanceId: options.initParams.balanceId,
        pendingaction: options.initParams.pendingaction,
        validator: options.initParams.validator,
      },
      wallet: props.walletScope,
      ready: options.mountAnimation.finished,
    },
    () =>
      WidgetFrame(h, {
        width: options.width,
        layout: options.layout,
        pageKey: options.mountAnimation.finished ? options.path : "mounting",
        restoreScroll: options.restoreScroll,
        reveal: reveal(),
        onRevealed: options.onRevealed,
        poweredByLabel: props.poweredByLabel,
        brandName: props.brandName,
        header: options.header,
        page: PageIntents(h, {
          key: "page-intents",
          props: { layout: options.layout },
          view: () =>
            PageTransition(h, {
              pageKey: options.page,
              // As before: Compact's pages rise, the Dashboard's fade.
              variant: options.layout === "Compact" ? "rise" : "fade",
              mode: "wait",
              fill: true,
              onExitComplete: options.onExitComplete,
              page: options.drawPage,
            }),
        }),
      })
  );
};

/**
 * The Compact header with the wallet's controls: the network and account
 * pills in the middle, the disconnect button at the end.
 */
const compactHeader = <M>(
  h: Html.H<M>,
  {
    translator,
    onBack,
    controls,
  }: Readonly<{
    translator: Translator;
    onBack: M | undefined;
    controls: HeaderWalletControls;
  }>
) =>
  CompactHeader(h, {
    translator,
    onBack,
    wallet:
      (controls.network || controls.account) &&
      WalletHeader(h, { controls, size: "sm" }),
    // The old header asked through Leave Confirmation while a flow is
    // leave-guarded; that guard arrives with Steps (20).
    disconnect:
      controls.disconnect && DisconnectButton(h, { key: "disconnect" }),
  });

/**
 * The Dashboard Layout's wallet controls in one row: the network and
 * account pills, sized to the tabs' row, and the disconnect button, at the
 * end of the tabs' row. Without a wallet it leaves nothing.
 */
const dashboardHeader = <M>(h: Html.H<M>, controls: HeaderWalletControls) =>
  controls.network || controls.account || controls.disconnect
    ? Stack(h, { direction: "row", align: "center", gap: 8 })
        .attr("data-testid", "header")
        .children(
          WalletHeader(h, { controls, size: "tabs" }),
          controls.disconnect && DisconnectButton(h, { key: "disconnect" })
        )
    : undefined;

const CompactMessage = UiSchema.TaggedEnum({
  ...scrollMessages,
  ChangedRoute: { route: CompactRoute },
  ChangedWallet: { scope: Schema.NullOr(WalletScopeKeySchema) },
  RevealedFrame: {},
  EnteredEarnPage: {},
  EarnTokensReady: {},
  SelectedTab: { tab: Schema.Literals(["earn", "positions", "activity"]) },
  ApproachedTab: TabIntent,
  RetriedPage: { slot: PageSlot },
  PressedBack: {},
  ExitedPages: {},
  CountedPendingActions: { count: Schema.Number },
});

const tabRoutes = {
  earn: CompactRoute.Earn(),
  positions: CompactRoute.Positions(),
  activity: CompactRoute.Activity(),
} as const satisfies Record<DetailsTab, CompactRoute>;

/**
 * The position a route shows the page of, with the validator selection it
 * opens; null for any other route. In the Dashboard Layout a position's
 * flows show in its page (`flowActive`).
 */
const positionOf = (
  route: CompactRoute | DashboardRoute,
  layout: "Compact" | "Dashboard"
) => {
  switch (route._tag) {
    case "PositionDetails":
      return {
        ...route.params,
        selectValidator: route.search.selectValidator ?? null,
        flowActive: false,
      };
    case "PositionStakeReview":
    case "PositionStakeSteps":
    case "PositionStakeComplete":
    case "PositionExitReview":
    case "PositionExitSteps":
    case "PositionExitComplete":
    case "PositionManageReview":
    case "PositionManageSteps":
    case "PositionManageComplete":
      return layout === "Dashboard"
        ? { ...route.params, selectValidator: null, flowActive: true }
        : null;
    default:
      return null;
  }
};

/** A Yield flow's route; null for any other route. */
const yieldFlowRouteOf = (
  route: CompactRoute | DashboardRoute
): YieldFlowRoute | null => {
  switch (route._tag) {
    case "EarnReview":
    case "EarnSteps":
    case "EarnComplete":
    case "PositionStakeReview":
    case "PositionStakeSteps":
    case "PositionStakeComplete":
    case "PositionExitReview":
    case "PositionExitSteps":
    case "PositionExitComplete":
    case "PositionManageReview":
    case "PositionManageSteps":
    case "PositionManageComplete":
      return route;
    default:
      return null;
  }
};

/**
 * The Yield flow a route shows, under one key across its Review, Steps and
 * Complete (spec §5); a position's flows are keyed by the position too.
 */
const yieldFlowPage = <M>(
  h: Html.H<M>,
  pageOptions: LazyPageOptions<M>,
  route: CompactRoute | DashboardRoute,
  owner: WalletScopeKey | null,
  pane?: { readonly trail: TransactionFlowTrail | null }
) => {
  const flowRoute = yieldFlowRouteOf(route);
  if (flowRoute === null) return null;
  const page = compactPages[flowRoute._tag];
  const position =
    "integrationId" in flowRoute.params
      ? `:${flowRoute.params.integrationId}/${flowRoute.params.balanceId}`
      : "";
  return YieldFlow(h, {
    ...pageOptions(
      `${page}${position}`,
      "transaction_steps.page_title.steps",
      "flow"
    ),
    props: {
      route: flowRoute,
      owner,
      trail: pane?.trail ?? null,
      placement: pane === undefined ? "page" : "pane",
    },
  });
};

/**
 * An action's details, keyed by the action: a Yield action's through its
 * continuation's Steps and Complete, a Borrow action's receipt alone.
 */
const activityActionPage = <M>(
  h: Html.H<M>,
  pageOptions: LazyPageOptions<M>,
  route: CompactRoute,
  owner: WalletScopeKey | null
) => {
  switch (route._tag) {
    case "ActivityAction":
    case "ActivityActionSteps":
    case "ActivityActionComplete":
      return ActivityActionPage(h, {
        ...pageOptions(`activity:${route.params.actionId}`, "activity.loading"),
        props: {
          target: { _tag: "yield", actionId: route.params.actionId },
          route,
          owner,
        },
      });
    case "ActivityBorrowAction":
      return ActivityActionPage(h, {
        ...pageOptions(
          `activity-borrow:${route.params.actionId}`,
          "activity.loading"
        ),
        props: {
          target: { _tag: "borrow", actionId: route.params.actionId },
          route: null,
          owner,
        },
      });
    default:
      return null;
  }
};

/**
 * The Compact Layout's shell (spec §3): it holds the current route, follows
 * its own Router and shows the route's page in the frame, the tab pages
 * under the tabs. Off the tab pages the header offers Back. It sends the
 * mount animation its steps, resets the scroll after a navigation and warms
 * the Manage and Activity tabs. Empty pages until the Features fill its
 * route table.
 */
export const CompactLayoutNoDeps = Html.component({
  name: "CompactLayout",
  props: LayoutProps,
  model: Schema.Struct({
    route: CompactRoute,
    scroll: ScrollReset,
    saved: ReturnScroll,
    retries: PageRetries,
    /** The tab page that mounted with the Widget and drops in slowly. */
    firstTab: Schema.NullOr(Schema.String),
    /** The Earn token catalog settled, so the other tabs may warm. */
    earnTokensReady: Schema.Boolean,
    /** Manage's positions with an action to take, for its tab. */
    pendingActionsCount: Schema.Number,
    /** The wallet the current wallet-scope routes started with. */
    walletOwner: Schema.NullOr(WalletScopeKeySchema),
    /**
     * The route each page on screen draws, by page: the current page's is
     * the route; a leaving page keeps the route it left, so it draws what it
     * showed until it has left (`PageTransition`).
     */
    pageRoutes: Schema.Record(Schema.String, CompactRoute),
  }),
  message: CompactMessage,
  reads: {
    mountAnimation: MountAnimationKey,
    instance: WidgetInstanceKey,
    wallet: {
      provider: WalletKey,
      onChange: ({ connection }) =>
        CompactMessage.ChangedWallet({
          scope: walletScopeFromState(connection),
        }),
    },
  },
}).make({
  init: ($) => {
    const route = Option.getOrElse(
      CompactRoute.parse($.props.initialPath),
      () => CompactRoute.Earn()
    );
    return {
      route,
      scroll: "idle",
      saved: emptyScroll($.props.walletScope),
      retries: { page: false, flow: false },
      firstTab: route._tag,
      earnTokensReady: false,
      pendingActionsCount: 0,
      walletOwner: null,
      pageRoutes: { [compactPages[route._tag]]: route },
    };
  },
  update: {
    ChangedRoute: ($, { route }) => {
      const guarded = compactWalletGuards[route._tag];
      const guard = guardWalletScope(
        guarded,
        sameWalletGuard(compactWalletGuards[$.model.route._tag], guarded)
          ? $.model.walletOwner
          : null,
        walletScopeFromState($.reads.wallet.connection)
      );
      if (guard.leaveFor !== null) {
        return $.run(
          Router.replace(CompactRoute, guard.leaveFor).pipe(Command.asNoop)
        );
      }
      const change = changedRoute(
        $,
        route,
        (next) => compactPages[next._tag],
        CompactRoute.printPath
      );
      const next = $.evolve({
        route,
        firstTab: null,
        scroll: change.scroll,
        saved: change.saved,
        walletOwner: guard.owner,
        pageRoutes: {
          ...$.model.pageRoutes,
          [compactPages[route._tag]]: route,
        },
      });
      const captured =
        change.capture === null
          ? next
          : next.run(CaptureScroll.make({ surface: change.capture }));
      const scrolled = change.scrollNow
        ? captured.run(ScrollToTop.make().pipe(Command.asNoop))
        : captured;
      return change.leftEarn
        ? scrolled.send(MountAnimationKey, completedMountAnimationStep("all"))
        : scrolled;
    },
    OpenedPosition: ($, { anchor }) =>
      $.evolve({ saved: { ...$.model.saved, anchor } }),
    CapturedScroll: ($, { surface, position }) =>
      $.evolve({ saved: { ...$.model.saved, [surface]: position } }),
    ChangedWallet: ($, { scope }) => {
      const saved = scrollForOwner($.model.saved, scope);
      const guard = guardWalletScope(
        compactWalletGuards[$.model.route._tag],
        $.model.walletOwner,
        scope
      );
      if (guard.leaveFor !== null) {
        return $.evolve({ saved }).run(
          Router.replace(CompactRoute, guard.leaveFor).pipe(Command.asNoop)
        );
      }
      return guard.owner === $.model.walletOwner && saved === $.model.saved
        ? $.model
        : $.evolve({ walletOwner: guard.owner, saved });
    },
    RevealedFrame: ($) =>
      $.send(
        MountAnimationKey,
        completedMountAnimationStep(
          $.model.route._tag === "Earn" ? "layout" : "all"
        )
      ),
    EnteredEarnPage: ($) =>
      $.send(MountAnimationKey, completedMountAnimationStep("earnPage")),
    EarnTokensReady: ($) => $.evolve({ earnTokensReady: true }),
    ApproachedTab: ($, { tab }) =>
      $.run(
        PreloadPage.make({ page: tab, layout: "Compact" }).pipe(Command.asNoop)
      ),
    RetriedPage: ($, { slot }) =>
      $.evolve({ retries: retryPage($.model.retries, slot) }),
    SelectedTab: ($, { tab }) =>
      $.run(trackEvent("Tab clicked", { selected: tab })).run(
        Router.push(CompactRoute, tabRoutes[tab]).pipe(Command.asNoop)
      ),
    PressedBack: ($) =>
      $.run(trackEvent("Back clicked")).run(
        Router.Back.make().pipe(Command.asNoop)
      ),
    ExitedPages: ($) => {
      const left = $.evolve({
        pageRoutes: { [compactPages[$.model.route._tag]]: $.model.route },
      });
      const scroll = scrollAfterExit(
        $.model,
        $.reads.instance.configuration.disableAutoScrollToTop
      );
      return scroll === "reset"
        ? left
            .evolve({ scroll: "idle" })
            .run(ScrollToTop.make().pipe(Command.asNoop))
        : left.evolve({ scroll });
    },
    CountedPendingActions: ($, { count }) =>
      count === $.model.pendingActionsCount
        ? $.model
        : $.evolve({ pendingActionsCount: count }),
  },
  subscriptions: ({ model, props }) => [
    Router.subscription(CompactRoute, model.route, (route) =>
      CompactMessage.ChangedRoute({ route })
    ),
    routeLoading("Compact", model.route._tag),
    ...tabWarming({
      borrowEnabled: false,
      scope: props.walletScope ?? undefined,
      earnTokensReady: model.earnTokensReady,
      borrowMarketsReady: false,
      landing: tabPrefetchLanding(CompactRoute.printPath(model.route)),
    }),
  ],
  view: (
    h,
    { route, firstTab, pendingActionsCount, pageRoutes, retries, saved, scroll }
  ) => {
    const { mountAnimation, instance, wallet } = h.reads;
    const { configuration, translator } = instance;
    const pageOptions = lazyPageOptions(h, translator, retries, (slot) =>
      CompactMessage.RetriedPage({ slot })
    );
    const tab = detailsTabOf(route._tag);
    const tabPage = (shown: CompactRoute, selected: DetailsTab) => {
      const first =
        firstTab === shown._tag && !configuration.mountAnimationStartsFinished;
      return MountAnimatedPage(h, {
        mountAnimationFinished: !first,
        still: configuration.disableInitLayoutAnimation,
        onEntered:
          selected === "earn" ? CompactMessage.EnteredEarnPage() : undefined,
      })
        .key(selected)
        .children(
          selected === "earn"
            ? CompactEarnPage(h, {
                onTokensReady: CompactMessage.EarnTokensReady(),
              })
            : null,
          selected === "positions"
            ? CompactPositionsPage(h, {
                ...pageOptions(
                  positionsPageKey(saved.owner),
                  "positions.loading"
                ),
                props: { anchor: saved.anchor },
                onEmit: {
                  OpenedPosition: ({ anchor }) =>
                    CompactMessage.OpenedPosition({ anchor }),
                },
              })
            : null,
          selected === "activity"
            ? ActivityPage(h, pageOptions("activity", "activity.loading"))
            : null
        );
    };
    const tabsPage = (shown: CompactRoute) => {
      const shownTab = detailsTabOf(shown._tag);
      return (
        shownTab !== null && [
          PendingActionsCount(h, {
            key: "pending-actions",
            onEmit: {
              Counted: ({ count }) =>
                CompactMessage.CountedPendingActions({ count }),
            },
          }),
          CompactTabs(h, {
            translator,
            selected: shownTab,
            pendingActionsCount,
            onSelect: (selected) =>
              CompactMessage.SelectedTab({ tab: selected }),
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
      const position = positionOf(shown, "Compact");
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
    const owner = h.props.walletScope;
    return layoutFrame(h, h.props, {
      width: "narrow",
      layout: "Compact",
      path: CompactRoute.printPath(route),
      page: compactPages[route._tag],
      restoreScroll:
        scroll === "restore" && !configuration.disableAutoScrollToTop
          ? windowReturn(saved, route)
          : null,
      mountAnimation,
      initParams: instance.initParams,
      header: compactHeader(h, {
        translator,
        onBack: tab === null ? CompactMessage.PressedBack() : undefined,
        controls: headerWalletControls({
          placement: "row",
          wallet,
          configuration,
        }),
      }),
      onRevealed: CompactMessage.RevealedFrame(),
      onExitComplete: CompactMessage.ExitedPages(),
      // Each page draws the route it shows, a leaving page the one it left.
      drawPage: (
        page
      ): View.Input<
        typeof CompactMessage.Type,
        View.Requirements<
          readonly [
            ReturnType<typeof tabsPage>,
            ReturnType<typeof positionPage>,
            ReturnType<typeof yieldFlowPage<typeof CompactMessage.Type>>,
            ReturnType<typeof activityActionPage<typeof CompactMessage.Type>>,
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
            return activityActionPage(h, pageOptions, shown, owner);
          default:
            return null;
        }
      },
    });
  },
});

/** The Compact Layout with its own in-memory Router. */
export const CompactLayout = Component.provide(
  CompactLayoutNoDeps,
  ({ initialPath }) =>
    Layer.mergeAll(
      widgetRouterLayer({ routes: CompactRoute, url: initialPath }),
      ScrollToTop.layer,
      CaptureScroll.layer
    )
);

/** A Dashboard tab: a section, or an Earn Yield Category standing for Earn. */
const DashboardTab = Schema.Union([
  Schema.Literals(["earn", "borrow", "manage", "activity"]),
  YieldCategorySchema,
]);
type DashboardTab = typeof DashboardTab.Type;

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

const Categories = Schema.Struct({
  available: Schema.Array(YieldCategorySchema),
  selected: Schema.NullOr(YieldCategorySchema),
});

const DashboardMessage = UiSchema.TaggedEnum({
  ...scrollMessages,
  ChangedRoute: { route: DashboardRoute },
  ChangedWallet: { scope: Schema.NullOr(WalletScopeKeySchema) },
  RevealedFrame: {},
  ExitedPages: {},
  SelectedTab: { tab: DashboardTab },
  ApproachedTab: TabIntent,
  RetriedPage: { slot: PageSlot },
  ResolvedCategories: { categories: Categories },
  CountedPendingActions: { count: Schema.Number },
  EarnTokensReady: {},
  BorrowMarketsReady: {},
});
type DashboardMessage = typeof DashboardMessage.Type;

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
  const position = positionOf(route, "Dashboard");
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
    trail: (typeof tabLabelKeys)[DashboardTab];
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
  const action = (() => {
    switch (route._tag) {
      case "ActivityAction":
      case "ActivityActionSteps":
      case "ActivityActionComplete":
        return {
          target: { _tag: "yield" as const, actionId: route.params.actionId },
          route,
        };
      case "ActivityBorrowAction":
        return {
          target: { _tag: "borrow" as const, actionId: route.params.actionId },
          route: null,
        };
      default:
        return null;
    }
  })();
  return DashboardActivityPage(h, {
    ...pageOptions("activity", "activity.loading"),
    props: { action, owner, trail: "tabs.activity" },
  });
};

/** A market position route's params; `null` for any other route. */
const borrowPositionParamsOf = (
  route: DashboardRoute
): Component.Props<typeof BorrowPositionPage> | null => {
  switch (route._tag) {
    case "BorrowPosition":
      return { marketId: route.params.marketId, actionId: null, flow: null };
    case "BorrowPositionAction":
      return { ...route.params, flow: null };
    case "BorrowPositionReview":
    case "BorrowPositionSteps":
    case "BorrowPositionComplete":
      return { marketId: route.params.marketId, actionId: null, flow: route };
    default:
      return null;
  }
};

/** A Borrow entry flow's route, which the Borrow page draws; null on any other. */
const borrowEntryFlowOf = (route: DashboardRoute): BorrowFlowRoute | null => {
  switch (route._tag) {
    case "BorrowReview":
    case "BorrowSteps":
    case "BorrowComplete":
      return route;
    default:
      return null;
  }
};

/**
 * The Dashboard page a route shows: its page from the route table, Earn's
 * under the count of its category openings, each a new page.
 */
const dashboardPageKey = (route: DashboardRoute, earnVisit: number) => {
  const page = dashboardPages[route._tag];
  return page === "earn" ? `earn:${earnVisit}` : page;
};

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
  model: Schema.Struct({
    route: DashboardRoute,
    scroll: ScrollReset,
    saved: ReturnScroll,
    retries: PageRetries,
    /**
     * The route each page on screen draws, by page key: the current page's
     * is the route; a leaving page keeps the route it left, so it draws what
     * it showed until it has left (`PageTransition`).
     */
    pageRoutes: Schema.Record(Schema.String, DashboardRoute),
    /** The wallet the current wallet-scope routes started with. */
    walletOwner: Schema.NullOr(WalletScopeKeySchema),
    /** Earn's Yield Categories with something to earn, and Earn's own. */
    categories: Categories,
    /** A category tab's navigation was accepted; Earn has yet to select it. */
    pendingCategory: Schema.NullOr(YieldCategorySchema),
    /** Counts the category tabs' openings of Earn, each a new page. */
    earnVisit: Schema.Number,
    /** What the Earn flow's Review started from, for its details. */
    earnFlowIntake: Schema.NullOr(Schema.toType(EnterReviewIntake)),
    /** The previous route supplies the flow slot during Back's exit.
     * The outlet unmounts on exit; the next navigation drops the route. */
    leavingFlow: Schema.NullOr(DashboardRoute),
    /** Manage's positions with an action to take, for its tab. */
    pendingActionsCount: Schema.Number,
    earnTokensReady: Schema.Boolean,
    borrowMarketsReady: Schema.Boolean,
  }),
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
    const route = Option.getOrElse(
      DashboardRoute.parse($.props.initialPath),
      () => DashboardRoute.Earn()
    );
    return {
      route,
      scroll: "idle" as const,
      saved: emptyScroll($.props.walletScope),
      retries: { page: false, flow: false },
      pageRoutes: { [dashboardPageKey(route, 0)]: route },
      walletOwner: null,
      categories: { available: [], selected: null },
      pendingCategory: null,
      earnVisit: 0,
      leavingFlow: null,
      earnFlowIntake:
        route._tag === "EarnReview" ? (route.search.intake ?? null) : null,
      pendingActionsCount: 0,
      earnTokensReady: false,
      borrowMarketsReady: false,
    };
  },
  update: {
    ChangedRoute: ($, { route }) => {
      // Borrow off keeps no Borrow route (mount-fixed, so none is open).
      const fallback = $.reads.instance.configuration.borrowEnabled
        ? null
        : disabledBorrowFallback(route);
      if (fallback !== null) {
        return $.run(
          Router.replace(DashboardRoute, fallback).pipe(Command.asNoop)
        );
      }
      const guarded = dashboardWalletGuards[route._tag];
      const guard = guardWalletScope(
        guarded,
        sameWalletGuard(dashboardWalletGuards[$.model.route._tag], guarded)
          ? $.model.walletOwner
          : null,
        walletScopeFromState($.reads.wallet.connection)
      );
      if (guard.leaveFor !== null) {
        return $.run(
          Router.replace(DashboardRoute, guard.leaveFor).pipe(Command.asNoop)
        );
      }
      const change = changedRoute(
        $,
        route,
        (next) => dashboardPages[next._tag],
        DashboardRoute.printPath
      );
      // An accepted category tab opens Earn anew on its category.
      const category =
        route._tag === "Earn" ? (route.search.category ?? null) : null;
      const previous = $.model.route;
      const returning =
        dashboardPages[previous._tag] === dashboardPages[route._tag] &&
        yieldFlowRouteOf(previous) !== null &&
        yieldFlowRouteOf(route) === null &&
        (category === null || category === $.model.categories.selected);
      const earnVisit =
        category === null || returning
          ? $.model.earnVisit
          : $.model.earnVisit + 1;
      const next = $.evolve({
        route,
        scroll: change.scroll,
        saved: change.saved,
        pageRoutes: {
          ...$.model.pageRoutes,
          [dashboardPageKey(route, earnVisit)]: route,
        },
        walletOwner: guard.owner,
        pendingCategory: returning ? null : category,
        earnVisit,
        leavingFlow: returning ? previous : null,
        earnFlowIntake:
          route._tag === "EarnReview"
            ? (route.search.intake ?? null)
            : $.model.earnFlowIntake,
      });
      // Split navigation changes only one pane. Moving the host window
      // would also move the pane that stayed, especially when stacked.
      const captured =
        change.capture === null
          ? next
          : next.run(CaptureScroll.make({ surface: change.capture }));
      return change.leftEarn
        ? captured.send(MountAnimationKey, completedMountAnimationStep("all"))
        : captured;
    },
    OpenedPosition: ($, { anchor }) =>
      $.evolve({ saved: { ...$.model.saved, anchor } }),
    CapturedScroll: ($, { surface, position }) =>
      $.evolve({ saved: { ...$.model.saved, [surface]: position } }),
    ChangedWallet: ($, { scope }) => {
      const saved = scrollForOwner($.model.saved, scope);
      const guard = guardWalletScope(
        dashboardWalletGuards[$.model.route._tag],
        $.model.walletOwner,
        scope
      );
      if (guard.leaveFor !== null) {
        return $.evolve({ saved }).run(
          Router.replace(DashboardRoute, guard.leaveFor).pipe(Command.asNoop)
        );
      }
      return guard.owner === $.model.walletOwner && saved === $.model.saved
        ? $.model
        : $.evolve({ walletOwner: guard.owner, saved });
    },
    // Dashboard Earn has no Earn page step: the frame's opening ends it.
    RevealedFrame: ($) =>
      $.send(MountAnimationKey, completedMountAnimationStep("all")),
    ExitedPages: ($) => {
      const { route, earnVisit } = $.model;
      const left = $.evolve({
        pageRoutes: { [dashboardPageKey(route, earnVisit)]: route },
      });
      const scroll = scrollAfterExit(
        $.model,
        $.reads.instance.configuration.disableAutoScrollToTop
      );
      return scroll === "reset"
        ? left
            .evolve({ scroll: "idle" })
            .run(ScrollToTop.make().pipe(Command.asNoop))
        : left.evolve({ scroll });
    },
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
    ResolvedCategories: ($, { categories }) =>
      $.evolve({
        categories,
        pendingCategory:
          categories.selected === $.model.pendingCategory
            ? null
            : $.model.pendingCategory,
      }),
    CountedPendingActions: ($, { count }) =>
      count === $.model.pendingActionsCount
        ? $.model
        : $.evolve({ pendingActionsCount: count }),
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
      earnTokensReady: model.earnTokensReady,
      borrowMarketsReady:
        model.borrowMarketsReady ||
        !awaitsBorrowMarkets(props.borrowEnabled, props.walletScope),
      landing: tabPrefetchLanding(DashboardRoute.printPath(model.route)),
    }),
  ],
  view: (h, model) => {
    const { route, pageRoutes } = model;
    const { mountAnimation, instance, wallet } = h.reads;
    const { configuration, translator } = instance;
    const { t } = translator;
    const pageOptions = lazyPageOptions(h, translator, model.retries, (slot) =>
      DashboardMessage.RetriedPage({ slot })
    );
    const owner = h.props.walletScope;
    const section = widgetSectionOf(route._tag);
    const grouping = configuration.earnCategoryGrouping;
    const category = model.pendingCategory ?? model.categories.selected;
    const earnTab: DashboardTab =
      grouping && category !== null ? category : "earn";
    const selectedTab: DashboardTab = section === "earn" ? earnTab : section;
    const earnTabs: ReadonlyArray<DashboardTab> = grouping
      ? model.categories.available
      : ["earn"];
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
        count: model.pendingActionsCount,
        countLabel: t("positions.attention_count", {
          count: model.pendingActionsCount,
        }),
      },
      { value: "activity", label: t(tabLabelKeys.activity) },
    ];
    return layoutFrame(h, h.props, {
      width: "wide",
      layout: "Dashboard",
      path: DashboardRoute.printPath(route),
      page: dashboardPageKey(route, model.earnVisit),
      restoreScroll:
        model.scroll === "restore" && !configuration.disableAutoScrollToTop
          ? windowReturn(model.saved, route)
          : null,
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
              })
            ),
          }),
          EarnCategories(h, {
            key: "earn-categories",
            onEmit: {
              Resolved: ({ available, selected }) =>
                DashboardMessage.ResolvedCategories({
                  categories: { available, selected },
                }),
            },
          }),
          PendingActionsCount(h, {
            key: "pending-actions",
            onEmit: {
              Counted: ({ count }) =>
                DashboardMessage.CountedPendingActions({ count }),
            },
          })
        ),
      onRevealed: DashboardMessage.RevealedFrame(),
      onExitComplete: DashboardMessage.ExitedPages(),
      // Each page draws the route it shows, a leaving page the one it left.
      drawPage: (key): DashboardPage => {
        const shown = pageRoutes[key] ?? route;
        if (key.startsWith("earn:")) {
          return dashboardEarnPage(h, pageOptions, {
            route: shown,
            owner,
            intake: model.earnFlowIntake,
            trail: tabLabelKeys[earnTab],
            leavingFlow: model.leavingFlow,
            selectedCategory: model.categories.selected,
          });
        }
        const borrowPosition = borrowPositionParamsOf(shown);
        switch (key) {
          case "manage":
            return DashboardManagePage(h, {
              ...pageOptions(
                positionsPageKey(model.saved.owner),
                "positions.loading"
              ),
              props: { anchor: model.saved.anchor },
              onEmit: {
                OpenedPosition: ({ anchor }) =>
                  DashboardMessage.OpenedPosition({ anchor }),
              },
            });
          case "activity":
            return dashboardActivityPage(h, pageOptions, shown, owner);
          case "borrow":
            return BorrowPage(h, {
              ...pageOptions("borrow-page", "tabs.borrow"),
              props: { flow: borrowEntryFlowOf(shown) },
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
          case "borrow-position":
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
          default:
            return null;
        }
      },
    });
  },
});

/** The Dashboard Layout with its own in-memory Router. */
export const DashboardLayout = Component.provide(
  DashboardLayoutNoDeps,
  ({ initialPath }) =>
    Layer.mergeAll(
      widgetRouterLayer({ routes: DashboardRoute, url: initialPath }),
      ScrollToTop.layer,
      CaptureScroll.layer
    )
);
