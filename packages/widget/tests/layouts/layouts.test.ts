import { assert, describe, it } from "@effect/vitest";
import { Effect, Option, Schema } from "effect";
import { Component, Mount, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Story } from "effect/ui/testing";

import { MarketId } from "../../src/domain/borrow/ids.ts";
import {
  completedMountAnimationStep,
  MountAnimationKey,
} from "../../src/features/mount-animation/index.ts";
import {
  PendingActionsCount,
  PendingActionsCountEvents,
} from "../../src/features/portfolio/components/pending-actions-count.ts";
import { TrackEvent } from "../../src/features/tracking/views.ts";
import { WalletKey } from "../../src/features/wallet/views.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../src/features/widget-instance/index.ts";
import { CompactLayoutNoDeps } from "../../src/layouts/compact/layout.ts";
import { DashboardLayoutNoDeps } from "../../src/layouts/dashboard/layout.ts";
import { CaptureScroll, ScrollToTop } from "../../src/layouts/return-scroll.ts";
import { CompactRoute, DashboardRoute } from "../../src/layouts/routes.ts";
import type { HostInput } from "../../src/services/config/host-configuration.ts";
import { standaloneTranslator } from "../../src/services/translation/widget-translation.ts";
import { walletScopeFromState } from "../../src/services/wallet/wallet-scope-adapter.ts";
import {
  disconnectedNormalizedWalletState,
  type NormalizedWalletState,
} from "../../src/services/wallet/wallet-state.ts";
import { instanceSeed } from "../support/instance-seed.ts";
import { connectedWallet, walletShare } from "../support/wallet.ts";

const frame = {
  revealOnMount: true,
  poweredByLabel: "Powered by",
  brandName: "StakeKit",
  walletScope: null,
  borrowEnabled: false,
  tracksExternalRequests: false,
};

const share = (host: HostInput = { apiKey: "key" }) =>
  Effect.map(instanceSeed(host), (seed): WidgetInstanceShare => ({
    configuration: seed.configuration,
    initParams: seed.initParams,
    translator: standaloneTranslator(),
    geoBlock: false,
  }));

const mounting = { finished: false, revealReady: false };
const mounted = { finished: true, revealReady: true };

const compact = (
  initialPath: string,
  mountAnimation = mounting,
  connection: NormalizedWalletState = disconnectedNormalizedWalletState
) =>
  Effect.gen(function* () {
    const s = yield* Story.make(CompactLayoutNoDeps, {
      initialPath,
      ...frame,
      walletScope: walletScopeFromState(connection),
    });
    return s
      .shared(WidgetInstanceKey, yield* share())
      .shared(MountAnimationKey, mountAnimation)
      .shared(WalletKey, walletShare(connection));
  });

