import { Duration, Effect, Fiber, Schedule, Schema } from "effect";

import type { EarnYield } from "../../../../domain/earn/yield-schema.ts";
import { hostTokenKey } from "../../../../domain/token/token.ts";
import type { EnabledWalletNetworks } from "../../../../domain/wallet/models.ts";
import type { ExternalProviderSnapshot } from "../../../config/external-provider-snapshot.ts";
import {
  decodeInitParams,
  type InitParams,
  InitParams as InitParamsSchema,
} from "../../../config/init-params.ts";
import {
  selectWidgetBootstrapSnapshot,
  type WidgetBootstrapSnapshot as WidgetConfigBootstrapSnapshot,
} from "../../../config/widget-bootstrap-snapshot.ts";
import { WidgetConfigService } from "../../../config/widget-config.ts";
import { WidgetPersistence } from "../../../persistence/widget-persistence.ts";
import {
  WalletBootstrapSource,
  type WalletBootstrapSourceReadError,
} from "../../wallet-bootstrap-source.ts";
import { WalletConnectorSource } from "../../wallet-connector-source.ts";
import { SolanaPlatform } from "../platform/solana-platform.ts";
import {
  type WagmiCoreObservation,
  WagmiPlatform,
} from "../platform/wagmi-platform.ts";
import { WalletEnvironment } from "../platform/wallet-environment.ts";
import { installSolanaConnectorMembership } from "./solana-connector-membership.ts";
import type { WalletController } from "./wagmi-config.ts";

export class WalletBootstrapError extends Schema.TaggedError<
  WalletBootstrapError,
  { readonly brand: unique symbol }
>()("WalletBootstrapError", {
  cause: Schema.Defect(),
  stage: Schema.Literals([
    "enabled-networks",
    "initial-parameters",
    "solana",
    "wallet-state",
    "wagmi-config",
    "wagmi-observation",
  ]),
}) {}

type MutableExternalProviderRef = {
  current: ExternalProviderSnapshot;
};

type WalletBootstrapSnapshot = {
  readonly browser: {
    readonly href: string;
    readonly isLedgerDappBrowser: boolean;
    readonly isMobileWallet: boolean;
  };
  readonly config: WidgetConfigBootstrapSnapshot;
  readonly enabledNetworks: EnabledWalletNetworks;
  readonly externalProviders: MutableExternalProviderRef | undefined;
  readonly initParams: InitParams;
};

export type WalletBootstrapResult = {
  readonly controller: WalletController;
  readonly core: WagmiCoreObservation;
  readonly externalProviders: MutableExternalProviderRef | undefined;
  /** What the start asks the wallet for, once the wallet service is up. */
  readonly prompts: Effect.Effect<void>;
  readonly snapshot: WalletBootstrapSnapshot;
};

const enabledNetworksRetrySchedule = Schedule.exponential(
  Duration.millis(100)
).pipe(
  Schedule.upTo({ times: 5 }),
  Schedule.modifyDelay(({ duration }) =>
    Effect.succeed(Duration.min(duration, Duration.seconds(5)))
  )
);

const resolveWalletInitParams = Effect.fn("resolveWalletInitParams")(function* (
  initParams: InitParams,
  getInitialYield: (
    yieldId: NonNullable<InitParams["yieldId"]>
  ) => Effect.Effect<EarnYield, WalletBootstrapSourceReadError>
) {
  if (!initParams.yieldId) return initParams;

  const yieldData = yield* getInitialYield(initParams.yieldId).pipe(
    Effect.orElseSucceed(() => null)
  );
  if (!yieldData) return initParams;

  const network = yield* Schema.decodeEffect(InitParamsSchema.fields.network)(
    yieldData.token.network
  );

  return {
    ...initParams,
    network,
    token: { _tag: "HostKey", key: hostTokenKey(yieldData.token) } as const,
  };
});

