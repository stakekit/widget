import { Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { WalletScopeKeySchema } from "../domain/wallet/wallet-scope.ts";
import type { InitParams } from "../services/config/init-params.ts";
import { PageTransition, WidgetFrame } from "../ui/index.ts";
import { PageIntents, PageSlot, TabIntent } from "./lazy-pages.ts";
import { scrollMessages, type WindowPosition } from "./return-scroll.ts";
import { shellOwners } from "./shell-owners.ts";

export const LayoutProps = Schema.Struct({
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

export const layoutMessages = {
  ...scrollMessages,
  ChangedWallet: { scope: Schema.NullOr(WalletScopeKeySchema) },
  RevealedFrame: {},
  ExitedPages: {},
  ApproachedTab: TabIntent,
  RetriedPage: { slot: PageSlot },
  CountedPendingActions: { count: Schema.Number },
  EarnTokensReady: {},
};

/**
 * A Layout's frame around its page: the Layout's header row above the
 * page, eased in with a transition when the page key changes. The frame
 * grows open once the mount animation's reveal gate lets it, and names the
 * page only once the mount animation is done, so the first page's settling
 * does not ease the frame meanwhile.
 */
export const layoutFrame = <M, R = never, RH = never>(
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