describe("CompactLayout", () => {
  it.effect("starts at its initial route and follows the Router", () =>
    Effect.gen(function* () {
      const s = yield* compact(
        "/activity/action-1",
        mounting,
        connectedWallet()
      );
      assert.strictEqual(s.model.route._tag, "ActivityAction");

      s.send({ _tag: "ChangedRoute", route: CompactRoute.Positions() });
      assert.strictEqual(s.model.route._tag, "Positions");
      // Not Earn: the mount animation has no Earn page step to wait for.
      s.sent(MountAnimationKey, completedMountAnimationStep("all"));
    })
  );

  it.effect("sends the Compact Layout from Borrow to Earn", () =>
    Effect.gen(function* () {
      const s = yield* compact("/borrow");
      assert.strictEqual(s.model.route._tag, "Earn");
    })
  );

  it.effect("finishes the layout step when the frame opens on Earn", () =>
    Effect.gen(function* () {
      const s = yield* compact("/");

      s.send({ _tag: "RevealedFrame" });
      s.sent(MountAnimationKey, completedMountAnimationStep("layout"));

      s.send({ _tag: "EnteredEarnPage" });
      s.sent(MountAnimationKey, completedMountAnimationStep("earnPage"));
    })
  );

  it.effect("finishes every step when the frame opens on another tab", () =>
    Effect.gen(function* () {
      const s = yield* compact("/positions");

      s.send({ _tag: "RevealedFrame" });
      s.sent(MountAnimationKey, completedMountAnimationStep("all"));
    })
  );

  it.effect("tracks a tab press and goes to the tab", () =>
    Effect.gen(function* () {
      const s = yield* compact("/");

      s.send({ _tag: "SelectedTab", tab: "activity" })
        .expectExact(TrackEvent, Router.Push)
        .resolve(TrackEvent, Component.noop)
        .resolve(Router.Push, "navigated");
    })
  );

  it.effect("tracks Back and goes back", () =>
    Effect.gen(function* () {
      const s = yield* compact("/review", mounting, connectedWallet());

      s.send({ _tag: "PressedBack" })
        .expectExact(TrackEvent, Router.Back)
        .resolve(TrackEvent, Component.noop)
        .resolve(Router.Back, "navigated");
    })
  );

  it.effect("resets the scroll once the next page is in place", () =>
    Effect.gen(function* () {
      const s = yield* compact("/", mounted);

      s.shared(WalletKey, walletShare(connectedWallet())).send({
        _tag: "ChangedRoute",
        route: CompactRoute.EarnReview(),
      });
      assert.strictEqual(s.model.scroll, "pending");
      s.expectExact(CaptureScroll).resolve(CaptureScroll, {
        _tag: "CapturedScroll",
        surface: "form",
        position: { left: 0, top: 180 },
      });

      s.send({ _tag: "ExitedPages" })
        .expectExact(ScrollToTop)
        .resolve(ScrollToTop, Component.noop);
      assert.strictEqual(s.model.scroll, "idle");

      s.send({ _tag: "ChangedRoute", route: CompactRoute.Earn() })
        .send({ _tag: "ExitedPages" })
        .expectNone();
      assert.strictEqual(s.model.scroll, "restore");
    })
  );

  it.effect(
    "resets the scroll at once when the page stays, such as a tab",
    () =>
      Effect.gen(function* () {
        const s = yield* compact("/");

        s.send({ _tag: "ChangedRoute", route: CompactRoute.Activity() })
          .sent(MountAnimationKey, completedMountAnimationStep("all"))
          .expectExact(ScrollToTop)
          .resolve(ScrollToTop, Component.noop);
      })
  );

  it.effect("keeps the scroll when the host turns the reset off", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(CompactLayoutNoDeps, {
        initialPath: "/",
        ...frame,
      });
      s.shared(
        WidgetInstanceKey,
        yield* share({ apiKey: "key", disableAutoScrollToTop: true })
      )
        .shared(MountAnimationKey, mounted)
        .shared(WalletKey, walletShare(connectedWallet()));

      s.send({ _tag: "ChangedRoute", route: CompactRoute.EarnReview() });
      assert.strictEqual(s.model.scroll, "idle");
      s.send({ _tag: "ExitedPages" }).expectNone();
    })
  );
});

describe("CompactLayout tab warming", () => {
  const scope = walletScopeFromState(connectedWallet());
  const warms = (subscriptions: ReadonlyArray<string>) =>
    subscriptions.some((key) => key.startsWith("warm-tabs:"));

  it.effect("warms the tabs of the connected wallet's scope", () =>
    Effect.gen(function* () {
      const s = yield* compact("/positions");
      assert.isFalse(warms(s.subscriptions));

      s.props((props) => ({ ...props, walletScope: scope }));
      assert.isTrue(warms(s.subscriptions));

      s.props((props) => ({ ...props, walletScope: null }));
      assert.isFalse(warms(s.subscriptions));
    })
  );
});

