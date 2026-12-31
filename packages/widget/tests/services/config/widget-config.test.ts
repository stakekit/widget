import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, Stream } from "effect";

import type { YieldWidgetConfiguration } from "../../../src/public-api/types.ts";
import type { HostConfiguration } from "../../../src/services/config/host-configuration.ts";
import {
  diffWidgetWalletConfig,
  selectWidgetBootstrapSnapshot,
} from "../../../src/services/config/widget-bootstrap-snapshot.ts";
import {
  connectContextAt,
  WidgetConfigService,
} from "../../../src/services/config/widget-config.ts";
import {
  getTestWidgetConfig,
  widgetConfigLayer,
} from "../../support/widget-config.ts";

const walletTopology = (overrides: HostConfiguration = {}) =>
  selectWidgetBootstrapSnapshot(
    getTestWidgetConfig({ ...overrides, apiKey: "api-key", variant: "default" })
  ).wallet;

describe("WidgetConfigService", () => {
  it.effect(
    "derives Layout, grouping, and canonical orders from Host Configuration",
    () =>
      Effect.gen(function* () {
        const current = yield* WidgetConfigService.use(
          (config) => config.current
        ).pipe(
          Effect.provide(
            widgetConfigLayer({
              apiKey: "api-key",
              layout: "dashboard",
              yieldCategoryOrder: ["stake", "stake", "rwa"],
              preferredTokenYieldsPerNetwork: {
                ethereum: {
                  "ETHEREUM-ETH": "ethereum-eth-native-staking",
                },
              },
              variant: "default",
            })
          )
        );

        expect(current).toMatchObject({
          earnCategoryGrouping: true,
          layout: "Dashboard",
          yieldCategoryOrder: ["stake", "rwa", "defi"],
          mountAnimationStartsFinished: true,
          preferredTokenYieldsPerNetwork: {
            ethereum: {
              "ethereum-eth": "ethereum-eth-native-staking",
            },
          },
          yieldGrouping: "category",
        });
      })
  );

  it.effect(
    "keeps a Compact host's category grouping without Earn category tabs",
    () =>
      Effect.gen(function* () {
        const current = yield* WidgetConfigService.use(
          (config) => config.current
        ).pipe(
          Effect.provide(
            widgetConfigLayer({
              apiKey: "api-key",
              variant: "default",
              yieldGrouping: "category",
            })
          )
        );

        expect(current).toMatchObject({
          earnCategoryGrouping: false,
          layout: "Compact",
          yieldGrouping: "category",
        });
      })
  );

  it.effect(
    "canonicalizes external-provider chains and resolved Borrow API URLs",
    () =>
      Effect.gen(function* () {
        const provider = {
          sendTransaction: async () => ({
            type: "success" as const,
            txHash: "hash",
          }),
          signMessage: async () => ({
            type: "success" as const,
            signature: "0xSignature",
          }),
          switchChain: async () => {},
        };
        const current = yield* WidgetConfigService.use(
          (config) => config.current
        ).pipe(
          Effect.provide(
            widgetConfigLayer({
              apiKey: "api-key",
              borrowApiUrl: "  https://borrow.example.com///  ",
              externalProviders: {
                currentAddress: "0xWallet",
                provider,
                supportedChainIds: [137, 1, 137, 10],
                type: "generic",
              },
              variant: "default",
            })
          )
        );

        expect(current.borrowApiUrl).toBe("https://borrow.example.com");
        expect(current.externalProviders?.supportedChainIds).toEqual([
          1, 10, 137,
        ]);
        expect(current.externalProviders?.provider).toBe(provider);
      })
  );

  it.effect("normalizes validator policy addresses by network identity", () =>
    Effect.gen(function* () {
      const current = yield* WidgetConfigService.use(
        (config) => config.current
      ).pipe(
        Effect.provide(
          widgetConfigLayer({
            apiKey: "api-key",
            validatorsConfig: {
              cosmos: {
                blocked: ["CosmosValidator", "cosmosvalidator"],
              },
              ethereum: {
                allowed: ["0xAbC", "0xabc"],
                blocked: ["0xDeF", "0xdef"],
                preferred: ["0xF00", "0xf00"],
                preferredOrder: "listed",
              },
            },
            variant: "default",
          })
        )
      );

      expect(current.validatorsConfig).toBeInstanceOf(Map);
      expect(current.validatorsConfig.get("cosmos")).toEqual({
        allowed: undefined,
        blocked: new Set(["CosmosValidator", "cosmosvalidator"]),
        mergePreferredWithDefault: true,
        preferred: undefined,
        preferredOnly: false,
        preferredOrder: "rewardRate",
      });
      expect(current.validatorsConfig.get("ethereum")).toEqual({
        allowed: new Set(["0xabc"]),
        blocked: new Set(["0xdef"]),
        mergePreferredWithDefault: true,
        preferred: ["0xf00"],
        preferredOnly: false,
        preferredOrder: "listed",
      });
    })
  );

  it.effect(
    "publishes the current value immediately and valid dynamic updates",
    () =>
      Effect.gen(function* () {
        const values = yield* Effect.gen(function* () {
          const config = yield* WidgetConfigService;
          const collected = yield* config.values.pipe(
            Stream.take(2),
            Stream.runCollect,
            Effect.forkScoped({ startImmediately: true })
          );

          yield* Effect.yieldNow;
          yield* config.apply(
            getTestWidgetConfig({
              apiKey: "api-key",
              hideNetworkLogo: true,
              variant: "default",
            })
          );
          return yield* Fiber.join(collected);
        }).pipe(
          Effect.provide(
            widgetConfigLayer({ apiKey: "api-key", variant: "default" })
          ),
          Effect.scoped
        );

        expect(values.map((value) => value.hideNetworkLogo)).toEqual([
          false,
          true,
        ]);
      })
  );

  it.effect(
    "keeps a held Layout's settings, applies the rest, and shows the latest Layout once released",
    () =>
      Effect.gen(function* () {
        const config = yield* WidgetConfigService;
        const shown = Effect.map(config.current, (current) => ({
          layout: current.layout,
          grouping: current.yieldGrouping,
          categoryTabs: current.earnCategoryGrouping,
          condensed: current.hostProfile.earnPresentation.condensed,
          hideNetworkLogo: current.hideNetworkLogo,
        }));
        const dashboard = {
          layout: "Dashboard",
          grouping: "category",
          categoryTabs: true,
          condensed: true,
        };

        yield* config.holdLayout(true);
        yield* config.apply(
          getTestWidgetConfig({ apiKey: "api-key", hideNetworkLogo: true })
        );
        expect(yield* shown).toEqual({ ...dashboard, hideNetworkLogo: true });

        yield* config.holdLayout(false);
        expect(yield* shown).toEqual({
          layout: "Compact",
          grouping: "flat",
          categoryTabs: false,
          condensed: false,
          hideNetworkLogo: true,
        });
      }).pipe(
        Effect.provide(
          widgetConfigLayer({ apiKey: "api-key", layout: "dashboard" })
        )
      )
  );

  it.effect("treats a changed host function identity as an update", () =>
    Effect.gen(function* () {
      const first: NonNullable<YieldWidgetConfiguration["mapWalletFn"]> = (
        wallet
      ) => wallet;
      const second: NonNullable<YieldWidgetConfiguration["mapWalletFn"]> = (
        wallet
      ) => wallet;
      const values = yield* WidgetConfigService.use((config) =>
        Effect.gen(function* () {
          const collected = yield* config.values.pipe(
            Stream.take(2),
            Stream.runCollect,
            Effect.forkScoped({ startImmediately: true })
          );
          yield* Effect.yieldNow;
          yield* config.apply(
            getTestWidgetConfig({
              apiKey: "api-key",
              mapWalletFn: second,
              variant: "default",
            })
          );
          return yield* Fiber.join(collected);
        })
      ).pipe(
        Effect.provide(
          widgetConfigLayer({
            apiKey: "api-key",
            mapWalletFn: first,
            variant: "default",
          })
        ),
        Effect.scoped
      );

      expect(values.map((value) => value.mapWalletFn)).toEqual([first, second]);
    })
  );
});

