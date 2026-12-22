import { assert, describe, expect, it, layer } from "@effect/vitest";
import {
  Cause,
  DateTime,
  Effect,
  Layer,
  Schema,
  SubscriptionRef,
} from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story, TestHost } from "effect/ui/testing";

import {
  CheckHealth,
  InstanceEvents,
  SwitchChainForHost,
  WalletModalState,
  WalletScope,
  WalletScopeEvents,
  WalletScopeMessage,
  WalletScopeNoDeps,
  WidgetInstanceMessage,
  WidgetInstanceNoDeps,
  WidgetInstanceState,
} from "../../src/app/widget-instance.ts";
import { WalletKey } from "../../src/features/wallet/views.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../src/features/widget-instance/index.ts";
import { CompactLayout, DashboardLayout } from "../../src/layouts/layouts.ts";
import { checkHostConfiguration } from "../../src/services/config/host-configuration.ts";
import { WidgetConfigService } from "../../src/services/config/widget-config.ts";
import { GeoBlockService } from "../../src/services/geoblocking.ts";
import {
  standaloneTranslator,
  WidgetTranslation,
} from "../../src/services/translation/widget-translation.ts";
import { instanceSeed, plainConnect } from "../support/instance-seed.ts";
import { walletShare } from "../support/wallet.ts";

const translator = standaloneTranslator();

const share = (
  seed: Effect.Success<ReturnType<typeof instanceSeed>>
): WidgetInstanceShare => ({
  configuration: seed.configuration,
  initParams: seed.initParams,
  translator,
  geoBlock: false,
});

/** No wallet connected yet, as the wallet scope's owner first shares it. */
const wallet = walletShare();

const timestamp = DateTime.makeUnsafe("2026-12-09T00:00:00.000Z");
const healthy = { status: "OK", timestamp } as const;
const down = { status: "FAIL", timestamp } as const;

describe("WidgetInstance", () => {
  it.effect("shows the under-maintenance screen while the API is down", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const s = yield* HtmlScene.make(WidgetInstanceNoDeps, {
        seed,
        translator,
        switchRequest: null,
      });

      s.shared(WidgetInstanceKey, share(seed))
        .loaded("health", down)
        .expect(Locator.testId("under-maintenance"))
        .toHaveText(/Under maintenance/)
        .loaded("health", healthy)
        .expect(Locator.testId("under-maintenance"))
        .toBeAbsent();
    })
  );

  it.effect(
    "keeps the wallet scope, and the wallet requests it runs, under the maintenance notice",
    () =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key" });
        const s = yield* HtmlScene.make(WidgetInstanceNoDeps, {
          seed,
          translator,
          switchRequest: null,
        });
        const wallets = (underMaintenance: boolean) =>
          expect.objectContaining({
            _tag: "Child",
            key: "wallets:0",
            props: expect.objectContaining({ underMaintenance }),
          });

        s.shared(WidgetInstanceKey, share(seed)).loaded("health", healthy);
        expect(s.root.children).toContainEqual(wallets(false));

        s.loaded("health", down)
          .expect(Locator.testId("under-maintenance"))
          .toExist();
        expect(s.root.children).toContainEqual(wallets(true));
      })
  );

  it.effect("starts the Layout at the route the tab init param picks", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed(
        { apiKey: "key", layout: "dashboard", borrowEnabled: true },
        { href: "https://host.test/?tab=borrow", isLedgerLive: false }
      );
      const s = yield* HtmlScene.make(WidgetInstanceNoDeps, {
        seed,
        translator,
        switchRequest: null,
      });

      s.shared(WidgetInstanceKey, share(seed)).loaded("health", healthy);

      expect(s.root.children?.[0]).toMatchObject({
        _tag: "Child",
        key: "wallets:0",
        props: { layout: "Dashboard", initialPath: "/borrow" },
      });
    })
  );

  it.effect("tells the root the Layout it shows, once per change", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const dashboard = yield* instanceSeed({
        apiKey: "key",
        layout: "dashboard",
      });
      const s = yield* Story.make(WidgetInstanceNoDeps, {
        seed,
        translator,
        switchRequest: null,
      });

      s.shared(WidgetInstanceKey, share(seed))
        .loaded("health", healthy)
        .shared(WidgetInstanceKey, share(dashboard))
        .emitted(InstanceEvents.ChangedLayout({ layout: "Dashboard" }))
        // Another shared value in the same Layout: nothing left to acknowledge.
        .shared(WidgetInstanceKey, share(dashboard));
    })
  );

  it.effect("checks the API's health again on Try again", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const s = yield* Story.make(WidgetInstanceNoDeps, {
        seed,
        translator,
        switchRequest: null,
      });

      s.shared(WidgetInstanceKey, share(seed))
        .loaded("health", down)
        .send(WidgetInstanceMessage.PressedCheckHealth())
        .expectExact(CheckHealth)
        .resolve(CheckHealth, Component.noop);
    })
  );

  it.effect(
    "starts the wallets again as maintenance ends, only if they failed",
    () =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key" });
        const s = yield* HtmlScene.make(WidgetInstanceNoDeps, {
          seed,
          translator,
          switchRequest: null,
        });
        const start = (index: number) =>
          expect.objectContaining({ _tag: "Child", key: `wallets:${index}` });

        s.shared(WidgetInstanceKey, share(seed))
          .loaded("health", down)
          .loaded("health", healthy);
        expect(s.root.children).toContainEqual(start(0));

        s.loaded("health", down)
          .childEmit(WalletScope, "wallets:0", WalletScopeEvents.FailedStart())
          .loaded("health", healthy);
        expect(s.root.children).toContainEqual(start(1));
        expect(s.root.children).not.toContainEqual(start(0));

        s.childEmit(
          WalletScope,
          "wallets:1",
          WalletScopeEvents.FailedStart()
        ).childEmit(
          WalletScope,
          "wallets:1",
          WalletScopeEvents.RequestedStart()
        );
        expect(s.root.children).toContainEqual(start(2));
      })
  );

  it.effect("reports the wallets failing to start", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const s = yield* HtmlScene.make(WidgetInstanceNoDeps, {
        seed,
        translator,
        switchRequest: null,
      });

      s.shared(WidgetInstanceKey, share(seed))
        .loaded("health", healthy)
        .childEmit(
          WalletScope,
          "wallets:0",
          InstanceEvents.Failed({ message: "The wallets could not start" })
        );

      s.emitted(
        InstanceEvents.Failed({ message: "The wallets could not start" })
      );
    })
  );
});