describe("the Layouts' wallet-scope routes", () => {
  const position = Option.getOrThrow(
    CompactRoute.parse("/positions/yield-1/default")
  );
  const other = connectedWallet({
    address: "0x2222222222222222222222222222222222222222",
  });

  const compactAt = (route: CompactRoute) =>
    Effect.gen(function* () {
      const s = yield* compact("/", mounted);
      return s
        .shared(WalletKey, walletShare(connectedWallet()))
        .send({ _tag: "ChangedRoute", route });
    });

  it.effect(
    "leaves a position's page for Earn once the wallet disconnects",
    () =>
      Effect.gen(function* () {
        const s = yield* compactAt(position);
        assert.strictEqual(s.model.route._tag, "PositionDetails");

        s.shared(WalletKey, walletShare())
          .expectExact(Router.replace(CompactRoute, CompactRoute.Earn()))
          .resolve(Router.Replace, "navigated");
      })
  );

  it.effect(
    "leaves an action's details for Activity when another owner connects",
    () =>
      Effect.gen(function* () {
        const s = yield* compactAt(
          Option.getOrThrow(CompactRoute.parse("/activity/action-1"))
        );

        s.shared(WalletKey, walletShare(other))
          .expectExact(Router.replace(CompactRoute, CompactRoute.Activity()))
          .resolve(Router.Replace, "navigated");
      })
  );

  it.effect("keeps the page while the same owner switches chains", () =>
    Effect.gen(function* () {
      const s = yield* compactAt(position);

      s.shared(
        WalletKey,
        walletShare({ ...connectedWallet(), status: "connecting" })
      );
      s.expectExact();
      assert.strictEqual(s.model.route._tag, "PositionDetails");
    })
  );

  it.effect("sends a guarded route away without a wallet", () =>
    Effect.gen(function* () {
      const s = yield* compact("/", mounted);

      s.send({ _tag: "ChangedRoute", route: position })
        .expectExact(Router.replace(CompactRoute, CompactRoute.Earn()))
        .resolve(Router.Replace, "navigated");
      assert.strictEqual(s.model.route._tag, "Earn");
    })
  );

  it.effect(
    "a replacement wallet returns to the start of Manage, not the previous owner's position",
    () =>
      Effect.gen(function* () {
        const s = yield* dashboard("/positions");
        s.send({
          _tag: "OpenedPosition",
          visit: {
            anchor: { key: "earn:yield-1:default", offset: 17 },
            order: ["earn:yield-1:default", "earn:yield-2:default"],
          },
        })
          .send({ _tag: "ChangedRoute", route: position })
          .resolve(CaptureScroll, {
            _tag: "CapturedScroll",
            surface: "positions",
            position: { top: 80, left: 0 },
          })
          .send({ _tag: "ExitedPages" })
          .resolve(ScrollToTop, Component.noop)
          .shared(WalletKey, walletShare(other))
          .resolve(Router.Replace, "navigated")
          .send({ _tag: "ChangedRoute", route: DashboardRoute.Positions() })
          .send({ _tag: "ExitedPages" })
          .expectExact(ScrollToTop)
          .resolve(ScrollToTop, Component.noop);
        assert.isNull(s.model.saved.visit);
      })
  );

  it.effect("leaves a Dashboard position's page for Manage", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(DashboardLayoutNoDeps, {
        initialPath: "/",
        ...frame,
      });
      s.shared(WidgetInstanceKey, yield* share())
        .shared(MountAnimationKey, mounted)
        .shared(WalletKey, walletShare(connectedWallet()))
        .send({
          _tag: "ChangedRoute",
          route: Option.getOrThrow(
            DashboardRoute.parse("/positions/yield-1/default")
          ),
        })
        .shared(WalletKey, walletShare())
        .expectExact(Router.replace(DashboardRoute, DashboardRoute.Positions()))
        .resolve(Router.Replace, "navigated");
    })
  );
});

// The wallet can leave while no Layout is shown, as under maintenance.
describe("A Layout that starts on a wallet's page without the wallet", () => {
  it.effect("starts where the page's guard leads", () =>
    Effect.gen(function* () {
      const position = "/positions/yield-1/default";
      const narrow = yield* compact(position);
      assert.strictEqual(narrow.model.route._tag, "Earn");

      const wide = yield* Story.make(DashboardLayoutNoDeps, {
        initialPath: position,
        ...frame,
      });
      assert.strictEqual(wide.model.route._tag, "Positions");
    })
  );
});

// A Layout remounts on the page shown, as when the host changes `layout`.
describe("A Layout that starts on a wallet's page with the wallet", () => {
  const owner = connectedWallet();
  const other = connectedWallet({
    address: "0x2222222222222222222222222222222222222222",
  });

  it.effect("leaves it once another account connects", () =>
    Effect.gen(function* () {
      const narrow = yield* compact("/review", mounted, owner);
      assert.strictEqual(narrow.model.route._tag, "EarnReview");
      narrow
        .shared(WalletKey, walletShare(other))
        .expectExact(Router.replace(CompactRoute, CompactRoute.Earn()))
        .resolve(Router.Replace, "navigated");

      const wide = yield* Story.make(DashboardLayoutNoDeps, {
        initialPath: "/review",
        ...frame,
        walletScope: walletScopeFromState(owner),
      });
      wide
        .shared(WidgetInstanceKey, yield* share())
        .shared(MountAnimationKey, mounted)
        .shared(WalletKey, walletShare(owner));
      assert.strictEqual(wide.model.route._tag, "EarnReview");
      wide
        .shared(WalletKey, walletShare(other))
        .expectExact(Router.replace(DashboardRoute, DashboardRoute.Earn()))
        .resolve(Router.Replace, "navigated");
    })
  );
});

