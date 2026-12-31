import { Effect, Layer, Stream } from "effect";

import type { WalletNetwork } from "../../src/domain/wallet/network.ts";
import { HostEvents } from "../../src/services/host-events/host-events.ts";
import { WidgetPersistence } from "../../src/services/persistence/widget-persistence.ts";
import { TrackingService } from "../../src/services/tracking/tracking-service.ts";
import {
  SolanaPlatform,
  type SolanaRuntime,
} from "../../src/services/wallet/internal/platform/solana-platform.ts";
import {
  type WagmiCoreObservation,
  WagmiPlatform,
  type WagmiPlatformService,
} from "../../src/services/wallet/internal/platform/wagmi-platform.ts";
import { WalletEnvironment } from "../../src/services/wallet/internal/platform/wallet-environment.ts";
import type { WalletController } from "../../src/services/wallet/internal/runtime/wagmi-config.ts";
import { WalletStorageCleanup } from "../../src/services/wallet/internal/runtime/wallet-storage-cleanup.ts";
import { WalletBootstrapSource } from "../../src/services/wallet/wallet-bootstrap-source.ts";
import { WalletConnectorSource } from "../../src/services/wallet/wallet-connector-source.ts";
import { WalletModal } from "../../src/services/wallet/wallet-modal.ts";
import { WalletService } from "../../src/services/wallet/wallet-service.ts";
import { widgetConfigLayer } from "./widget-config.ts";

export const makeConfigLayer = (href?: string) =>
  widgetConfigLayer(
    {
      apiKey: "api-key",
      disableInjectedProviderDiscovery: true,
      variant: "default",
    },
    href === undefined ? {} : { href }
  );

export const emptySolanaPlatform = SolanaPlatform.of({
  makeRuntime: Effect.succeed({
    connection: {} as SolanaRuntime["connection"],
    current: Effect.succeed({ wallets: [] }),
    states: Stream.concat(Stream.succeed({ wallets: [] }), Stream.never),
  }),
});

/** The real `WalletService.layer` over narrow platform stubs. */
export const makeWalletServiceLayer = ({
  connectorSource = WalletConnectorSource.defaultLayer,
  enabledNetworks = Effect.succeed(new Set<WalletNetwork>(["ethereum"])),
  getOpportunity = () => Effect.die("unused"),
  events = new EventTarget(),
  href = "https://widget.test/?network=ethereum",
  configLayer = makeConfigLayer(href),
  modal = WalletModal.layer,
  solana = emptySolanaPlatform,
  storageCleanup = WalletStorageCleanup.layer,
  wagmi,
}: {
  readonly configLayer?: ReturnType<typeof makeConfigLayer>;
  readonly connectorSource?: Layer.Layer<WalletConnectorSource>;
  readonly enabledNetworks?: WalletBootstrapSource["Service"]["getEnabledWalletNetworks"];
  readonly getOpportunity?: WalletBootstrapSource["Service"]["getOpportunity"];
  readonly events?: EventTarget;
  readonly href?: string;
  readonly modal?: Layer.Layer<WalletModal>;
  readonly solana?: SolanaPlatform["Service"];
  readonly storageCleanup?: Layer.Layer<WalletStorageCleanup>;
  readonly wagmi: WagmiPlatformService;
}) => {
  const walletLayer = WalletService.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        configLayer,
        connectorSource,
        Layer.succeed(
          WalletBootstrapSource,
          WalletBootstrapSource.of({
            getEnabledWalletNetworks: enabledNetworks,
            getOpportunity,
          })
        ),
        Layer.succeed(
          WalletEnvironment,
          WalletEnvironment.of({
            isMobileWallet: Effect.succeed(false),
          })
        ),
        Layer.succeed(SolanaPlatform, solana),
        Layer.succeed(WagmiPlatform, WagmiPlatform.of(wagmi)),
        TrackingService.layer.pipe(
          Layer.provide([configLayer, HostEvents.layer(events)])
        ),
        modal,
        storageCleanup,
        WidgetPersistence.layer
      )
    )
  );
  return Layer.mergeAll(configLayer, walletLayer, modal);
};

/** A Wagmi platform that serves `controller` and publishes `core`. */
export const servingWagmi = (
  controller: WalletController,
  core: WagmiCoreObservation
): WagmiPlatformService => ({
  buildConfig: () => Effect.succeed(controller),
  initialize: () => Effect.succeed(Effect.void),
  observeCore: () => Effect.succeed(core),
});
