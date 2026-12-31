import { Effect, Record } from "effect";

import type { Network } from "../../../../domain/network/network.ts";
import { config } from "../../../../shared/config/widget-defaults.ts";
import type { HostProfile } from "../../../config/host-profile.ts";
import type { Chain, WalletList } from "../../wallet-descriptors.ts";
import { WalletIntegrationError } from "../../wallet-errors.ts";
import type { WalletModal } from "../../wallet-modal.ts";
import type { StellarWalletsKitPlatformService } from "../platform/stellar-wallets-kit-platform.ts";
import type { WalletConnectProtocol } from "../platform/wallet-connect-protocol.ts";
import type { RunWalletEffect } from "../runtime/effect-runner.ts";
import type { SolanaWallets } from "../runtime/solana-runtime.ts";
import { type MiscChainsMap, miscChainsMap } from "./configured-chains.ts";
import { loadStellarConnector } from "./stellar/config.ts";

const queryFn = async ({
  buildConnectors,
  enabledNetworks,
  solana,
  walletCatalogue,
  tonConnectManifestUrl,
  stellarConnector,
  walletConnectProtocol,
  runWalletEffect,
  walletModal,
}: {
  buildConnectors: boolean;
  enabledNetworks: ReadonlySet<Network>;
  /** Absent when the Wallet Topology offers no Solana wallets. */
  solana: SolanaWallets | null;
  walletCatalogue: HostProfile["walletCatalogue"];
  tonConnectManifestUrl: string | undefined;
  stellarConnector: WalletList[number] | null;
  readonly walletConnectProtocol: WalletConnectProtocol;
  readonly runWalletEffect: RunWalletEffect;
  readonly walletModal: WalletModal["Service"];
}): Promise<{
  miscChainsMap: Partial<MiscChainsMap>;
  miscChains: Chain[];
  connectors: ({
    groupName: string;
    wallets: WalletList[number]["wallets"];
  } | null)[];
}> => {
  const filteredMiscChainsMap: Partial<MiscChainsMap> = Record.filter(
    miscChainsMap,
    (value) =>
      enabledNetworks.has(value.network) &&
      (value.protocolFamily !== "stellar" || buildConnectors)
  );

  const miscChains = Object.values(filteredMiscChainsMap).map(
    (val) => val.wagmiChain
  );

  const connectors = buildConnectors
    ? [
        ...(await Promise.all([
          filteredMiscChainsMap.tron
            ? import("./tron/tron-connector.ts").then((module) =>
                module.getTronConnectors({
                  walletConnectProtocol,
                  runWalletEffect,
                })
              )
            : null,
          filteredMiscChainsMap.solana && solana && !config.env.isTestMode
            ? import("./solana/solana-connector.ts").then((module) =>
                module.getSolanaConnectors({ ...solana, walletCatalogue })
              )
            : null,
          filteredMiscChainsMap.cardano
            ? import("./cardano/cardano-connector.ts").then((module) =>
                module.getCardanoConnectors({ runWalletEffect })
              )
            : null,
          filteredMiscChainsMap.ton
            ? import("./ton/ton-connector.ts").then((module) =>
                module.getTonConnectors({
                  runWalletEffect,
                  tonConnectManifestUrl,
                  walletModal,
                })
              )
            : null,
        ])),
        stellarConnector,
      ]
    : [null, null, null, null, null];
  return {
    miscChainsMap: filteredMiscChainsMap,
    miscChains,
    connectors,
  };
};

type GetConfigOptions = Omit<
  Parameters<typeof queryFn>[0],
  "stellarConnector"
> & {
  readonly stellarWalletsKitPlatform: StellarWalletsKitPlatformService;
  readonly runWalletEffect: RunWalletEffect;
};

export const getConfig = Effect.fn("getMiscWalletConfig")(function* (
  opts: GetConfigOptions
) {
  const stellarConnector = yield* loadStellarConnector(opts);
  return yield* Effect.tryPromise({
    try: () => queryFn({ ...opts, stellarConnector }),
    catch: (cause) =>
      new WalletIntegrationError({
        cause,
        message: "Could not get misc config",
        operation: "misc-config",
      }),
  });
});