describe("CompactLayout view", () => {
  it.effect("offers Back off the tab pages", () =>
    Effect.gen(function* () {
      const back = HtmlLocator.role("button", { name: "Back" });
      const review = yield* HtmlScene.make(CompactLayoutNoDeps, {
        initialPath: "/review",
        ...frame,
        walletScope: walletScopeFromState(connectedWallet()),
      });
      review
        .shared(WidgetInstanceKey, yield* share())
        .shared(MountAnimationKey, mounted)
        // Earn's entry owner, above the routes, follows the wallet.
        .shared(WalletKey, walletShare(connectedWallet()))
        .expect(back)
        .toExist();
    })
  );
});

describe("DashboardLayout", () => {
  it.effect(
    "mounts Borrow and ends the mount animation as the frame opens",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(DashboardLayoutNoDeps, {
          initialPath: "/borrow",
          ...frame,
        });
        s.shared(WidgetInstanceKey, yield* share())
          .shared(MountAnimationKey, mounting)
          .shared(WalletKey, walletShare());
        assert.deepStrictEqual(s.model.route, DashboardRoute.Borrow());

        s.send({ _tag: "RevealedFrame" });
        s.sent(MountAnimationKey, completedMountAnimationStep("all"));
      })
  );
});

const dashboard = (
  initialPath: string,
  host: HostInput = { apiKey: "key", layout: "dashboard" }
) =>
  Effect.gen(function* () {
    const s = yield* Story.make(DashboardLayoutNoDeps, {
      initialPath,
      ...frame,
      borrowEnabled: host.borrowEnabled === true,
    });
    return s
      .shared(WidgetInstanceKey, yield* share(host))
      .shared(MountAnimationKey, mounted)
      .shared(WalletKey, walletShare(connectedWallet()));
  });

describe("A closed Borrow market's Review, opened from Manage", () => {
  it.effect("returns to the place it was opened from", () =>
    Effect.gen(function* () {
      const s = yield* dashboard("/positions", {
        apiKey: "key",
        borrowEnabled: true,
        layout: "dashboard",
      });
      const visit = {
        anchor: { key: "borrow-unmanaged:m:debt:0x1", offset: 17 },
        order: ["borrow-unmanaged:m:debt:0x1"],
      };
      s.send({ _tag: "OpenedPosition", visit })
        .send({
          _tag: "ChangedRoute",
          route: DashboardRoute.BorrowPositionReview({
            params: { marketId: MarketId.make("m") },
            search: {},
          }),
        })
        .resolve(CaptureScroll, {
          _tag: "CapturedScroll",
          surface: "positions",
          position: { top: 80, left: 0 },
        })
        .send({ _tag: "ExitedPages" })
        .resolve(ScrollToTop, Component.noop)
        .send({ _tag: "ChangedRoute", route: DashboardRoute.Positions() });
      assert.deepStrictEqual(s.model.saved.visit, visit);
      assert.deepStrictEqual(s.model.saved.positions, { top: 80, left: 0 });
    })
  );
});

describe("DashboardLayout tabs", () => {
  it.effect("tracks a section tab's press and goes to the section", () =>
    Effect.gen(function* () {
      const s = yield* dashboard("/");
      s.send({ _tag: "SelectedTab", tab: "activity" })
        .expectExact(
          TrackEvent,
          Router.push(DashboardRoute, DashboardRoute.Activity())
        )
        .resolve(TrackEvent, Component.noop)
        .resolve(Router.Push, "navigated");
    })
  );
});

describe.each([
  // Compact's header comes and goes with the wallet, starting its tabs anew.
  { name: "Compact", layout: CompactLayoutNoDeps, restartsTabs: true },
  { name: "Dashboard", layout: DashboardLayoutNoDeps, restartsTabs: false },
])("$name Layout's attention count", ({ layout, restartsTabs }) => {
  const wallet = connectedWallet();
  const other = connectedWallet({
    address: "0x2222222222222222222222222222222222222222",
  });
  const scope = Option.getOrThrow(
    Option.fromNullishOr(walletScopeFromState(wallet))
  );
  const badge = HtmlLocator.role("tab", { name: /3 actions to take/ });
  // The tab row's own mount, never run here: a Scene matches it by name.
  const TabsRail = Mount.make(
    "TabsRail",
    { args: { value: Schema.String } },
    () => Effect.succeed(Component.noop)
  );

  it.effect("shows only for the wallet it was counted for", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(layout as typeof CompactLayoutNoDeps, {
        initialPath: "/positions",
        ...frame,
        walletScope: scope,
      });
      s.shared(WidgetInstanceKey, yield* share())
        .shared(MountAnimationKey, mounted)
        .shared(WalletKey, walletShare(wallet))
        .mounted(TabsRail)
        .childEmit(
          PendingActionsCount,
          "pending-actions",
          PendingActionsCountEvents.Counted({ scope, count: 3 })
        )
        .expect(badge)
        .toExist();

      // Disconnected, then another wallet, whose positions haven't loaded.
      for (const next of [disconnectedNormalizedWalletState, other]) {
        s.shared(WalletKey, walletShare(next));
        if (restartsTabs) s.mounted(TabsRail);
        s.props((props) => ({
          ...props,
          walletScope: walletScopeFromState(next),
        }))
          .expect(badge)
          .toBeAbsent();
      }
    })
  );
});

