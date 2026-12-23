import { Effect, Record } from "effect";

import type { Network } from "../../../../domain/network/network.ts";
import { config } from "../../../../shared/config/widget-defaults.ts";
import type { HostProfile } from "../../../config/host-profile.ts";
import type { WalletList } from "../../wallet-descriptors.ts";
import { WalletIntegrationError } from "../../wallet-errors.ts";
import type { WalletModal } from "../../wallet-modal.ts";
import type { StellarWalletsKitPlatformService } from "../platform/stellar-wallets-kit-platform.ts";
import type { WalletConnectProtocol } from "../platform/wallet-connect-protocol.ts";
import type { RunWalletEffect } from "../runtime/effect-runner.ts";
import type { SolanaWallets } from "../runtime/solana-runtime.ts";
import { type MiscChainsMap, miscChainsMap } from "./configured-chains.ts";
import { loadStellarConnector } from "./stellar/config.ts";

type GetConfigOptions = Readonly<{
  buildConnectors: boolean;
  /** The host signs any chain's payload, so also Stellar's. */
  hostTakesUnsignedPayloads?: boolean;
  enabledNetworks: ReadonlySet<Network>;
  /** Absent when the Wallet Topology offers no Solana wallets. */
  solana: Effect.Effect<SolanaWallets, WalletIntegrationError> | null;
  walletCatalogue: HostProfile["walletCatalogue"];
  tonConnectManifestUrl: string | undefined;
  stellarWalletsKitPlatform: StellarWalletsKitPlatformService;
  walletConnectProtocol: WalletConnectProtocol;
  runWalletEffect: RunWalletEffect;
  walletModal: WalletModal["Service"];
}>;

const failure = (cause: unknown) =>
  new WalletIntegrationError({
    cause,
    message: "Could not get misc config",
    operation: "misc-config",
  });

/** Loads one family's connectors when `enabled`. */
const loadFamily = <Module>(
  enabled: boolean,
  load: () => Promise<Module>,
  connectors: (module: Module) => WalletList[number]
) =>
  enabled
    ? Effect.tryPromise({ try: load, catch: failure }).pipe(
        Effect.map(connectors)
      )
    : Effect.succeed(null);

export const getConfig = Effect.fn("getMiscWalletConfig")(function* (
  opts: GetConfigOptions
) {
  const {
    buildConnectors,
    enabledNetworks,
    hostTakesUnsignedPayloads = false,
    runWalletEffect,
    solana,
    tonConnectManifestUrl,
    walletCatalogue,
    walletConnectProtocol,
    walletModal,
  } = opts;
  const chainsMap: Partial<MiscChainsMap> = Record.filter(
    miscChainsMap,
    (value) =>
      enabledNetworks.has(value.network) &&
      (value.protocolFamily !== "stellar" ||
        buildConnectors ||
        hostTakesUnsignedPayloads)
  );
  const connectors: ReadonlyArray<WalletList[number] | null> =
    yield* Effect.all(
      [
        loadFamily(
          buildConnectors && chainsMap.tron !== undefined,
          () => import("./tron/tron-connector.ts"),
          (module) =>
            module.getTronConnectors({
              walletConnectProtocol,
              runWalletEffect,
              walletModal,
            })
        ),
        buildConnectors &&
        chainsMap.solana !== undefined &&
        solana !== null &&
        !config.env.isTestMode
          ? Effect.all(
              [
                Effect.tryPromise({
                  try: () => import("./solana/solana-connector.ts"),
                  catch: failure,
                }),
                solana,
              ],
              { concurrency: "unbounded" }
            ).pipe(
              Effect.map(([module, wallets]) =>
                module.getSolanaConnectors({
                  ...wallets,
                  runWalletEffect,
                  walletCatalogue,
                  walletModal,
                })
              )
            )
          : Effect.succeed(null),
        loadFamily(
          buildConnectors && chainsMap.cardano !== undefined,
          () => import("./cardano/cardano-connector.ts"),
          (module) => module.getCardanoConnectors({ runWalletEffect })
        ),
        loadFamily(
          buildConnectors && chainsMap.ton !== undefined,
          () => import("./ton/ton-connector.ts"),
          (module) =>
            module.getTonConnectors({
              runWalletEffect,
              tonConnectManifestUrl,
              walletModal,
            })
        ),
        loadStellarConnector(opts),
      ],
      { concurrency: "unbounded" }
    );
  return {
    miscChainsMap: chainsMap,
    miscChains: Object.values(chainsMap).map(({ wagmiChain }) => wagmiChain),
    connectors,
  };
});
