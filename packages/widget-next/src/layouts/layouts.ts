import { Effect, Layer, Option, Schema } from "effect";
import { Command, Component, Router, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { MarketId } from "#legacy/domain/borrow/ids.ts";
import { BorrowPositionActionKey } from "#legacy/domain/borrow/position-action-key.ts";
import type { WalletScopeKey } from "#legacy/domain/wallet/wallet-scope.ts";
import type { InitParams } from "#legacy/services/wallet/init-params.ts";
import { walletScopeFromState } from "#legacy/services/wallet/wallet-scope-adapter.ts";

import {
  ActivityActionPage,
  ActivityPage,
} from "../features/activity/pages.ts";
import { BorrowFlowRoute } from "../features/borrow-transaction-flow/views.ts";
import { BorrowPage, BorrowPositionPage } from "../features/borrow/pages.ts";
import { CompactEarnPage } from "../features/earn/pages.ts";
import {
  completedMountAnimationStep,
  MountAnimationKey,
} from "../features/mount-animation/index.ts";
import { type DetailsTab, detailsTabOf } from "../features/navigation/index.ts";
import {
  CompactPositionsPage,
  PendingActionsCount,
} from "../features/portfolio/pages.ts";
import {
  CompactPositionDetailsPage,
  DashboardPositionDetailsPage,
} from "../features/position-details/pages.ts";
import { trackEvent } from "../features/tracking/views.ts";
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
import {
  YieldFlow,
  type YieldFlowRoute,
} from "../features/yield-transaction-flow/pages.ts";
import {
  HostWindow,
  widgetRouterLayer,
} from "../services/navigation/router.ts";
import type { Translator } from "../services/translation/widget-translation.ts";
import { PageTransition, Stack, WidgetFrame } from "../ui/index.ts";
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
  WalletScopeSchema,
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
  walletScope: Schema.NullOr(WalletScopeSchema),
});

/**
 * Resets the window's scroll after a navigation, as today, once the next
 * page is in place: a page that has not left yet never moves.
 */
export class ScrollToTop extends Command.Service<ScrollToTop>()(
  "@stakekit/widget-next/layouts/ScrollToTop"
) {
  static readonly layer = this.toLayer(
    Effect.map(
      HostWindow,
      (window) => () => Effect.sync(() => window.scrollTo(0, 0))
    )
  );
}

const ScrollReset = Schema.Literals(["idle", "pending"]);

/**
 * What a Layout does on a route change, shared by both Layouts: it resets
 * the scroll once the next page is in place, unless the host turned it off,
 * and a first page other than Earn has no Earn step in the mount animation.
 */
const changedRoute = <R extends { readonly _tag: string }>(
  $: Readonly<{
    model: Readonly<{ route: R; scroll: typeof ScrollReset.Type }>;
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
  return {
    // The same page re-renders in place; another page enters once the
    // leaving one has left.
    scrollNow: resets && pageOf(route) === pageOf($.model.route),
    scroll: resets && pageOf(route) !== pageOf($.model.route),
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
  return WidgetFrame(h, {
    width: options.width,
    layout: options.layout,
    pageKey: options.mountAnimation.finished ? options.path : "mounting",
    reveal: reveal(),
    onRevealed: options.onRevealed,
    poweredByLabel: props.poweredByLabel,
    brandName: props.brandName,
    header: options.header,
    // The shell's owners sit above the routes, so their state outlives a page.
    page: shellOwners(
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
        PageTransition(h, {
          pageKey: options.page,
          variant: "rise",
          mode: "wait",
          fill: true,
          onExitComplete: options.onExitComplete,
          page: options.drawPage,
        })
    ),
  });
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
 * account pills, sized to the tabs' row, and the disconnect button. Without
 * a wallet it leaves nothing. The Dashboard Layout (28) sets it at the end
 * of the tabs' row.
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
  ChangedRoute: { route: CompactRoute },
  ChangedWallet: { scope: Schema.NullOr(WalletScopeSchema) },
  RevealedFrame: {},
  EnteredEarnPage: {},
  EarnTokensReady: {},
  SelectedTab: { tab: Schema.Literals(["earn", "positions", "activity"]) },
  PressedBack: {},
  ExitedPages: {},
  CountedPendingActions: { count: Schema.Number },
});

const tabRoutes: Readonly<Record<DetailsTab, CompactRoute>> = {
  earn: CompactRoute.Earn(),
  positions: CompactRoute.Positions(),
  activity: CompactRoute.Activity(),
};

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
  route: CompactRoute | DashboardRoute,
  owner: WalletScopeKey | null
) => {
  const flowRoute = yieldFlowRouteOf(route);
  if (flowRoute === null) return null;
  const page = compactPages[flowRoute._tag];
  const position =
    "integrationId" in flowRoute.params
      ? `:${flowRoute.params.integrationId}/${flowRoute.params.balanceId}`
      : "";
  return YieldFlow(h, {
    key: `${page}${position}`,
    props: { route: flowRoute, owner },
  });
};

