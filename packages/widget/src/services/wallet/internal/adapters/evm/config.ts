import { Effect, Record } from "effect";

import type { Network } from "../../../../../domain/network/network.ts";
import { evmChainGroup } from "../../../../../services/wallet/evm-chain-group.ts";
import portoIcon from "../../../../../shared/assets/porto.svg";
import type { HostProfile } from "../../../../config/host-profile.ts";
import type { Chain, WalletList } from "../../../wallet-descriptors.ts";
import { WalletIntegrationError } from "../../../wallet-errors.ts";
import { type EvmChainsMap, evmChainsMap } from "./chains.ts";
import { createFineryWallets } from "./finery-wallet-list/index.ts";
import { passCorrectChainsToWallet } from "./utils.ts";
import {
  createEvmWallets,
  type EvmWalletPresentationOptions,
  injectedWallet,
} from "./wallets.ts";

const queryFn = async ({
  enabledNetworks,
  institutionalWallets,
  walletCatalogue,
  walletConnectPresentation,
  runWalletEffect,
  walletConnectProvider,
  walletModal,
}: {
  enabledNetworks: ReadonlySet<Network>;
  institutionalWallets: boolean;
  walletCatalogue: HostProfile["walletCatalogue"];
} & EvmWalletPresentationOptions): Promise<{
  evmChainsMap: Partial<EvmChainsMap>;
  evmChains: Chain[];
  connector: WalletList[number] | null;
  institutionalWallets: ReturnType<typeof createFineryWallets> | null;
}> => {
  const filteredEvmChainsMap: Partial<EvmChainsMap> = Record.filter(
    evmChainsMap,
    (v) => enabledNetworks.has(v.network)
  );

  const evmChains = Object.values(filteredEvmChainsMap).map(
    (val) => val.wagmiChain
  );

  const wallets = createEvmWallets({
    walletConnectPresentation,
    runWalletEffect,
    walletConnectProvider,
    walletModal,
  });

  const portoWallet: WalletList[number]["wallets"][number] = (args) => ({
    ...wallets.walletConnectWallet(args),
    iconUrl: portoIcon,
    iconBackground: "#000",
    name: "Porto",
  });

  const getConfiguredWallets = (): WalletList[number]["wallets"] => {
    if (walletCatalogue === "porto") return [portoWallet];
    return [
      wallets.metaMaskWallet,
      injectedWallet,
      wallets.walletConnectWallet,
      wallets.coinbaseWallet,
      wallets.ledgerWallet,
    ];
  };
  const configuredWallets = getConfiguredWallets();

  const configuredDescriptors: WalletList[number]["wallets"] = configuredWallets
    .map((w) => passCorrectChainsToWallet(w, evmChains))
    .map((w) => (props) => ({ ...w(props), chainGroup: evmChainGroup }));

  const connector: WalletList[number] = {
    groupName: "Ethereum",
    wallets: configuredDescriptors,
  };

  return {
    evmChainsMap: filteredEvmChainsMap,
    evmChains,
    connector: evmChains.length > 0 ? connector : null,
    institutionalWallets: institutionalWallets
      ? createFineryWallets(evmChains, wallets)
      : null,
  };
};

export const getConfig = (opts: Parameters<typeof queryFn>[0]) =>
  Effect.tryPromise({
    try: () => queryFn(opts),
    catch: (cause) =>
      new WalletIntegrationError({
        cause,
        message: "Could not get evm config",
        operation: "evm-config",
      }),
  });
