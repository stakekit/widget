import { Option } from "effect";
import { Command, Router } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  completedMountAnimationStep,
  MountAnimationKey,
} from "../../features/mount-animation/index.ts";
import { detailsTabOf } from "../../features/navigation/index.ts";
import { geoBlockOf } from "../../features/preferences/views.ts";
import { trackEvent } from "../../features/tracking/views.ts";
import {
  hasWallet,
  type HeaderWalletControls,
  headerWalletControls,
} from "../../features/wallet/index.ts";
import {
  DisconnectButton,
  WalletHeader,
  WalletKey,
} from "../../features/wallet/views.ts";
import { WidgetInstanceKey } from "../../features/widget-instance/index.ts";
import { CompactHeader } from "../../features/widget-shell/pages.ts";
import type { Translator } from "../../services/translation/widget-translation.ts";
import { walletScopeFromState } from "../../services/wallet/wallet-scope-adapter.ts";
import {
  layoutFrame,
  LayoutProps,
  pendingActionsCountFor,
} from "../layout-frame.ts";
import { PreloadPage, retryPage, routeLoading } from "../lazy-pages.ts";
import { navigationFor, restoreScroll } from "../navigation-transition.ts";
import { CompactRoute } from "../routes.ts";
import { tabPrefetchLanding, tabWarming } from "../tab-prefetch.ts";
import { CompactMessage, CompactModel } from "./model.ts";
import {
  compactPages,
  compactWalletGuard,
  drawCompactPage,
  tabRoutes,
} from "./pages.ts";

const navigation = navigationFor<CompactRoute>({
  routes: CompactRoute,
  pageOf: (route) => compactPages[route._tag],
  guardOf: compactWalletGuard,
  resetWithinPage: true,
});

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
    disconnect:
      controls.disconnect && DisconnectButton(h, { key: "disconnect" }),
  });

/** The Compact Layout offers Back off the tab pages. Earn's own entrance
 * completes the mount animation when it is the initial tab. */
export const CompactLayoutNoDeps = Html.component({
  name: "CompactLayout",
  props: LayoutProps,
  model: CompactModel,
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
    const route = navigation.startOn(
      Option.getOrElse(CompactRoute.parse($.props.initialPath), () =>
        CompactRoute.Earn()
      ),
      $.props.walletScope
    );
    return {
      ...navigation.initial(route, $.props.walletScope),
      retries: { page: false, flow: false },
      firstTab: route._tag,
      earnTokensReady: false,
      pendingActions: null,
    };
  },
  update: {
    ChangedRoute: ($, { route }) =>
      navigation.change($, route, { firstTab: null }),
    OpenedPosition: navigation.openedPosition,
    CapturedScroll: navigation.capturedScroll,
    ChangedWallet: ($, { scope }) => navigation.walletChanged($, scope),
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
    ExitedPages: ($) =>
      navigation.exited(
        $,
        $.reads.instance.configuration.disableAutoScrollToTop
      ),
    CountedPendingActions: ($, { scope, count }) =>
      count === pendingActionsCountFor($.model.pendingActions, scope)
        ? $.model
        : $.evolve({ pendingActions: { scope, count } }),
  },
  subscriptions: ({ model, props }) => [
    Router.subscription(CompactRoute, model.route, (route) =>
      CompactMessage.ChangedRoute({ route })
    ),
    routeLoading("Compact", model.route._tag),
    ...tabWarming({
      borrowEnabled: false,
      scope: props.walletScope ?? undefined,
      tracksExternalRequests: props.tracksExternalRequests,
      earnTokensReady: model.earnTokensReady,
      borrowMarketsReady: false,
      landing: tabPrefetchLanding(CompactRoute.printPath(model.route)),
    }),
  ],
  view: (h, model) => {
    const { route } = model;
    const { mountAnimation, instance, wallet } = h.reads;
    const { configuration, translator } = instance;
    const tab = detailsTabOf(route._tag);
    return layoutFrame(h, h.props, {
      width: "narrow",
      layout: "Compact",
      path: CompactRoute.printPath(route),
      page: compactPages[route._tag],
      restoreScroll: restoreScroll(model, configuration.disableAutoScrollToTop),
      mountAnimation,
      walletConnected: hasWallet(wallet),
      initParams: instance.initParams,
      configuration,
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
      drawPage: drawCompactPage(
        h,
        model,
        instance,
        h.props,
        wallet.unavailable ? geoBlockOf(instance.geoBlock) : null
      ),
    });
  },
});
