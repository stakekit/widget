import { Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import {
  sameWalletScopeOwner,
  type WalletScopeKey,
  WalletScopeKeySchema,
} from "../domain/wallet/wallet-scope.ts";
import { connectDialogId } from "../features/wallet/index.ts";
import { hostClosesYield } from "../services/config/external-provider-snapshot.ts";
import type { InitParams } from "../services/config/init-params.ts";
import type { WidgetConfig } from "../services/config/widget-config-model.ts";
import { PageTransition, WidgetFrame } from "../ui/index.ts";
import { PageIntents, PageSlot, TabIntent } from "./lazy-pages.ts";
import { scrollMessages, type WindowPosition } from "./return-scroll.ts";
import { shellOwners } from "./shell-owners.ts";

export const LayoutProps = Schema.Struct({
  /**
   * The page the Layout starts on: the first of the Widget Instance (the
   * `tab` init param), or the one shown before this Layout.
   */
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
  /**
   * The host wallet tracks External Requests: the Layout warms Activity with
   * the cancelled ones.
   */
  tracksExternalRequests: Schema.Boolean,
});

/** Manage's positions with an action to take, and the wallet holding them. */
export const PendingActions = Schema.Struct({
  scope: WalletScopeKeySchema,
  count: Schema.Number,
});

/** The count Manage's tab shows for `scope`: none counted for another wallet. */
export const pendingActionsCountFor = (
  pendingActions: typeof PendingActions.Type | null,
  scope: WalletScopeKey | null
) =>
  pendingActions !== null &&
  scope !== null &&
  sameWalletScopeOwner(pendingActions.scope, scope)
    ? pendingActions.count
    : 0;

export const layoutMessages = {
  ...scrollMessages,
  ChangedWallet: { scope: Schema.NullOr(WalletScopeKeySchema) },
  RevealedFrame: {},
  ExitedPages: {},
  ApproachedTab: TabIntent,
  RetriedPage: { slot: PageSlot },
  CountedPendingActions: PendingActions.fields,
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
    /** A wallet is connected (`hasWallet`), so no connect button shows. */
    walletConnected: boolean;
    /** The init params a deep link names, led to once the mount is done. */
    initParams: InitParams;
    /** Says which yields the host closes to entering. */
    configuration: Pick<WidgetConfig, "externalProviders">;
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
      closedYield:
        options.initParams.yieldId !== null &&
        hostClosesYield(
          options.configuration.externalProviders,
          options.initParams.yieldId
        ),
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
        // Connecting removes the button that opened the picker. Dismissed,
        // the picker returns to that button.
        finalFocusOf: options.walletConnected ? connectDialogId : undefined,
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