describe("WalletScope", () => {
  it.effect("shows the Layout the configuration selects", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const s = yield* HtmlScene.make(WalletScopeNoDeps, {
        layout: "Dashboard",
        initialPath: "/positions",
        switchRequest: null,
        underMaintenance: false,
      });

      s.shared(WidgetInstanceKey, share(seed)).shared(WalletKey, wallet);
      // A child is a leaf in a Scene: its key names the Layout.
      expect(s.root.children).toContainEqual(
        expect.objectContaining({
          _tag: "Child",
          key: "Dashboard",
          props: expect.objectContaining({ initialPath: "/positions" }),
        })
      );
    })
  );

  it.effect(
    "shows nothing in place of the Layout under the maintenance notice",
    () =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key" });
        const s = yield* HtmlScene.make(WalletScopeNoDeps, {
          layout: "Compact",
          initialPath: "/",
          switchRequest: null,
          underMaintenance: true,
        });

        s.shared(WidgetInstanceKey, share(seed))
          .shared(WalletKey, { ...wallet, noEnabledNetworks: true })
          .expect(Locator.testId("no-enabled-yields"))
          .toBeAbsent();
        expect(s.root.children ?? []).toEqual([]);
      })
  );

  it.effect("fails when the wallets cannot start", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const s = yield* Story.make(WalletScopeNoDeps, {
        layout: "Compact",
        initialPath: "/",
        switchRequest: null,
        underMaintenance: false,
      });

      s.shared(WidgetInstanceKey, share(seed))
        .shared(WalletKey, wallet)
        .send(WalletScopeMessage.FailedWallets());

      assert.strictEqual(s.model.failed, "Start");
      s.emitted(WalletScopeEvents.FailedStart()).emitted(
        InstanceEvents.Failed({ message: "The wallets could not start" })
      );
    })
  );

  it.effect("shows the widget-unavailable notice once the wallets failed", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const s = yield* HtmlScene.make(WalletScopeNoDeps, {
        layout: "Compact",
        initialPath: "/",
        switchRequest: null,
        underMaintenance: false,
      });

      s.shared(WidgetInstanceKey, share(seed))
        .shared(WalletKey, wallet)
        .given({ failed: "Start", chainState: null })
        .expect(Locator.testId("widget-unavailable"))
        .toHaveText(/Something went wrong/)
        .click(Locator.text("Try again", { exact: true }))
        .emitted(WalletScopeEvents.RequestedStart());
    })
  );

  it.effect("reports one failure when the Layout waits for the wallets", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const s = yield* Story.make(WalletScopeNoDeps, {
        layout: "Compact",
        initialPath: "/",
        switchRequest: null,
        underMaintenance: false,
      });

      s.shared(WidgetInstanceKey, share(seed))
        .shared(WalletKey, wallet)
        .send(WalletScopeMessage.FailedWallets())
        .emitted(WalletScopeEvents.FailedStart())
        .emitted(
          InstanceEvents.Failed({ message: "The wallets could not start" })
        )
        .send(WalletScopeMessage.FailedLayout())
        .expectNone();
      assert.strictEqual(s.model.failed, "Start");
    })
  );
});

