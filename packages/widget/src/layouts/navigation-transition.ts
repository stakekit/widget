import { Schema } from "effect";
import { Command, type Component, Router } from "effect/ui";

import {
  type WalletScopeKey,
  WalletScopeKeySchema,
} from "../domain/wallet/wallet-scope.ts";
import {
  completedMountAnimationStep,
  MountAnimationKey,
  type MountAnimationShare,
} from "../features/mount-animation/index.ts";
import type { WalletShare } from "../features/wallet/index.ts";
import type { WidgetInstanceShare } from "../features/widget-instance/index.ts";
import { walletScopeFromState } from "../services/wallet/wallet-scope-adapter.ts";
import {
  CaptureScroll,
  emptyScroll,
  ReturnScroll,
  scrollDeparture,
  scrollForOwner,
  scrollOnRoute,
  type ScrollSurface,
  ScrollToTop,
  type WindowPosition,
  windowReturn,
} from "./return-scroll.ts";
import type { CompactRoute, DashboardRoute } from "./routes.ts";
import {
  guardWalletScope,
  sameWalletGuard,
  type WalletGuardedRoute,
} from "./wallet-scope-guard.ts";

const ScrollReset = Schema.Literals(["idle", "pending", "restore"]);

export const navigationFields = <
  S extends typeof CompactRoute | typeof DashboardRoute,
>(
  route: S
) => ({
  route,
  // A leaving page draws its last route until PageTransition finishes.
  pageRoutes: Schema.Record(Schema.String, route),
  walletOwner: Schema.NullOr(WalletScopeKeySchema),
  saved: ReturnScroll,
  scroll: ScrollReset,
});

type Navigation<R> = Readonly<{
  route: R;
  pageRoutes: Readonly<Record<string, R>>;
  walletOwner: WalletScopeKey | null;
  saved: typeof ReturnScroll.Type;
  scroll: typeof ScrollReset.Type;
}>;

export const restoreScroll = (
  model: Navigation<DashboardRoute>,
  disabled: boolean
) =>
  model.scroll === "restore" && !disabled
    ? windowReturn(model.saved, model.route)
    : null;

type CapturedScroll = Readonly<{
  _tag: "CapturedScroll";
  surface: ScrollSurface;
  position: WindowPosition;
}>;

const scrollCommand = (capture: ScrollSurface | null, resetNow: boolean) => {
  if (capture !== null) return CaptureScroll.make({ surface: capture });
  return resetNow ? ScrollToTop.make().pipe(Command.asNoop) : null;
};

/** Page identity governs exits; the printed path governs navigation. A
 * Dashboard category visit can mount a new page without changing the path. */
export const navigationFor = <R extends DashboardRoute>({
  routes,
  pageOf,
  guardOf,
  resetWithinPage,
}: Readonly<{
  routes: Router.Routes & { readonly Type: R };
  pageOf: (route: R) => string;
  guardOf: (tag: R["_tag"]) => WalletGuardedRoute<R> | undefined;
  resetWithinPage: boolean;
}>) => {
  /**
   * The page a Layout starts on: `route`, or, for a wallet's page without its
   * wallet, which can have left while no Layout was shown, where its guard
   * leads. The Router follows once the Layout hears its location.
   */
  const startOn = (route: R, scope: WalletScopeKey | null): R =>
    guardWalletScope(guardOf(route._tag), null, scope).leaveFor ?? route;

  const initial = (
    route: R,
    scope: WalletScopeKey | null,
    key = pageOf(route)
  ): Navigation<R> => ({
    route,
    pageRoutes: { [key]: route },
    walletOwner: guardWalletScope(guardOf(route._tag), null, scope).owner,
    saved: emptyScroll(scope),
    scroll: "idle",
  });

  const change = <Model extends Navigation<R>, Message, Events>(
    $: Component.Step<Model, Message | CapturedScroll, Events> &
      Readonly<{
        reads: Readonly<{
          instance: WidgetInstanceShare;
          mountAnimation: MountAnimationShare;
          wallet: WalletShare;
        }>;
      }>,
    route: R,
    accepted: Partial<Omit<Model, keyof Navigation<R>>>,
    key = pageOf(route)
  ) => {
    const { model, reads } = $;
    const guarded = guardOf(route._tag);
    const guard = guardWalletScope(
      guarded,
      sameWalletGuard(guardOf(model.route._tag), guarded)
        ? model.walletOwner
        : null,
      guarded === undefined
        ? null
        : walletScopeFromState(reads.wallet.connection)
    );
    if (guard.leaveFor !== null) {
      return $.run(Router.replace(routes, guard.leaveFor).pipe(Command.asNoop));
    }

    const moved = routes.printPath(route) !== routes.printPath(model.route);
    const reset = moved && !reads.instance.configuration.disableAutoScrollToTop;
    const deferred = reset && pageOf(route) !== pageOf(model.route);
    const capture = deferred ? scrollDeparture(model.route, route) : null;
    const scroll = deferred ? "pending" : "idle";
    const next = $.set({
      ...model,
      ...accepted,
      route,
      pageRoutes: { ...model.pageRoutes, [key]: route },
      walletOwner: guard.owner,
      saved: moved
        ? scrollOnRoute(model.saved, model.route, route)
        : model.saved,
      scroll: moved ? scroll : model.scroll,
    });
    const command = scrollCommand(
      capture,
      reset && !deferred && resetWithinPage
    );
    const movedStep = command === null ? next : next.run(command);
    return !reads.mountAnimation.finished && route._tag !== "Earn"
      ? movedStep.send(MountAnimationKey, completedMountAnimationStep("all"))
      : movedStep;
  };

  const openedPosition = <Model extends Navigation<R>>(
    { model }: Readonly<{ model: Model }>,
    { visit }: Readonly<{ visit: NonNullable<Navigation<R>["saved"]["visit"]> }>
  ) => ({ ...model, saved: { ...model.saved, visit } });

  const capturedScroll = <Model extends Navigation<R>>(
    { model }: Readonly<{ model: Model }>,
    { surface, position }: CapturedScroll
  ) => ({ ...model, saved: { ...model.saved, [surface]: position } });

  const walletChanged = <Model extends Navigation<R>, Message, Events>(
    $: Component.Step<Model, Message, Events>,
    scope: WalletScopeKey | null
  ) => {
    const { model } = $;
    const saved = scrollForOwner(model.saved, scope);
    const guard = guardWalletScope(
      guardOf(model.route._tag),
      model.walletOwner,
      scope
    );
    if (guard.leaveFor !== null) {
      return $.set({ ...model, saved }).run(
        Router.replace(routes, guard.leaveFor).pipe(Command.asNoop)
      );
    }
    return guard.owner === model.walletOwner && saved === model.saved
      ? model
      : $.set({ ...model, walletOwner: guard.owner, saved });
  };

  const exited = <Model extends Navigation<R>, Message, Events>(
    $: Component.Step<Model, Message, Events>,
    disabled: boolean,
    key = pageOf($.model.route)
  ) => {
    const { model } = $;
    const pageRoutes = { [key]: model.route };
    if (model.scroll !== "pending") return $.set({ ...model, pageRoutes });
    const restore =
      !disabled && windowReturn(model.saved, model.route) !== null;
    const next = $.set({
      ...model,
      pageRoutes,
      scroll: restore ? "restore" : "idle",
    });
    return disabled || restore
      ? next
      : next.run(ScrollToTop.make().pipe(Command.asNoop));
  };

  return {
    startOn,
    initial,
    change,
    openedPosition,
    capturedScroll,
    walletChanged,
    exited,
  };
};