describe("DashboardLayout Yield Category tabs", () => {
  // The Dashboard groups Earn by Yield Category unless the host says not to.
  const grouped: HostInput = { apiKey: "key", layout: "dashboard" };
  type Dashboard = Effect.Success<ReturnType<typeof dashboard>>;

  /** The accepted category leaves the route, which the Router then delivers. */
  const droppedCategory = (s: Dashboard) =>
    s
      .expectExact(
        Router.patchSearch(DashboardRoute, DashboardRoute.Earn(), {
          category: undefined,
        })
      )
      .resolve(Router.PatchSearch, "navigated")
      .send({ _tag: "ChangedRoute", route: DashboardRoute.Earn() });

  it.effect(
    "opens Earn anew on a category once its navigation is accepted",
    () =>
      Effect.gen(function* () {
        const s = yield* dashboard("/activity", grouped);
        s.send({
          _tag: "ResolvedCategories",
          categories: {
            available: ["stake", "defi"],
            empty: false,
            selected: "stake",
          },
        })
          .send({ _tag: "SelectedTab", tab: "defi" })
          .expectExact(
            TrackEvent,
            Router.push(
              DashboardRoute,
              DashboardRoute.Earn({ search: { category: "defi" } })
            )
          )
          .resolve(TrackEvent, Component.noop)
          .resolve(Router.Push, "navigated");
        // Nothing changes until the Router accepts the navigation.
        assert.isNull(s.model.pendingCategory);
        assert.strictEqual(s.model.earnVisit, 0);

        s.send({
          _tag: "ChangedRoute",
          route: DashboardRoute.Earn({ search: { category: "defi" } }),
        }).pipe(droppedCategory);
        assert.strictEqual(s.model.pendingCategory, "defi");
        assert.strictEqual(s.model.earnVisit, 1);

        // Earn selected it: the tab follows Earn's own category again.
        s.send({
          _tag: "ResolvedCategories",
          categories: {
            available: ["stake", "defi"],
            empty: false,
            selected: "defi",
          },
        });
        assert.isNull(s.model.pendingCategory);
      })
  );

  it.effect(
    "keeps Earn's visit and host scroll when returning from Review",
    () =>
      Effect.gen(function* () {
        const s = yield* dashboard("/activity", grouped);
        const earn = DashboardRoute.Earn({ search: { category: "defi" } });
        s.send({ _tag: "ChangedRoute", route: earn })
          .pipe(droppedCategory)
          .send({ _tag: "ExitedPages" })
          .resolve(ScrollToTop, Component.noop)
          .send({
            _tag: "ResolvedCategories",
            categories: {
              available: ["stake", "defi"],
              empty: false,
              selected: "defi",
            },
          })
          // A Campaign Offer on Earn selects a yield of another category.
          .send({
            _tag: "ResolvedCategories",
            categories: {
              available: ["stake", "defi"],
              empty: false,
              selected: "stake",
            },
          });

        const visit = s.model.earnVisit;
        // Back leads to the route Earn was left on.
        const left = s.model.route;
        s.send({ _tag: "ChangedRoute", route: DashboardRoute.EarnReview() })
          .expectNone()
          .send({ _tag: "ChangedRoute", route: left })
          .expectNone();
        assert.strictEqual(s.model.earnVisit, visit);
        assert.isNull(s.model.pendingCategory);
        assert.strictEqual(s.model.leavingFlow?._tag, "EarnReview");
      })
  );

  it.effect("follows Earn after its own category's tab was opened again", () =>
    Effect.gen(function* () {
      const s = yield* dashboard("/activity", grouped);
      const available = ["stake", "defi"] as const;
      s.send({
        _tag: "ResolvedCategories",
        categories: { available, empty: false, selected: "stake" },
      })
        .send({
          _tag: "ChangedRoute",
          route: DashboardRoute.Earn({ search: { category: "stake" } }),
        })
        .pipe(droppedCategory)
        .send({ _tag: "ExitedPages" })
        .resolve(ScrollToTop, Component.noop)
        // A Campaign Offer on Earn selects a yield of another category.
        .send({
          _tag: "ResolvedCategories",
          categories: { available, empty: false, selected: "defi" },
        });

      assert.strictEqual(
        s.model.pendingCategory ?? s.model.categories.selected,
        "defi"
      );
    })
  );

  it.effect("asks once for a category Earn has nothing in", () =>
    Effect.gen(function* () {
      const s = yield* dashboard("/", grouped);
      s.send({
        _tag: "ResolvedCategories",
        categories: { available: ["defi"], empty: false, selected: "defi" },
      })
        .send({
          _tag: "ChangedRoute",
          route: DashboardRoute.Earn({ search: { category: "stake" } }),
        })
        .pipe(droppedCategory);
      assert.strictEqual(s.model.pendingCategory, "stake");

      s.send({ _tag: "EarnTookCategory", category: "stake" });
      assert.isNull(s.model.pendingCategory);
    })
  );

  it.effect("keeps Earn's page on a route change within Earn", () =>
    Effect.gen(function* () {
      const s = yield* dashboard("/", grouped);
      s.send({ _tag: "ChangedRoute", route: DashboardRoute.Earn() });
      assert.strictEqual(s.model.earnVisit, 0);
      assert.isNull(s.model.pendingCategory);
    })
  );
});