describe("connectContextAt", () => {
  it.each([
    ["?embed=true", true],
    ["?tab=earn&embed=1", true],
    ["?embed=false", false],
    ["?embed=0", false],
    ["?embed", false],
    ["", false],
  ])("reads Ledger Live mode from %j as %s", (search, isLedgerLive) => {
    const href = `https://host.test/${search}`;
    expect(connectContextAt(href)).toEqual({ href, isLedgerLive });
  });
});

describe("wallet topology difference", () => {
  it("reports nothing for separately built but equal configurations", () => {
    const difference = diffWidgetWalletConfig(
      walletTopology({ chainIconMapping: { ethereum: "eth.svg" } }),
      walletTopology({ chainIconMapping: { ethereum: "eth.svg" } })
    );

    expect(difference).toEqual({ material: [], opaque: [] });
  });

  it("reports record mappings by value", () => {
    const difference = diffWidgetWalletConfig(
      walletTopology({ chainIconMapping: { ethereum: "next.svg" } }),
      walletTopology({ chainIconMapping: { ethereum: "eth.svg" } })
    );

    expect(difference.material).toEqual(["chainIconMapping"]);
    expect(difference.opaque).toEqual([]);
  });

  it("reports host functions as opaque rather than material", () => {
    const difference = diffWidgetWalletConfig(
      walletTopology({
        chainIconMapping: () => "eth.svg",
        mapWalletFn: (wallet) => wallet,
      }),
      walletTopology({
        chainIconMapping: () => "eth.svg",
        mapWalletFn: (wallet) => wallet,
      })
    );

    expect(difference.material).toEqual([]);
    expect(difference.opaque).toEqual(["chainIconMapping", "mapWalletFn"]);
  });

  it("separates a material change from a simultaneous function change", () => {
    const difference = diffWidgetWalletConfig(
      walletTopology({ isSafe: true, mapWalletFn: (wallet) => wallet }),
      walletTopology({ isSafe: false, mapWalletFn: (wallet) => wallet })
    );

    expect(difference.material).toEqual(["isSafe"]);
    expect(difference.opaque).toEqual(["mapWalletFn"]);
  });
});