/**
 * An action's details, keyed by the action: a Yield action's through its
 * continuation's Steps and Complete, a Borrow action's receipt alone.
 */
const activityActionPage = <M>(
  h: Html.H<M>,
  route: CompactRoute | DashboardRoute,
  owner: WalletScopeKey | null
) => {
  switch (route._tag) {
    case "ActivityAction":
    case "ActivityActionSteps":
    case "ActivityActionComplete":
      return ActivityActionPage(h, {
        key: `activity:${route.params.actionId}`,
        props: {
          target: { _tag: "yield", actionId: route.params.actionId },
          route,
          owner,
        },
      });
    case "ActivityBorrowAction":
      return ActivityActionPage(h, {
        key: `activity-borrow:${route.params.actionId}`,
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
    /** The tab page that mounted with the Widget and drops in slowly. */
    firstTab: Schema.NullOr(Schema.String),
    /** The Earn token catalog settled, so the other tabs may warm. */
    earnTokensReady: Schema.Boolean,
    /** Manage's positions with an action to take, for its tab. */
    pendingActionsCount: Schema.Number,
    /** The wallet the current wallet-scope routes started with. */
    walletOwner: Schema.NullOr(WalletScopeSchema),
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
      firstTab: route._tag,
      earnTokensReady: false,
      pendingActionsCount: 0,
      walletOwner: null,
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
        scroll: change.scroll ? "pending" : $.model.scroll,
        walletOwner: guard.owner,
      });
      const scrolled = change.scrollNow
        ? next.run(ScrollToTop.make().pipe(Command.asNoop))
        : next;
      return change.leftEarn
        ? scrolled.send(MountAnimationKey, completedMountAnimationStep("all"))
        : scrolled;
    },
    ChangedWallet: ($, { scope }) => {
      const guard = guardWalletScope(
        compactWalletGuards[$.model.route._tag],
        $.model.walletOwner,
        scope
      );
      if (guard.leaveFor !== null) {
        return $.run(
          Router.replace(CompactRoute, guard.leaveFor).pipe(Command.asNoop)
        );
      }
      return guard.owner === $.model.walletOwner
        ? $.model
        : $.evolve({ walletOwner: guard.owner });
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
    SelectedTab: ($, { tab }) =>
      $.run(trackEvent("tabClicked", { selected: tab })).run(
        Router.push(CompactRoute, tabRoutes[tab]).pipe(Command.asNoop)
      ),
    PressedBack: ($) =>
      $.run(trackEvent("backClicked")).run(
        Router.Back.make().pipe(Command.asNoop)
      ),
    ExitedPages: ($) =>
      $.model.scroll === "pending"
        ? $.evolve({ scroll: "idle" }).run(
            ScrollToTop.make().pipe(Command.asNoop)
          )
        : $.model,
    CountedPendingActions: ($, { count }) =>
      count === $.model.pendingActionsCount
        ? $.model
        : $.evolve({ pendingActionsCount: count }),
  },
  subscriptions: ({ model, props }) => [
    Router.subscription(CompactRoute, model.route, (route) =>
      CompactMessage.ChangedRoute({ route })
    ),
    ...tabWarming({
      borrowEnabled: false,
      scope: props.walletScope ?? undefined,
      earnTokensReady: model.earnTokensReady,
      borrowMarketsReady: false,
      landing: tabPrefetchLanding(CompactRoute.printPath(model.route)),
    }),
  ],
  view: (h, { route, firstTab, pendingActionsCount }) => {
    const { mountAnimation, instance, wallet } = h.reads;
    const { configuration, translator } = instance;
    const tab = detailsTabOf(route._tag);
    const tabPage = (selected: DetailsTab) => {
      const first =
        firstTab === route._tag && !configuration.mountAnimationStartsFinished;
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
                key: "earn",
                onEmit: { TokensReady: () => CompactMessage.EarnTokensReady() },
              })
            : null,
          selected === "positions"
            ? CompactPositionsPage(h, { key: "positions" })
            : null,
          selected === "activity" ? ActivityPage(h, { key: "activity" }) : null
        );
    };
    const tabsPage = tab !== null && [
      PendingActionsCount(h, {
        key: "pending-actions",
        onEmit: {
          Counted: ({ count }) =>
            CompactMessage.CountedPendingActions({ count }),
        },
      }),
      CompactTabs(h, {
        translator,
        selected: tab,
        pendingActionsCount,
        onSelect: (selected) => CompactMessage.SelectedTab({ tab: selected }),
        page: tabPage(tab),
      }),
    ];
    const position = positionOf(route, "Compact");
    const positionPage =
      position !== null &&
      CompactPositionDetailsPage(h, {
        key: `position:${position.integrationId}/${position.balanceId}`,
        props: position,
      });
    const flowPage = yieldFlowPage(h, route, h.props.walletScope);
    const actionPage = activityActionPage(h, route, h.props.walletScope);
    return layoutFrame(h, h.props, {
      width: "narrow",
      layout: "Compact",
      path: CompactRoute.printPath(route),
      page: compactPages[route._tag],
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
      // A leaving page has left its route, so each page draws only while
      // its route shows.
      drawPage: (
        page
      ): View.Input<
        typeof CompactMessage.Type,
        View.Requirements<
          readonly [
            typeof tabsPage,
            typeof positionPage,
            typeof flowPage,
            typeof actionPage,
          ]
        >
      > => {
        switch (page) {
          case "tabs":
            return tabsPage;
          case "position-details":
            return positionPage;
          case "flow:Earn":
          case "flow:PositionStake":
          case "flow:PositionExit":
          case "flow:PositionManage":
            return flowPage;
          case "flow:YieldActionContinuation":
          case "activity-borrow-action":
            return actionPage;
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
      ScrollToTop.layer
    )
);

const DashboardMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: DashboardRoute },
  ChangedWallet: { scope: Schema.NullOr(WalletScopeSchema) },
  RevealedFrame: {},
  ExitedPages: {},
});
type DashboardMessage = typeof DashboardMessage.Type;