describe("DashboardLayout tab warming", () => {
  const scope = walletScopeFromState(connectedWallet());
  const warms = (subscriptions: ReadonlyArray<string>) =>
    subscriptions.some((key) => key.startsWith("warm-tabs:"));

  it.effect("warms the tabs from Earn once Earn's tokens are ready", () =>
    Effect.gen(function* () {
      const s = yield* dashboard("/");
      s.props((props) => ({ ...props, walletScope: scope }));
      assert.isFalse(warms(s.subscriptions));

      s.send({ _tag: "EarnTokensReady" });
      assert.isTrue(warms(s.subscriptions));
    })
  );

  it.effect("warms the tabs from Borrow once its markets load", () =>
    Effect.gen(function* () {
      const s = yield* dashboard("/borrow", {
        apiKey: "key",
        layout: "dashboard",
        borrowEnabled: true,
      });
      s.props((props) => ({ ...props, walletScope: scope }));
      assert.isFalse(warms(s.subscriptions));

      s.send({ _tag: "BorrowMarketsReady" });
      assert.isTrue(warms(s.subscriptions));
    })
  );

  it.effect("warms the tabs at once from Activity", () =>
    Effect.gen(function* () {
      const s = yield* dashboard("/activity");
      s.props((props) => ({ ...props, walletScope: scope }));
      assert.isTrue(warms(s.subscriptions));
    })
  );
});

describe("DashboardLayout while Borrow is off", () => {
  it.effect.each([
    ["/borrow/review", DashboardRoute.Earn()],
    ["/positions/borrow/market-1", DashboardRoute.Positions()],
  ] as const)("sends %s away from Borrow", ([path, fallback]) =>
    Effect.gen(function* () {
      const s = yield* Story.make(DashboardLayoutNoDeps, {
        initialPath: "/",
        ...frame,
      });
      const route = Option.getOrThrow(DashboardRoute.parse(path));
      s.shared(WidgetInstanceKey, yield* share({ apiKey: "key" }))
        .shared(MountAnimationKey, mounted)
        .send({ _tag: "ChangedRoute", route })
        .expectExact(Router.replace(DashboardRoute, fallback))
        .resolve(Router.Replace, "navigated");
      assert.strictEqual(s.model.route._tag, "Earn");
    })
  );

  it.effect("follows Borrow routes while Borrow is on", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(DashboardLayoutNoDeps, {
        initialPath: "/",
        ...frame,
      });
      s.shared(
        WidgetInstanceKey,
        yield* share({
          apiKey: "key",
          borrowEnabled: true,
          layout: "dashboard",
        })
      )
        .shared(MountAnimationKey, mounted)
        .shared(WalletKey, walletShare(connectedWallet()))
        .send({ _tag: "ChangedRoute", route: DashboardRoute.BorrowReview() });
      assert.strictEqual(s.model.route._tag, "BorrowReview");
    })
  );
});