export const bootstrapWallet = Effect.gen(function* () {
  const config = yield* WidgetConfigService;
  const environment = yield* WalletEnvironment;
  const bootstrapSource = yield* WalletBootstrapSource;
  const connectorSource = yield* WalletConnectorSource;
  const persistence = yield* WidgetPersistence;
  const solana = yield* SolanaPlatform;
  const wagmi = yield* WagmiPlatform;
  const settings = yield* config.current;
  const [href, isMobileWallet] = yield* Effect.all([
    environment.href,
    environment.isMobileWallet,
  ]);
  const configSnapshot = selectWidgetBootstrapSnapshot(settings);
  const browser = Object.freeze({
    href,
    isLedgerDappBrowser: configSnapshot.wallet.isLedgerLive,
    isMobileWallet,
  });
  const initParams = decodeInitParams({
    externalProviderInitToken: configSnapshot.wallet.externalProviderInitToken,
    href: browser.href,
  });
  const externalProviderSnapshot = settings.externalProviders;
  const externalProviders = externalProviderSnapshot
    ? ({
        current: externalProviderSnapshot,
      } satisfies MutableExternalProviderRef)
    : undefined;
  const [enabledNetworks, queryParams] = yield* Effect.all(
    [
      bootstrapSource.getEnabledWalletNetworks.pipe(
        Effect.retry(enabledNetworksRetrySchedule),
        Effect.mapError((cause) =>
          WalletBootstrapError.make({ cause, stage: "enabled-networks" })
        )
      ),
      resolveWalletInitParams(initParams, bootstrapSource.getOpportunity).pipe(
        Effect.mapError((cause) =>
          WalletBootstrapError.make({ cause, stage: "initial-parameters" })
        )
      ),
    ],
    { concurrency: "unbounded" }
  );
  const snapshot = Object.freeze({
    browser,
    config: Object.freeze({
      ...configSnapshot,
      api: Object.freeze(configSnapshot.api),
      wallet: Object.freeze(configSnapshot.wallet),
    }),
    enabledNetworks: new Set(enabledNetworks),
    externalProviders,
    initParams: Object.freeze(queryParams),
  } satisfies WalletBootstrapSnapshot);
  const walletConfig = snapshot.config.wallet;
  const includeSolanaWalletAdapters =
    snapshot.enabledNetworks.has("solana") &&
    !walletConfig.hasExternalProvider &&
    !walletConfig.isLedgerLive &&
    !walletConfig.isSafe &&
    !connectorSource.walletListFactory;
  // Loads beside the families `buildConfig` loads.
  const solanaLoading = includeSolanaWalletAdapters
    ? yield* solana.makeRuntime.pipe(
        Effect.forkScoped({ startImmediately: true })
      )
    : null;
  const controller = yield* wagmi
    .buildConfig({
      ...walletConfig,
      enabledNetworks: snapshot.enabledNetworks,
      externalProviders: snapshot.externalProviders,
      persistPublicKey: persistence.upsertStoredPublicKey,
      queryParams: snapshot.initParams,
      solana:
        solanaLoading &&
        Effect.gen(function* () {
          const { connection, current } = yield* Fiber.join(solanaLoading);
          return { connection, wallets: (yield* current).wallets };
        }),
      walletListFactory: connectorSource.walletListFactory,
    })
    .pipe(
      Effect.mapError((cause) =>
        WalletBootstrapError.make({ cause, stage: "wagmi-config" })
      )
    );
  const solanaRuntime =
    solanaLoading &&
    (yield* Fiber.join(solanaLoading).pipe(
      Effect.mapError((cause) =>
        WalletBootstrapError.make({ cause, stage: "solana" })
      )
    ));
  const core = yield* wagmi
    .observeCore(controller)
    .pipe(
      Effect.mapError((cause) =>
        WalletBootstrapError.make({ cause, stage: "wagmi-observation" })
      )
    );
  if (solanaRuntime && controller.solanaConnectorMode) {
    yield* installSolanaConnectorMembership({
      actions: controller.actions,
      config: controller.wagmiConfig,
      core,
      createConnector: (wallet) =>
        controller.createSolanaConnector(wallet, solanaRuntime.connection),
      runtime: solanaRuntime,
    });
  }
  const prompts = yield* wagmi.initialize({
    hasExternalProvider: walletConfig.hasExternalProvider,
    isLedgerDappBrowser: browser.isLedgerDappBrowser,
    isMobileWallet: browser.isMobileWallet,
    queryParamsInitChainId: controller.queryParamsInitChainId,
    wagmiConfig: controller.wagmiConfig,
  });

  return {
    controller,
    core,
    externalProviders,
    prompts,
    snapshot,
  };
});