/** A Dashboard page, with what each of its pages needs. */
type DashboardPage = View.Input<
  DashboardMessage,
  View.Requirements<
    | ReturnType<typeof BorrowPage<DashboardMessage>>
    | ReturnType<typeof BorrowPositionPage<DashboardMessage>>
    | ReturnType<typeof yieldFlowPage<DashboardMessage>>
    | ReturnType<typeof dashboardPositionPage>
  >
>;

/**
 * A position's page in the Dashboard Layout, with the flow its route runs
 * in its left column.
 */
const dashboardPositionPage = (
  h: Html.H<DashboardMessage>,
  route: DashboardRoute,
  owner: WalletScopeKey | null
) => {
  const position = positionOf(route, "Dashboard");
  return (
    position !== null &&
    DashboardPositionDetailsPage(h, {
      key: `position:${position.integrationId}/${position.balanceId}`,
      props: position,
      slots: {
        flow: yieldFlowPage(h, route, owner),
      },
    })
  );
};

const BorrowPositionParams = Schema.Struct({
  marketId: MarketId,
  actionId: Schema.NullOr(BorrowPositionActionKey),
  /** The route of the position's Borrow flow, which its page draws. */
  flow: Schema.NullOr(BorrowFlowRoute),
});

/** A market position route's params; `null` for any other route. */
const borrowPositionParamsOf = (
  route: DashboardRoute
): typeof BorrowPositionParams.Type | null => {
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
 * The Dashboard Layout's shell; see `CompactLayout`. Its tabs, header and
 * pages arrive with the Dashboard Layout (28).
 */
export const DashboardLayoutNoDeps = Html.component({
  name: "DashboardLayout",
  props: LayoutProps,
  model: Schema.Struct({
    route: DashboardRoute,
    scroll: ScrollReset,
    /**
     * The last market position shown, which its page keeps drawing while it
     * leaves for another route.
     */
    borrowPosition: Schema.NullOr(BorrowPositionParams),
    /** The wallet the current wallet-scope routes started with. */
    walletOwner: Schema.NullOr(WalletScopeSchema),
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
      borrowPosition: borrowPositionParamsOf(route),
      walletOwner: null,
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
      const next = $.evolve({
        route,
        scroll: change.scroll ? "pending" : $.model.scroll,
        borrowPosition: borrowPositionParamsOf(route) ?? $.model.borrowPosition,
        walletOwner: guard.owner,
      });
      const scrolled = change.scrollNow
        ? next.run(ScrollToTop.make().pipe(Command.asNoop))
        : next;
      return change.leftEarn
        ? scrolled.send(MountAnimationKey, completedMountAnimationStep("all"))
        : scrolled;
    },
    ChangedWallet: ($, { scope }) => {
      const guard = guardWalletScope(
        dashboardWalletGuards[$.model.route._tag],
        $.model.walletOwner,
        scope
      );
      if (guard.leaveFor !== null) {
        return $.run(
          Router.replace(DashboardRoute, guard.leaveFor).pipe(Command.asNoop)
        );
      }
      return guard.owner === $.model.walletOwner
        ? $.model
        : $.evolve({ walletOwner: guard.owner });
    },
    // Dashboard Earn has no Earn page step: the frame's opening ends it.
    RevealedFrame: ($) =>
      $.send(MountAnimationKey, completedMountAnimationStep("all")),
    ExitedPages: ($) =>
      $.model.scroll === "pending"
        ? $.evolve({ scroll: "idle" }).run(
            ScrollToTop.make().pipe(Command.asNoop)
          )
        : $.model,
  },
  subscriptions: ({ model }) => [
    Router.subscription(DashboardRoute, model.route, (route) =>
      DashboardMessage.ChangedRoute({ route })
    ),
  ],
  view: (h, { route, borrowPosition }) =>
    layoutFrame(h, h.props, {
      width: "wide",
      layout: "Dashboard",
      path: DashboardRoute.printPath(route),
      page: dashboardPages[route._tag],
      mountAnimation: h.reads.mountAnimation,
      initParams: h.reads.instance.initParams,
      header: dashboardHeader(
        h,
        headerWalletControls({
          placement: "tabs",
          wallet: h.reads.wallet,
          configuration: h.reads.instance.configuration,
        })
      ),
      onRevealed: DashboardMessage.RevealedFrame(),
      onExitComplete: DashboardMessage.ExitedPages(),
      drawPage: (page): DashboardPage => {
        if (page === "borrow") return BorrowPage(h, borrowEntryFlowOf(route));
        if (page === "position-details") {
          return dashboardPositionPage(h, route, h.props.walletScope);
        }
        if (page.startsWith("flow:")) {
          return yieldFlowPage(h, route, h.props.walletScope);
        }
        if (page === "borrow-position" && borrowPosition !== null) {
          return BorrowPositionPage(h, {
            key: `borrow-position:${borrowPosition.marketId}`,
            props: borrowPosition,
          });
        }
        return null;
      },
    }),
});

/** The Dashboard Layout with its own in-memory Router. */
export const DashboardLayout = Component.provide(
  DashboardLayoutNoDeps,
  ({ initialPath }) =>
    Layer.mergeAll(
      widgetRouterLayer({ routes: DashboardRoute, url: initialPath }),
      ScrollToTop.layer
    )
);