describe("WalletScope and a failing Layout", () => {
  for (const [layout, component] of [
    ["Compact", CompactLayout],
    ["Dashboard", DashboardLayout],
  ] as const) {
    it.effect(`reports a defect in the ${layout} Layout`, () =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key" });
        const s = yield* HtmlScene.make(WalletScopeNoDeps, {
          layout,
          initialPath: "/",
          switchRequest: null,
          underMaintenance: false,
        });

        s.shared(WidgetInstanceKey, share(seed))
          .shared(WalletKey, wallet)
          .childFailure(component, layout, Cause.die("broken page"))
          .emitted(
            InstanceEvents.Failed({ message: "The widget failed unexpectedly" })
          )
          .expect(Locator.testId("widget-unavailable"))
          .toHaveText(/Something went wrong/)
          // The wallets started: their topology is fixed.
          .expect(Locator.text("Try again", { exact: true }))
          .toBeAbsent();
      })
    );
  }
});

describe("WalletScope and the wallet", () => {
  const props = {
    layout: "Compact" as const,
    initialPath: "/",
    switchRequest: null,
    underMaintenance: false,
  };

  it.effect("reports the wallet's chain state when it changes", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const s = yield* Story.make(WalletScopeNoDeps, props);
      const chainState = { selectedChainId: 1, chainIds: [1] };

      s.shared(WidgetInstanceKey, share(seed))
        .shared(WalletKey, wallet)
        .send(WalletScopeMessage.ChangedWallet({ chainState }))
        .emitted(InstanceEvents.ChangedChainState({ chainState }))
        .send(WalletScopeMessage.ChangedWallet({ chainState }))
        .expectNone();
    })
  );

  it.effect("switches the wallet for each switchChain the host makes", () =>
    Effect.gen(function* () {
      const seed = yield* instanceSeed({ apiKey: "key" });
      const s = yield* Story.make(WalletScopeNoDeps, props);

      s.shared(WidgetInstanceKey, share(seed))
        .shared(WalletKey, wallet)
        .props({ ...props, switchRequest: { id: 1, chainId: 10 } })
        .expectExact(SwitchChainForHost.make({ chainId: 10 }))
        .resolve(SwitchChainForHost, Component.noop)
        .props({ ...props, switchRequest: { id: 2, chainId: 10 } })
        .expectExact(SwitchChainForHost.make({ chainId: 10 }))
        .resolve(SwitchChainForHost, Component.noop);
    })
  );

  it.effect(
    "shows a notice in place of the Layout without a usable network",
    () =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key" });
        const s = yield* HtmlScene.make(WalletScopeNoDeps, props);

        s.shared(WidgetInstanceKey, share(seed))
          .shared(WalletKey, { ...wallet, noEnabledNetworks: true })
          .expect(Locator.testId("no-enabled-yields"))
          .toExist()
          .shared(WalletKey, {
            ...wallet,
            externalProviderChainsEnabled: false,
          })
          .expect(Locator.testId("network-not-supported"))
          .toExist();
      })
  );
});

describe("WalletModalState", () => {
  it.effect("shares whether a wallet SDK's modal is open", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(WalletModalState, {});

      s.subscription("presentation", { _tag: "ChangedOpen", open: true });

      assert.isTrue(s.model);
    })
  );
});

/** Shows what the instance shares, as a Feature component reads it. */
const SharedReader = Html.component({
  name: "SharedReader",
  model: Schema.Null,
  message: Schema.Never,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.p
      .attr("data-testid", "shared")
      .children(
        `${h.reads.instance.configuration.layout} ${h.reads.instance.translator.language}`
      ),
});

layer(TestHost.layer(), { buildPerTest: true })("WidgetInstanceState", (it) => {
  it.effect(
    "shares the Widget Configuration and translation, following their services",
    () =>
      Effect.gen(function* () {
        const seed = yield* instanceSeed({ apiKey: "key", language: "en" });
        const french = { ...translator, language: "fr" as const };
        const translators = yield* SubscriptionRef.make(translator);
        const Host = Component.provide(
          Component.provide(SharedReader, [
            {
              provider: WidgetInstanceState,
              props: () => ({ seed, translator }),
            },
          ]),
          Layer.mergeAll(
            Layer.succeed(WidgetConfigService, seed.service),
            Layer.succeed(
              WidgetTranslation,
              WidgetTranslation.of({
                translators: SubscriptionRef.changes(translators),
              })
            ),
            GeoBlockService.layer
          )
        );
        const play = yield* HtmlPlay.make(Host, {});
        const shared = Locator.testId("shared");

        yield* play.expect(shared).toHaveText("Compact en");

        const update = checkHostConfiguration(
          { apiKey: "key", layout: "dashboard" },
          { host: { apiKey: "key" }, ...seed },
          plainConnect
        );
        if (update._tag !== "Accepted") return assert.fail("rejected");
        yield* seed.service.apply(update.configuration);
        yield* SubscriptionRef.set(translators, french);

        yield* play.expect(shared).toHaveText("Dashboard fr");
      })
  );
});
